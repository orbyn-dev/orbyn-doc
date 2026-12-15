import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSite } from './build-site.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');

function getRepoFiles() {
  const output = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], {
    cwd: ROOT,
    encoding: 'utf8',
  });
  return output
    .split('\n')
    .map((f) => f.trim())
    .filter(Boolean);
}

function checkSensitivePatterns(files) {
  const errors = [];
  const rules = [
    { name: 'macOS home path', regex: /\/Users\/[A-Za-z0-9._-]+/g },
    { name: 'Linux home path', regex: /\/home\/[A-Za-z0-9._-]+/g },
    { name: 'Windows path', regex: /[A-Za-z]:\\(?:Users|Documents and Settings)\\/g },
    {
      name: 'Tailscale/CGNAT IP',
      regex: /\b100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d{1,3}\.\d{1,3}\b/g,
    },
    {
      name: 'Private key header',
      regex: /-----BEGIN (?:RSA |EC |OPENSSH |PGP )?PRIVATE KEY-----/g,
    },
    {
      name: 'Secret token prefix',
      regex: /\b(?:ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|sk-[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}|xox[baprs]-[A-Za-z0-9-]{10,})\b/g,
    },
  ];

  for (const rel of files) {
    if (rel === 'scripts/check-docs.mjs') continue;
    const full = path.join(ROOT, rel);
    if (!fs.existsSync(full) || !fs.statSync(full).isFile()) continue;
    const content = fs.readFileSync(full, 'utf8');
    const lines = content.split('\n');
    for (let idx = 0; idx < lines.length; idx++) {
      for (const rule of rules) {
        rule.regex.lastIndex = 0;
        if (rule.regex.test(lines[idx])) {
          errors.push(`${rel}:${idx + 1}: matched ${rule.name}`);
        }
      }
    }
  }
  return errors;
}

function stripCodeFromMarkdown(md) {
  return md
    .replace(/```[\s\S]*?```/g, '')
    .replace(/~~~[\s\S]*?~~~/g, '')
    .replace(/`[^`\n]+`/g, '');
}

function checkMarkdownLinks() {
  const errors = [];
  const docsDir = path.join(ROOT, 'docs');
  const mdFiles = [
    'README.md',
    'SERVER-SETUP.md',
    'CONTRIBUTING.md',
    ...fs
      .readdirSync(docsDir)
      .filter((f) => f.endsWith('.md'))
      .map((f) => `docs/${f}`),
  ];

  for (const rel of mdFiles) {
    const content = stripCodeFromMarkdown(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
    const linkRe = /!?\[[^\]]*\]\(([^)]+)\)/g;
    let match;
    while ((match = linkRe.exec(content)) !== null) {
      const rawTarget = match[1].trim().split(/\s+/)[0];
      if (!rawTarget || /^(https?:\/\/|mailto:|#)/i.test(rawTarget)) continue;
      const hashIdx = rawTarget.indexOf('#');
      const filePart = hashIdx === -1 ? rawTarget : rawTarget.slice(0, hashIdx);
      if (!filePart) continue;
      const resolved = path.resolve(ROOT, path.dirname(rel), filePart);
      if (!fs.existsSync(resolved)) {
        errors.push(`${rel}: broken relative link "${rawTarget}"`);
      }
    }
  }
  return errors;
}

function collectHtmlFiles(dir) {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectHtmlFiles(full));
    } else if (entry.name.endsWith('.html')) {
      results.push(full);
    }
  }
  return results;
}

function extractIds(html) {
  const ids = new Set();
  const idRe = /\bid="([^"]+)"/g;
  let match;
  while ((match = idRe.exec(html)) !== null) {
    ids.add(match[1]);
  }
  return ids;
}

function checkBuiltHtml() {
  const errors = [];
  buildSite();

  const htmlFiles = collectHtmlFiles(DIST);
  const idCache = new Map();
  for (const file of htmlFiles) {
    const html = fs.readFileSync(file, 'utf8');
    idCache.set(file, extractIds(html));
  }

  for (const file of htmlFiles) {
    const rel = path.relative(DIST, file);
    const html = fs.readFileSync(file, 'utf8');
    const hrefRe = /\bhref="([^"]+)"/g;
    let match;
    while ((match = hrefRe.exec(html)) !== null) {
      const href = match[1];
      if (/^(https?:\/\/|mailto:)/i.test(href)) continue;

      const hashIdx = href.indexOf('#');
      const rawPath = hashIdx === -1 ? href : href.slice(0, hashIdx);
      const fragment = hashIdx === -1 ? '' : href.slice(hashIdx + 1);

      if (rawPath.endsWith('.md')) {
        errors.push(`${rel}: unrewritten .md href "${href}"`);
        continue;
      }

      let targetFile;
      if (!rawPath) {
        targetFile = file;
      } else {
        const cleanPath = rawPath.startsWith('/') ? rawPath.slice(1) : rawPath;
        const candidate = rawPath.startsWith('/')
          ? path.resolve(DIST, cleanPath)
          : path.resolve(path.dirname(file), cleanPath);

        if (candidate !== DIST && !candidate.startsWith(DIST + path.sep)) {
          errors.push(`${rel}: href escapes dist/ "${href}"`);
          continue;
        }

        if (fs.existsSync(candidate) && fs.statSync(candidate).isDirectory()) {
          targetFile = path.join(candidate, 'index.html');
        } else {
          targetFile = candidate;
        }
      }

      if (!fs.existsSync(targetFile) || !fs.statSync(targetFile).isFile()) {
        errors.push(`${rel}: broken internal href "${href}"`);
        continue;
      }

      if (fragment && targetFile.endsWith('.html')) {
        const ids = idCache.get(targetFile);
        if (!ids || !ids.has(fragment)) {
          errors.push(`${rel}: missing fragment "#${fragment}" in ${path.relative(DIST, targetFile)}`);
        }
      }
    }
  }

  return errors;
}

const files = getRepoFiles();
const allErrors = [
  ...checkSensitivePatterns(files),
  ...checkMarkdownLinks(),
  ...checkBuiltHtml(),
];

if (allErrors.length > 0) {
  console.error('check-docs failed:');
  for (const err of allErrors) {
    console.error(`  - ${err}`);
  }
  process.exit(1);
}

console.log(`check-docs passed (${files.length} tracked files, markdown links, and dist/ HTML verified).`);
