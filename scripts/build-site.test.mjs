import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { isSafeHref, renderInline, renderMarkdown } from './build-site.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');

function collectHtmlFiles(dir) {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) results.push(...collectHtmlFiles(full));
    else if (entry.name.endsWith('.html')) results.push(full);
  }
  return results;
}

test('npm run build emits all expected pages and assets', () => {
  const stdout = execFileSync('npm', ['run', 'build'], {
    cwd: ROOT,
    encoding: 'utf8',
  });
  assert.match(stdout, /Built 12 documentation pages/);

  const expected = [
    'index.html',
    'server-setup/index.html',
    'architecture/index.html',
    'engine/index.html',
    'engineering/index.html',
    'compute/index.html',
    'rebuild-summary/index.html',
    'local-setup/index.html',
    'deployment/index.html',
    'design-workflow/index.html',
    'repos/index.html',
    'contributing/index.html',
    '404.html',
    'favicon.svg',
    'assets/site.css',
    'assets/site.js',
    'search-index.json',
    '_headers',
  ];

  for (const rel of expected) {
    assert.ok(fs.existsSync(path.join(DIST, rel)), `Expected dist/${rel} to exist`);
  }
});

test('rendered HTML includes Orbyn-products-only policy and account/ownership updates', () => {
  const designHtml = fs.readFileSync(path.join(DIST, 'design-workflow/index.html'), 'utf8');
  assert.match(designHtml, /Orbyn products only:/);
  assert.match(designHtml, /not for third-party or unrelated products/);
  assert.match(designHtml, /callout-warning/);

  const reposHtml = fs.readFileSync(path.join(DIST, 'repos/index.html'), 'utf8');
  assert.match(reposHtml, /Orbyn products only/);
  assert.match(reposHtml, /orbyn-account/);
  assert.match(reposHtml, /account\.orbyn\.dev/);
  assert.match(reposHtml, /account-staging\.orbyn\.dev/);

  const archHtml = fs.readFileSync(path.join(DIST, 'architecture/index.html'), 'utf8');
  assert.match(archHtml, /id="domain-and-repository-ownership"/);
  assert.match(archHtml, /account\.orbyn\.dev/);

  const deployHtml = fs.readFileSync(path.join(DIST, 'deployment/index.html'), 'utf8');
  assert.match(deployHtml, /id="deploying-docorbyndev"/);
  assert.match(deployHtml, /wrangler\.jsonc/);
  assert.match(deployHtml, /18083/);
  assert.match(deployHtml, /19090/);
  assert.match(deployHtml, /18081/);
  assert.match(deployHtml, /18080/);

  const engHtml = fs.readFileSync(path.join(DIST, 'engineering/index.html'), 'utf8');
  assert.match(engHtml, /orbyn-store/);
  assert.match(engHtml, /desktop\/src-gpui/);
  assert.match(engHtml, /backgroundHold/);
  assert.match(engHtml, /arch-guardrails\.yml/);

  const computeHtml = fs.readFileSync(path.join(DIST, 'compute/index.html'), 'utf8');
  assert.match(computeHtml, /CacheMountPolicy/);
  assert.match(computeHtml, /playwright-e2e/);
  assert.match(computeHtml, /llama-cpp-batch/);
});

test('rendered HTML rewrites internal .md links and includes Light/Dark/Dim theme tokens', () => {
  const htmlFiles = collectHtmlFiles(DIST);
  assert.equal(htmlFiles.length, 13); // Twelve pages plus the generated 404.

  for (const file of htmlFiles) {
    const html = fs.readFileSync(file, 'utf8');
    const hrefs = [...html.matchAll(/\bhref="([^"]+)"/g)].map((m) => m[1]);
    for (const href of hrefs) {
      if (/^https?:\/\//i.test(href)) continue;
      assert.ok(!href.includes('.md'), `Unexpected internal .md href "${href}" in ${file}`);
    }
    assert.match(html, /data-theme-value="light"/);
    assert.match(html, /data-theme-value="dark"/);
    assert.match(html, /data-theme-value="dim"/);
  }

  const css = fs.readFileSync(path.join(DIST, 'assets/site.css'), 'utf8');
  assert.match(css, /\[data-theme="light"\]/);
  assert.match(css, /\[data-theme="dark"\]/);
  assert.match(css, /\[data-theme="dim"\]/);
  assert.match(css, /#161616/);
  assert.match(css, /#0a0a0a/);
  assert.match(css, /#f6f6f6/);
});

test('search-index.json is valid JSON covering all 12 docs pages', () => {
  const raw = fs.readFileSync(path.join(DIST, 'search-index.json'), 'utf8');
  const index = JSON.parse(raw);
  assert.ok(Array.isArray(index));
  assert.equal(index.length, 12);

  const routes = new Set(index.map((entry) => entry.route));
  for (const route of ['/', '/server-setup/', '/architecture/', '/engine/', '/engineering/', '/compute/', '/rebuild-summary/', '/local-setup/', '/deployment/', '/design-workflow/', '/repos/', '/contributing/']) {
    assert.ok(routes.has(route), `search-index.json missing route ${route}`);
  }
});

test('markdown renderer escapes raw HTML, strips unsafe schemes, and renders image alt code cleanly', () => {
  const sample = '# Title\n\nUse `VITE_ENGINE_URL` and `<script>alert(1)</script>` or orbyn_local_db.\n\n<img src=x onerror=alert(1)>';
  const rendered = renderMarkdown(sample, 'README.md');
  assert.ok(!rendered.html.includes('<script>'));
  assert.ok(!rendered.html.includes('<img src=x'));
  assert.match(rendered.html, /&lt;img src=x onerror=alert\(1\)&gt;/);
  assert.match(rendered.html, /orbyn_local_db/);
  assert.ok(!rendered.html.includes('<em>local</em>'));

  assert.equal(isSafeHref('java\tscript:alert(1)'), false);
  assert.equal(isSafeHref(' \x00data:text/html,<script>'), false);
  assert.equal(isSafeHref('https://orbyn.dev'), true);
  assert.equal(isSafeHref('/repos/#domains'), true);
  assert.equal(isSafeHref('docs/repos.md'), true);

  const imgHtml = renderInline('![Logo `orbyn_ring`](/favicon.svg)', 'README.md');
  assert.equal(imgHtml, '<img src="/favicon.svg" alt="Logo orbyn_ring">');
  assert.ok(!imgHtml.includes('\x00'));
});

test('deployment and responsive sidebar configs satisfy security and mobile drawer rules', () => {
  const nginxConf = fs.readFileSync(path.join(ROOT, 'nginx.conf'), 'utf8');
  const assetsBlock = nginxConf.match(/location \/assets\/\s*\{[^}]+\}/)?.[0] || '';
  assert.match(assetsBlock, /X-Content-Type-Options/);
  assert.match(assetsBlock, /X-Frame-Options/);
  assert.match(assetsBlock, /Referrer-Policy/);

  const dockerfile = fs.readFileSync(path.join(ROOT, 'Dockerfile'), 'utf8');
  assert.match(dockerfile, /FROM nginxinc\/nginx-unprivileged:alpine/);

  const css = fs.readFileSync(path.join(DIST, 'assets/site.css'), 'utf8');
  assert.match(css, /@media \(min-width: 861px\)\s*\{\s*\[data-nav-collapsed="true"\]/);
});

test('node scripts/check-docs.mjs exits 0 cleanly', () => {
  const stdout = execFileSync('node', ['scripts/check-docs.mjs'], {
    cwd: ROOT,
    encoding: 'utf8',
  });
  assert.match(stdout, /check-docs passed/);
});

test('Mermaid renders offline with readable source and no executable diagram markup', () => {
  for (const [route, ...labels] of [
    ['', 'Compute Hub'],
    ['architecture/', 'Engine API'],
    ['engine/', 'Engine mail worker', 'Read current device'],
    ['compute/', 'Check grant on private listener', 'Validate session privately'],
    ['deployment/', 'Outbound tunnel', 'Require STARTTLS on port 587'],
  ]) {
    const html = fs.readFileSync(path.join(DIST, route, 'index.html'), 'utf8');
    const images = [...html.matchAll(/<img alt="[^"]+" src="data:image\/svg\+xml;base64,([^"]+)"/g)];
    assert.equal(images.length, labels.length, route);
    for (const [index, image] of images.entries()) {
      const svg = Buffer.from(image[1], 'base64').toString('utf8');
      assert.ok(svg.startsWith('<svg') && svg.includes(labels[index]), route + labels[index]);
      assert.doesNotMatch(svg, /@import|<script|fonts\.googleapis/i);
    }
    assert.match(html, /<summary>Mermaid source<\/summary>/);
    assert.match(html, /class="language-mermaid"/);
  }
});
