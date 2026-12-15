import { renderMermaidSVG } from 'beautiful-mermaid';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');

const GITHUB_REPO_URL = 'https://github.com/orbyn-dev/orbyn-doc';

export const PAGES = [
  {
    source: 'README.md',
    route: '/',
    outFile: 'index.html',
    navTitle: 'Overview',
    group: 'Getting Started',
  },
  {
    source: 'SERVER-SETUP.md',
    route: '/server-setup/',
    outFile: 'server-setup/index.html',
    navTitle: 'Server Setup',
    group: 'Getting Started',
  },
  {
    source: 'docs/architecture.md',
    route: '/architecture/',
    outFile: 'architecture/index.html',
    navTitle: 'Architecture',
    group: 'Guides',
  },
  {
    source: 'docs/local-setup.md',
    route: '/local-setup/',
    outFile: 'local-setup/index.html',
    navTitle: 'Local Setup',
    group: 'Guides',
  },
  {
    source: 'docs/deployment.md',
    route: '/deployment/',
    outFile: 'deployment/index.html',
    navTitle: 'Deployment',
    group: 'Guides',
  },
  {
    source: 'docs/design-workflow.md',
    route: '/design-workflow/',
    outFile: 'design-workflow/index.html',
    navTitle: 'Design & Skills Workflow',
    group: 'Guides',
  },
  {
    source: 'docs/engine.md',
    route: '/engine/',
    outFile: 'engine/index.html',
    navTitle: 'Orbyn Engine',
    group: 'Products',
  },
  {
    source: 'docs/engineering.md',
    route: '/engineering/',
    outFile: 'engineering/index.html',
    navTitle: 'Orbyn Engineering',
    group: 'Products',
  },
  {
    source: 'docs/compute.md',
    route: '/compute/',
    outFile: 'compute/index.html',
    navTitle: 'Orbyn Compute',
    group: 'Products',
  },
  {
    source: 'docs/rebuild-summary.md',
    route: '/rebuild-summary/',
    outFile: 'rebuild-summary/index.html',
    navTitle: 'Rebuild summary',
    group: 'Reference',
  },
  {
    source: 'docs/repos.md',
    route: '/repos/',
    outFile: 'repos/index.html',
    navTitle: 'Repositories & Domains',
    group: 'Reference',
  },
  {
    source: 'CONTRIBUTING.md',
    route: '/contributing/',
    outFile: 'contributing/index.html',
    navTitle: 'Contributing',
    group: 'Reference',
  },
];

const SOURCE_TO_ROUTE = new Map(PAGES.map((p) => [p.source, p.route]));
const LICENSE_FILES = new Set(['LICENSE', 'LICENSE-MIT', 'LICENSE-APACHE']);

const FAVICON_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" role="img"><title>Orbyn</title><style>.t{fill:#f4f3ee}.k{stroke:#1a1a1a;fill:none}.f{fill:#1a1a1a;stroke:#1a1a1a}.d{fill:#1a1a1a}@media (prefers-color-scheme:dark){.t{fill:#101010}.k{stroke:#f4f3ee}.f{fill:#f4f3ee;stroke:#f4f3ee}.d{fill:#f4f3ee}}</style><rect class="t" width="32" height="32" rx="7"/><circle class="k" cx="16" cy="16" r="10.6" stroke-width="3.2"/></svg>';

const BRAND_RING_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 512 512" role="img" aria-hidden="true"><circle cx="256" cy="256" r="124.5" fill="none" stroke="currentColor" stroke-width="34"/></svg>';

export function escapeHtml(str) {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function rewriteHref(rawHref, sourceFile) {
  const trimmed = rawHref.trim();
  if (!trimmed) return '#';
  if (/^(https?:\/\/|mailto:)/i.test(trimmed) || trimmed.startsWith('#')) {
    return trimmed;
  }
  const hashIndex = trimmed.indexOf('#');
  const rawPath = hashIndex === -1 ? trimmed : trimmed.slice(0, hashIndex);
  const hash = hashIndex === -1 ? '' : trimmed.slice(hashIndex);

  if (!rawPath) {
    return hash || '#';
  }

  const baseDir = path.posix.dirname(sourceFile);
  const normalized = path.posix.normalize(path.posix.join(baseDir, rawPath));

  if (SOURCE_TO_ROUTE.has(normalized)) {
    return `${SOURCE_TO_ROUTE.get(normalized)}${hash}`;
  }
  if (LICENSE_FILES.has(normalized)) {
    return `${GITHUB_REPO_URL}/blob/main/${normalized}${hash}`;
  }
  return trimmed;
}

export function isSafeHref(href) {
  const cleaned = href.replace(/[\u0000-\u0020]+/g, '');
  if (!cleaned) return false;
  if (cleaned.startsWith('/') || cleaned.startsWith('#')) return true;
  const lower = cleaned.toLowerCase();
  if (/^(https?:|mailto:)/.test(lower)) return true;
  const firstDelim = cleaned.search(/[/?#]/);
  const prefix = firstDelim === -1 ? cleaned : cleaned.slice(0, firstDelim);
  return !prefix.includes(':');
}

export function stripMarkdownInline(text) {
  return text
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/(^|[\s(>])_([^_]+?)_(?=[\s.,;:!?)]|$)/g, '$1$2')
    .replace(/\\([\\`*_{}[\]()#+\-.!|>])/g, '$1');
}

export function slugify(text, seen) {
  let base = stripMarkdownInline(text)
    .toLowerCase()
    .trim()
    .replace(/[^\p{L}\p{N}\s_-]/gu, '')
    .replace(/\s+/g, '-');
  if (!base) base = 'section';
  const count = seen.get(base) || 0;
  seen.set(base, count + 1);
  return count === 0 ? base : `${base}-${count}`;
}

function applyEmphasisAndEscape(raw) {
  let out = escapeHtml(raw);
  out = out.replace(/\*\*([^*\n]+?)\*\*/g, '<strong>$1</strong>');
  out = out.replace(/(^|[\s(>])__([^_\n]+?)__(?=[\s.,;:!?)]|$)/g, '$1<strong>$2</strong>');
  out = out.replace(/\*([^*\n]+?)\*/g, '<em>$1</em>');
  out = out.replace(/(^|[\s(>])_([^_\n]+?)_(?=[\s.,;:!?)]|$)/g, '$1<em>$2</em>');
  return out;
}

function extractCodeSpans(text, codeTokens, codeRawTokens) {
  let result = '';
  let i = 0;
  while (i < text.length) {
    if (text[i] === '\\' && i + 1 < text.length && text[i + 1] === '`') {
      result += '`';
      i += 2;
      continue;
    }
    if (text[i] === '`') {
      let tickCount = 0;
      while (i + tickCount < text.length && text[i + tickCount] === '`') {
        tickCount++;
      }
      const closeFence = '`'.repeat(tickCount);
      const closeIdx = text.indexOf(closeFence, i + tickCount);
      if (closeIdx !== -1) {
        let inner = text.slice(i + tickCount, closeIdx);
        if (inner.length >= 2 && inner.startsWith(' ') && inner.endsWith(' ') && inner.trim() !== '') {
          inner = inner.slice(1, -1);
        }
        const token = `\x00C${codeTokens.length}\x00`;
        codeTokens.push(`<code>${escapeHtml(inner)}</code>`);
        codeRawTokens.push(inner);
        result += token;
        i = closeIdx + tickCount;
        continue;
      }
    }
    result += text[i];
    i++;
  }
  return result;
}

function restoreTokens(str, codeTokens, linkTokens) {
  let out = str;
  if (linkTokens) {
    out = out.replace(/\x00L(\d+)\x00/g, (_, idx) => linkTokens[Number(idx)]);
  }
  out = out.replace(/\x00C(\d+)\x00/g, (_, idx) => codeTokens[Number(idx)]);
  return out;
}

function parseLinkDestination(str, startIdx) {
  let i = startIdx;
  if (str[i] !== '(') return null;
  i++;
  let depth = 1;
  let raw = '';
  while (i < str.length && depth > 0) {
    const ch = str[i];
    if (ch === '\\' && i + 1 < str.length) {
      raw += str[i + 1];
      i += 2;
      continue;
    }
    if (ch === '(') depth++;
    else if (ch === ')') {
      depth--;
      if (depth === 0) break;
    }
    raw += ch;
    i++;
  }
  if (depth !== 0) return null;
  const trimmed = raw.trim();
  const titleMatch = trimmed.match(/^(\S+)\s+["']([^"']*)["']$/);
  const href = titleMatch ? titleMatch[1] : trimmed;
  const title = titleMatch ? titleMatch[2] : '';
  return { href, title, endIdx: i + 1 };
}

export function renderInline(text, sourceFile) {
  const codeTokens = [];
  const codeRawTokens = [];
  const linkTokens = [];
  const withCode = extractCodeSpans(text, codeTokens, codeRawTokens);

  let withLinks = '';
  let i = 0;
  while (i < withCode.length) {
    if (withCode[i] === '[' || (withCode[i] === '!' && withCode[i + 1] === '[')) {
      const isImage = withCode[i] === '!';
      const bracketStart = isImage ? i + 1 : i;
      let depth = 1;
      let j = bracketStart + 1;
      while (j < withCode.length && depth > 0) {
        if (withCode[j] === '\\' && j + 1 < withCode.length) {
          j += 2;
          continue;
        }
        if (withCode[j] === '[') depth++;
        else if (withCode[j] === ']') depth--;
        j++;
      }
      if (depth === 0 && withCode[j] === '(') {
        const dest = parseLinkDestination(withCode, j);
        if (dest) {
          const labelRaw = withCode.slice(bracketStart + 1, j - 1);
          const resolved = rewriteHref(dest.href, sourceFile);
          if (isSafeHref(resolved)) {
            const labelHtml = restoreTokens(applyEmphasisAndEscape(labelRaw), codeTokens, null);
            const altPlain = stripMarkdownInline(labelRaw).replace(
              /\x00C(\d+)\x00/g,
              (_, idx) => codeRawTokens[Number(idx)],
            );
            const isExternal = /^https?:\/\//i.test(resolved);
            const attrs = isExternal ? ' target="_blank" rel="noopener noreferrer"' : '';
            const titleAttr = dest.title ? ` title="${escapeHtml(dest.title)}"` : '';
            const html = isImage
              ? `<img src="${escapeHtml(resolved)}" alt="${escapeHtml(altPlain)}"${titleAttr}>`
              : `<a href="${escapeHtml(resolved)}"${titleAttr}${attrs}>${labelHtml}</a>`;
            const token = `\x00L${linkTokens.length}\x00`;
            linkTokens.push(html);
            withLinks += token;
            i = dest.endIdx;
            continue;
          }
        }
      }
    }
    withLinks += withCode[i];
    i++;
  }

  const styled = applyEmphasisAndEscape(withLinks);
  return restoreTokens(styled, codeTokens, linkTokens);
}

function splitTableRow(line) {
  let trimmed = line.trim();
  if (trimmed.startsWith('|')) trimmed = trimmed.slice(1);
  if (trimmed.endsWith('|') && !trimmed.endsWith('\\|')) trimmed = trimmed.slice(0, -1);

  const cells = [];
  let current = '';
  let inBackticks = false;
  let tickLen = 0;

  for (let i = 0; i < trimmed.length; i++) {
    const ch = trimmed[i];
    if (ch === '\\' && i + 1 < trimmed.length && trimmed[i + 1] === '|') {
      current += '|';
      i++;
      continue;
    }
    if (ch === '`') {
      let run = 0;
      while (i + run < trimmed.length && trimmed[i + run] === '`') run++;
      if (!inBackticks) {
        inBackticks = true;
        tickLen = run;
      } else if (run === tickLen) {
        inBackticks = false;
      }
      current += '`'.repeat(run);
      i += run - 1;
      continue;
    }
    if (ch === '|' && !inBackticks) {
      cells.push(current.trim());
      current = '';
      continue;
    }
    current += ch;
  }
  cells.push(current.trim());
  return cells;
}

function isTableSeparator(line) {
  return /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?\s*$/.test(line);
}

function parseTableAlignments(line) {
  return splitTableRow(line).map((cell) => {
    const c = cell.trim();
    const left = c.startsWith(':');
    const right = c.endsWith(':');
    if (left && right) return 'center';
    if (right) return 'right';
    return 'left';
  });
}

function isHorizontalRule(line) {
  return /^\s*([-*_])(?:\s*\1){2,}\s*$/.test(line);
}

function getListMarker(line) {
  const expanded = line.replace(/\t/g, '  ');
  const ul = expanded.match(/^(\s*)([-*+])\s+(.*)$/);
  if (ul) return { indent: ul[1].length, ordered: false, content: ul[3] };
  const ol = expanded.match(/^(\s*)\d+[.)]\s+(.*)$/);
  if (ol) return { indent: ol[1].length, ordered: true, content: ol[2] };
  return null;
}

function isBlockStarter(line, nextLine) {
  if (!line.trim()) return true;
  if (/^\s*(#{1,6})\s+/.test(line)) return true;
  if (/^\s*(```|~~~)/.test(line)) return true;
  if (/^\s*>/.test(line)) return true;
  if (isHorizontalRule(line)) return true;
  if (getListMarker(line)) return true;
  if (line.includes('|') && nextLine && isTableSeparator(nextLine)) return true;
  return false;
}

function renderListBlock(lines, startIndex, sourceFile) {
  const items = [];
  let i = startIndex;

  while (i < lines.length) {
    const marker = getListMarker(lines[i]);
    if (!marker) break;
    const item = {
      indent: marker.indent,
      ordered: marker.ordered,
      textParts: [marker.content],
    };
    i++;
    while (i < lines.length) {
      const next = lines[i];
      if (!next.trim()) {
        // Peek ahead: if next non-empty line is a list item, consume blank line and continue
        let peek = i + 1;
        while (peek < lines.length && !lines[peek].trim()) peek++;
        if (peek < lines.length && getListMarker(lines[peek])) {
          i = peek;
          break;
        }
        break;
      }
      if (getListMarker(next)) break;
      if (isBlockStarter(next, lines[i + 1])) break;
      item.textParts.push(next.trim());
      i++;
    }
    items.push(item);
  }

  function buildTree(idx, minIndent) {
    const first = items[idx];
    const tag = first.ordered ? 'ol' : 'ul';
    let html = `<${tag}>`;
    let cur = idx;
    while (cur < items.length && items[cur].indent >= minIndent) {
      if (items[cur].indent > first.indent) {
        // Should have been consumed as child, but guard safely
        break;
      }
      const entry = items[cur];
      html += `<li>${renderInline(entry.textParts.join(' '), sourceFile)}`;
      cur++;
      if (cur < items.length && items[cur].indent > entry.indent) {
        const sub = buildTree(cur, items[cur].indent);
        html += sub.html;
        cur = sub.nextIdx;
      }
      html += '</li>';
    }
    html += `</${tag}>`;
    return { html, nextIdx: cur };
  }

  const built = buildTree(0, items[0].indent);
  return { html: built.html, nextLineIndex: i };
}

function isWarningCallout(rawInnerMarkdown) {
  const trimmed = rawInnerMarkdown.trim();
  return /^\*\*(Orbyn products only|Test data only|Warning|Caution|Important|Security notice|Note):?\*\*/i.test(
    trimmed,
  );
}

function diagramPreview(source, heading) {
  const svg = renderMermaidSVG(source, { font: 'system-ui' }).replace(/^\s*@import url\([^\n]*\);/gm, '');
  const encoded = Buffer.from(svg).toString('base64');
  const alt = escapeHtml(heading || 'Architecture diagram');
  return `<div class="diagram"><img alt="${alt}" src="data:image/svg+xml;base64,${encoded}"></div><details class="diagram-source"><summary>Mermaid source</summary>`;
}

export function renderMarkdown(markdown, sourceFile, sharedState = null) {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const state = sharedState || {
    seenSlugs: new Map(),
    headings: [],
    title: '',
    plainParts: [],
  };

  const blocks = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    if (!line.trim()) {
      i++;
      continue;
    }

    // Fenced code block
    const fenceMatch = line.match(/^\s*(```+|~~~+)(.*)$/);
    if (fenceMatch) {
      const fence = fenceMatch[1];
      const fenceChar = fence[0];
      const fenceLen = fence.length;
      const lang = fenceMatch[2].trim().split(/\s+/)[0] || '';
      const codeLines = [];
      i++;
      while (i < lines.length) {
        const closeMatch = lines[i].match(/^\s*(```+|~~~+)\s*$/);
        if (closeMatch && closeMatch[1][0] === fenceChar && closeMatch[1].length >= fenceLen) {
          i++;
          break;
        }
        codeLines.push(lines[i]);
        i++;
      }
      const code = codeLines.join('\n');
      const isMermaid = lang.toLowerCase() === 'mermaid';
      const badge = isMermaid ? 'Mermaid' : lang || 'text';
      const langClass = lang ? ` class="language-${escapeHtml(lang.toLowerCase())}"` : '';
      const blockClass = isMermaid ? 'code-block code-block--mermaid' : 'code-block';
      // Keep diagrams isolated as images. No remote fonts, script or raw SVG in the page.
      const preview = isMermaid ? diagramPreview(code, state.headings.at(-1)?.text || state.title) : '';
      blocks.push(
        `${preview}<div class="${blockClass}"><div class="code-header"><span class="code-lang">${escapeHtml(badge)}</span><button type="button" class="copy-btn" data-copy aria-label="Copy code">Copy</button></div><pre><code${langClass}>${escapeHtml(code)}</code></pre></div>`,
      );
      if (isMermaid) blocks.push('</details>');
      else state.plainParts.push(code);
      continue;
    }

    // Heading
    const headingMatch = line.match(/^\s*(#{1,6})\s+(.+?)\s*#*\s*$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const rawHeading = headingMatch[2];
      const plainHeading = stripMarkdownInline(rawHeading).trim();
      const id = slugify(rawHeading, state.seenSlugs);
      if (level === 1 && !state.title) {
        state.title = plainHeading;
      }
      if (level === 2 || level === 3) {
        state.headings.push({ level, id, text: plainHeading });
      }
      state.plainParts.push(plainHeading);
      const inner = renderInline(rawHeading, sourceFile);
      blocks.push(
        `<h${level} id="${escapeHtml(id)}">${inner}<a class="heading-anchor" href="#${escapeHtml(id)}" aria-label="Permalink to ${escapeHtml(plainHeading)}">#</a></h${level}>`,
      );
      i++;
      continue;
    }

    // Horizontal rule
    if (isHorizontalRule(line)) {
      blocks.push('<hr>');
      i++;
      continue;
    }

    // Blockquote
    if (/^\s*>/.test(line)) {
      const quoteLines = [];
      while (i < lines.length && (/^\s*>/.test(lines[i]) || (lines[i].trim() && quoteLines.length > 0 && !isBlockStarter(lines[i], lines[i + 1])))) {
        quoteLines.push(lines[i].replace(/^\s*>\s?/, ''));
        i++;
      }
      const innerMd = quoteLines.join('\n');
      const warn = isWarningCallout(innerMd);
      const innerRendered = renderMarkdown(innerMd, sourceFile, {
        seenSlugs: state.seenSlugs,
        headings: [],
        title: state.title,
        plainParts: state.plainParts,
      });
      const cls = warn ? 'callout callout-warning' : 'callout';
      blocks.push(`<blockquote class="${cls}">${innerRendered.html}</blockquote>`);
      continue;
    }

    // GFM Table
    if (line.includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      const headers = splitTableRow(line);
      const aligns = parseTableAlignments(lines[i + 1]);
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].trim() && lines[i].includes('|')) {
        rows.push(splitTableRow(lines[i]));
        i++;
      }
      const thead = `<thead><tr>${headers
        .map((cell, idx) => {
          const align = aligns[idx] || 'left';
          state.plainParts.push(stripMarkdownInline(cell));
          return `<th align="${align}">${renderInline(cell, sourceFile)}</th>`;
        })
        .join('')}</tr></thead>`;
      const tbody = `<tbody>${rows
        .map(
          (row) =>
            `<tr>${headers
              .map((_, idx) => {
                const cell = row[idx] || '';
                const align = aligns[idx] || 'left';
                state.plainParts.push(stripMarkdownInline(cell));
                return `<td align="${align}">${renderInline(cell, sourceFile)}</td>`;
              })
              .join('')}</tr>`,
        )
        .join('')}</tbody>`;
      blocks.push(`<div class="table-wrap"><table>${thead}${tbody}</table></div>`);
      continue;
    }

    // Lists
    if (getListMarker(line)) {
      const renderedList = renderListBlock(lines, i, sourceFile);
      const listPlain = lines
        .slice(i, renderedList.nextLineIndex)
        .map((l) => stripMarkdownInline(l.replace(/^\s*(?:[-*+]|\d+[.)])\s+/, '')))
        .join(' ');
      state.plainParts.push(listPlain);
      blocks.push(renderedList.html);
      i = renderedList.nextLineIndex;
      continue;
    }

    // Paragraph
    const paraLines = [];
    while (i < lines.length && lines[i].trim() && !isBlockStarter(lines[i], lines[i + 1])) {
      paraLines.push(lines[i].trim());
      i++;
    }
    const paraText = paraLines.join(' ');
    state.plainParts.push(stripMarkdownInline(paraText));
    blocks.push(`<p>${renderInline(paraText, sourceFile)}</p>`);
  }

  return {
    html: blocks.join('\n'),
    title: state.title || 'Orbyn Documentation',
    headings: state.headings,
    plainText: state.plainParts.join(' ').replace(/\s+/g, ' ').trim(),
  };
}

function buildNavHtml(activeRoute) {
  const groups = [];
  const byGroup = new Map();
  for (const page of PAGES) {
    if (!byGroup.has(page.group)) {
      byGroup.set(page.group, []);
      groups.push(page.group);
    }
    byGroup.get(page.group).push(page);
  }

  return groups
    .map((groupName) => {
      const links = byGroup
        .get(groupName)
        .map((page) => {
          const current = page.route === activeRoute;
          return `<a class="nav-link${current ? ' is-active' : ''}" href="${page.route}"${current ? ' aria-current="page"' : ''}>${escapeHtml(page.navTitle)}</a>`;
        })
        .join('');
      return `<div class="nav-group"><div class="nav-group-title">${escapeHtml(groupName)}</div>${links}</div>`;
    })
    .join('');
}

function buildTocHtml(headings) {
  if (!headings || headings.length === 0) return '';
  const items = headings
    .map(
      (h) =>
        `<li class="toc-item toc-level-${h.level}"><a href="#${escapeHtml(h.id)}">${escapeHtml(h.text)}</a></li>`,
    )
    .join('');
  return `<aside class="toc" aria-label="On this page"><div class="toc-title">On this page</div><ul class="toc-list">${items}</ul></aside>`;
}

function buildPagerHtml(pageIndex) {
  if (pageIndex < 0) return '';
  const prev = pageIndex > 0 ? PAGES[pageIndex - 1] : null;
  const next = pageIndex < PAGES.length - 1 ? PAGES[pageIndex + 1] : null;
  if (!prev && !next) return '';
  return `<nav class="pager" aria-label="Page navigation">${
    prev
      ? `<a class="pager-link pager-prev" href="${prev.route}"><span class="pager-dir">Previous</span><span class="pager-title">${escapeHtml(prev.navTitle)}</span></a>`
      : '<span></span>'
  }${
    next
      ? `<a class="pager-link pager-next" href="${next.route}"><span class="pager-dir">Next</span><span class="pager-title">${escapeHtml(next.navTitle)}</span></a>`
      : '<span></span>'
  }</nav>`;
}

function renderDocument({ pageTitle, metaDescription, activeRoute, contentHtml, headings, pageIndex }) {
  const fullTitle = activeRoute === '/' ? 'doc.orbyn.dev — Orbyn Documentation' : `${pageTitle} — doc.orbyn.dev`;
  const navHtml = buildNavHtml(activeRoute);
  const tocHtml = buildTocHtml(headings);
  const pagerHtml = buildPagerHtml(pageIndex);

  return `<!doctype html>
<html lang="en" data-theme="light">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(fullTitle)}</title>
  <meta name="description" content="${escapeHtml(metaDescription)}">
  <link rel="icon" href="/favicon.svg" type="image/svg+xml">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500&display=swap">
  <!-- Set saved or OS-preferred theme before first paint to prevent flash -->
  <script>
    (function () {
      try {
        var saved = localStorage.getItem('orbyn-doc-theme');
        if (saved === 'light' || saved === 'dark' || saved === 'dim') {
          document.documentElement.setAttribute('data-theme', saved);
        } else if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
          document.documentElement.setAttribute('data-theme', 'dark');
        }
      } catch (_) {}
    })();
  </script>
  <link rel="stylesheet" href="/assets/site.css">
</head>
<body>
  <a class="skip-link" href="#main-content">Skip to content</a>
  <header class="topbar">
    <div class="topbar-left">
      <button type="button" class="icon-btn mobile-nav-toggle" data-nav-toggle aria-label="Toggle navigation" aria-expanded="false">
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M2.5 4h11M2.5 8h11M2.5 12h11"/></svg>
      </button>
      <button type="button" class="icon-btn desktop-nav-toggle" data-rail-toggle aria-label="Collapse sidebar" title="Toggle sidebar">
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="2" y="2.5" width="12" height="11" rx="2"/><path d="M6 2.5v11"/></svg>
      </button>
      <a class="brand" href="/">
        ${BRAND_RING_SVG}
        <span class="brand-name">doc.orbyn.dev</span>
      </a>
    </div>
    <div class="topbar-right">
      <button type="button" class="search-trigger" data-search-open aria-label="Search documentation">
        <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="7" cy="7" r="4.5"/><path d="M10.5 10.5 14 14" stroke-linecap="round"/></svg>
        <span class="search-trigger-label">Search docs...</span>
        <kbd class="search-kbd">/</kbd>
      </button>
      <div class="theme-switcher" role="group" aria-label="Theme">
        <button type="button" class="theme-btn" data-theme-value="light">Light</button>
        <button type="button" class="theme-btn" data-theme-value="dark">Dark</button>
        <button type="button" class="theme-btn" data-theme-value="dim">Dim</button>
      </div>
      <nav class="topbar-links" aria-label="External links">
        <a href="https://orbyn.dev" target="_blank" rel="noopener noreferrer">orbyn.dev</a>
        <a href="${GITHUB_REPO_URL}" target="_blank" rel="noopener noreferrer">GitHub</a>
      </nav>
    </div>
  </header>

  <div class="nav-backdrop" data-nav-backdrop hidden></div>

  <div class="shell">
    <aside class="sidebar" id="docs-sidebar" aria-label="Documentation navigation">
      <nav class="sidebar-nav">
        ${navHtml}
      </nav>
    </aside>

    <main class="main" id="main-content" tabindex="-1">
      <article class="prose">
        ${contentHtml}
        ${pagerHtml}
      </article>
    </main>

    ${tocHtml}
  </div>

  <div class="search-modal" id="search-modal" role="dialog" aria-modal="true" aria-labelledby="search-modal-title" hidden>
    <div class="search-dialog">
      <div class="search-input-row">
        <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><circle cx="7" cy="7" r="4.5"/><path d="M10.5 10.5 14 14" stroke-linecap="round"/></svg>
        <label id="search-modal-title" for="search-input" class="sr-only">Search documentation</label>
        <input id="search-input" class="search-input" type="search" placeholder="Search documentation..." autocomplete="off">
        <button type="button" class="search-close" data-search-close>Esc</button>
      </div>
      <div class="search-results" id="search-results" role="listbox"></div>
    </div>
  </div>

  <script src="/assets/site.js" defer></script>
</body>
</html>
`;
}

function buildCss() {
  return `:root,
[data-theme="light"] {
  color-scheme: light;
  --bg: #ffffff;
  --bg-rail: #f6f6f6;
  --bg-elevated: #ffffff;
  --bg-code: #f6f6f6;
  --bg-hover: rgb(0 0 0 / 4%);
  --bg-active: rgb(0 0 0 / 7%);
  --ink: rgb(0 0 0 / 92%);
  --ink-muted: rgb(0 0 0 / 60%);
  --ink-subtle: rgb(0 0 0 / 44%);
  --accent: #111111;
  --accent-ink: #ffffff;
  --border: rgb(0 0 0 / 7%);
  --border-strong: rgb(0 0 0 / 14%);
  --amber: #c2710a;
  --amber-bg: rgb(194 113 10 / 7%);
  --amber-border: rgb(194 113 10 / 28%);
  --red: #c22020;
  --red-bg: rgb(194 32 32 / 8%);
}

[data-theme="dark"] {
  color-scheme: dark;
  --bg: #0a0a0a;
  --bg-rail: #000000;
  --bg-elevated: #121212;
  --bg-code: #121212;
  --bg-hover: rgb(255 255 255 / 5%);
  --bg-active: rgb(255 255 255 / 9%);
  --ink: rgb(255 255 255 / 94%);
  --ink-muted: rgb(255 255 255 / 64%);
  --ink-subtle: rgb(255 255 255 / 44%);
  --accent: #ffffff;
  --accent-ink: #0a0a0a;
  --border: rgb(255 255 255 / 7.5%);
  --border-strong: rgb(255 255 255 / 16%);
  --amber: #fbbf24;
  --amber-bg: rgb(251 191 36 / 8%);
  --amber-border: rgb(251 191 36 / 28%);
  --red: #f05252;
  --red-bg: rgb(240 82 82 / 10%);
}

[data-theme="dim"] {
  color-scheme: dark;
  --bg: #161616;
  --bg-rail: #101010;
  --bg-elevated: #1d1d1d;
  --bg-code: #1c1c1c;
  --bg-hover: rgb(255 255 255 / 5%);
  --bg-active: rgb(255 255 255 / 9%);
  --ink: rgb(255 255 255 / 92%);
  --ink-muted: rgb(255 255 255 / 64%);
  --ink-subtle: rgb(255 255 255 / 45%);
  --accent: #ffffff;
  --accent-ink: #101010;
  --border: rgb(255 255 255 / 8.5%);
  --border-strong: rgb(255 255 255 / 16%);
  --amber: #fbbf24;
  --amber-bg: rgb(251 191 36 / 8%);
  --amber-border: rgb(251 191 36 / 28%);
  --red: #f05252;
  --red-bg: rgb(240 82 82 / 10%);
}

*,
*::before,
*::after {
  box-sizing: border-box;
}

html {
  --font-sans: "Geist", system-ui, -apple-system, "Segoe UI", sans-serif;
  --font-mono: "JetBrains Mono", ui-monospace, Menlo, Consolas, monospace;
  --nav-width: 224px;
  --header-height: 52px;
  font-family: var(--font-sans);
  font-size: 15px;
  line-height: 1.65;
  background: var(--bg);
  color: var(--ink);
  -webkit-font-smoothing: antialiased;
}

body {
  margin: 0;
  min-height: 100vh;
  background: var(--bg);
  color: var(--ink);
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}

.skip-link {
  position: absolute;
  left: -9999px;
  top: 0;
  z-index: 200;
  padding: 0.5rem 0.9rem;
  background: var(--accent);
  color: var(--accent-ink);
  font-size: 0.875rem;
  font-weight: 500;
  text-decoration: none;
  border-radius: 6px;
}

.skip-link:focus {
  left: 0.75rem;
  top: 0.75rem;
}

.topbar {
  position: sticky;
  top: 0;
  z-index: 40;
  height: var(--header-height);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 0 1rem;
  background: var(--bg);
  border-bottom: 1px solid var(--border);
}

.topbar-left,
.topbar-right {
  display: flex;
  align-items: center;
  gap: 0.65rem;
}

.brand {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  color: var(--ink);
  text-decoration: none;
  font-weight: 600;
  font-size: 0.9375rem;
  letter-spacing: -0.015em;
}

.icon-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  padding: 0;
  border: 1px solid var(--border);
  border-radius: 6px;
  background: transparent;
  color: var(--ink-muted);
  cursor: pointer;
}

.icon-btn:hover {
  background: var(--bg-hover);
  color: var(--ink);
}

.mobile-nav-toggle {
  display: none;
}

.search-trigger {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  height: 30px;
  padding: 0 0.6rem;
  border: 1px solid var(--border);
  border-radius: 6px;
  background: var(--bg-rail);
  color: var(--ink-muted);
  font: inherit;
  font-size: 0.8125rem;
  cursor: pointer;
}

.search-trigger:hover {
  border-color: var(--border-strong);
  color: var(--ink);
}

.search-kbd {
  font-family: var(--font-mono);
  font-size: 0.6875rem;
  padding: 0.05rem 0.35rem;
  border: 1px solid var(--border);
  border-radius: 4px;
  background: var(--bg);
  color: var(--ink-subtle);
}

.theme-switcher {
  display: inline-flex;
  padding: 2px;
  border: 1px solid var(--border);
  border-radius: 7px;
  background: var(--bg-rail);
}

.theme-btn {
  border: 0;
  background: transparent;
  color: var(--ink-muted);
  font: inherit;
  font-size: 0.75rem;
  font-weight: 500;
  padding: 0.2rem 0.5rem;
  border-radius: 5px;
  cursor: pointer;
}

.theme-btn:hover {
  color: var(--ink);
}

.theme-btn.is-active {
  background: var(--bg);
  color: var(--ink);
  box-shadow: 0 1px 2px rgb(0 0 0 / 8%);
}

.topbar-links {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  font-size: 0.8125rem;
}

.topbar-links a {
  color: var(--ink-muted);
  text-decoration: none;
}

.topbar-links a:hover {
  color: var(--ink);
}

.shell {
  display: grid;
  grid-template-columns: var(--nav-width) minmax(0, 1fr) 204px;
  min-height: calc(100vh - var(--header-height));
}

@media (min-width: 861px) {
  [data-nav-collapsed="true"] .shell {
    grid-template-columns: 0 minmax(0, 1fr) 204px;
  }
  [data-nav-collapsed="true"] .sidebar {
    width: 0;
    padding: 0;
    border-right: 0;
    overflow: hidden;
  }
}

.sidebar {
  width: var(--nav-width);
  background: var(--bg-rail);
  border-right: 1px solid var(--border);
  padding: 1.25rem 0.75rem;
  position: sticky;
  top: var(--header-height);
  height: calc(100vh - var(--header-height));
  overflow-y: auto;
}

.nav-group + .nav-group {
  margin-top: 1.25rem;
}

.nav-group-title {
  padding: 0 0.5rem 0.35rem;
  font-size: 0.6875rem;
  font-weight: 600;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: var(--ink-subtle);
}

.nav-link {
  display: block;
  padding: 0.375rem 0.55rem;
  border-radius: 6px;
  font-size: 0.84375rem;
  color: var(--ink-muted);
  text-decoration: none;
  line-height: 1.35;
}

.nav-link:hover {
  background: var(--bg-hover);
  color: var(--ink);
}

.nav-link.is-active {
  background: var(--bg-active);
  color: var(--accent);
  font-weight: 600;
}

.main {
  min-width: 0;
  padding: 2.25rem 2rem 4rem;
}

.prose {
  max-width: 72ch;
  margin: 0 auto;
}

.prose h1,
.prose h2,
.prose h3,
.prose h4,
.prose h5,
.prose h6 {
  color: var(--ink);
  font-weight: 600;
  letter-spacing: -0.02em;
  line-height: 1.25;
  scroll-margin-top: calc(var(--header-height) + 1rem);
}

.prose h1 {
  font-size: 1.9rem;
  margin: 0 0 1rem;
}

.prose h2 {
  font-size: 1.35rem;
  margin: 2.25rem 0 0.75rem;
  padding-top: 1.25rem;
  border-top: 1px solid var(--border);
}

.prose h3 {
  font-size: 1.075rem;
  margin: 1.5rem 0 0.5rem;
}

.prose h4 {
  font-size: 0.95rem;
  margin: 1.25rem 0 0.4rem;
}

.heading-anchor {
  margin-left: 0.4rem;
  color: var(--ink-subtle);
  text-decoration: none;
  opacity: 0;
  font-weight: 400;
  transition: opacity 0.12s ease;
}

.prose h1:hover .heading-anchor,
.prose h2:hover .heading-anchor,
.prose h3:hover .heading-anchor,
.prose h4:hover .heading-anchor,
.heading-anchor:focus {
  opacity: 1;
}

.prose p {
  margin: 0 0 1rem;
}

.prose a {
  color: var(--accent);
  text-decoration: underline;
  text-decoration-color: var(--border-strong);
  text-underline-offset: 3px;
}

.prose a:hover {
  text-decoration-color: var(--accent);
}

.prose ul,
.prose ol {
  margin: 0 0 1rem;
  padding-left: 1.4rem;
}

.prose li {
  margin: 0.3rem 0;
}

.prose li > ul,
.prose li > ol {
  margin-top: 0.3rem;
  margin-bottom: 0.3rem;
}

.prose hr {
  border: 0;
  border-top: 1px solid var(--border);
  margin: 2rem 0;
}

.prose code {
  font-family: var(--font-mono);
  font-size: 0.84em;
  padding: 0.12em 0.35em;
  border-radius: 4px;
  background: var(--bg-code);
  border: 1px solid var(--border);
  color: var(--accent);
}

.code-block {
  margin: 1rem 0 1.25rem;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--bg-code);
  overflow: hidden;
}

.code-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0.35rem 0.75rem;
  border-bottom: 1px solid var(--border);
  font-family: var(--font-mono);
  font-size: 0.72rem;
  color: var(--ink-muted);
}

.copy-btn {
  border: 1px solid var(--border);
  border-radius: 5px;
  background: var(--bg);
  color: var(--ink-muted);
  font-family: var(--font-sans);
  font-size: 0.72rem;
  padding: 0.15rem 0.5rem;
  cursor: pointer;
}

.copy-btn:hover {
  color: var(--ink);
  border-color: var(--border-strong);
}

.code-block pre {
  margin: 0;
  padding: 0.85rem 1rem;
  overflow-x: auto;
  font-family: var(--font-mono);
  font-size: 0.8125rem;
  line-height: 1.55;
}

.code-block pre code {
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--ink);
  font-size: inherit;
}

.diagram {
  overflow-x: auto;
  padding: 1rem;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--bg-code);
}
.diagram img { display: block; margin: auto; max-width: none; mix-blend-mode: multiply; }
[data-theme="dark"] .diagram img,
[data-theme="dim"] .diagram img { filter: invert(1); mix-blend-mode: screen; }
.diagram-source summary { cursor: pointer; color: var(--ink-muted); padding: .5rem 0; }

.code-block--mermaid pre code {
  color: var(--ink-muted);
}

.table-wrap {
  margin: 1rem 0 1.25rem;
  overflow-x: auto;
  border: 1px solid var(--border);
  border-radius: 8px;
}

table {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.84375rem;
  line-height: 1.45;
}

th,
td {
  padding: 0.55rem 0.75rem;
  border-bottom: 1px solid var(--border);
  vertical-align: top;
}

th {
  background: var(--bg-rail);
  font-weight: 600;
  color: var(--ink);
  white-space: nowrap;
}

tbody tr:last-child td {
  border-bottom: 0;
}

.callout {
  margin: 1.1rem 0;
  padding: 0.8rem 1rem;
  border-left: 3px solid var(--border-strong);
  background: var(--bg-rail);
  border-radius: 0 6px 6px 0;
}

.callout p:last-child {
  margin-bottom: 0;
}

.callout-warning {
  border-left-color: var(--amber);
  background: var(--amber-bg);
  border-top: 1px solid var(--amber-border);
  border-right: 1px solid var(--amber-border);
  border-bottom: 1px solid var(--amber-border);
}

.callout-warning strong:first-child {
  color: var(--amber);
}

.error-badge {
  display: inline-block;
  padding: 0.15rem 0.55rem;
  border-radius: 5px;
  font-family: var(--font-mono);
  font-size: 0.75rem;
  font-weight: 600;
  color: var(--red);
  background: var(--red-bg);
  margin-bottom: 0.75rem;
}

.pager {
  display: flex;
  justify-content: space-between;
  gap: 1rem;
  margin-top: 3rem;
  padding-top: 1.5rem;
  border-top: 1px solid var(--border);
}

.pager-link {
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
  padding: 0.65rem 0.9rem;
  border: 1px solid var(--border);
  border-radius: 8px;
  text-decoration: none;
  min-width: 140px;
}

.pager-link:hover {
  border-color: var(--border-strong);
  background: var(--bg-hover);
}

.pager-next {
  text-align: right;
  margin-left: auto;
}

.pager-dir {
  font-size: 0.72rem;
  color: var(--ink-subtle);
}

.pager-title {
  font-size: 0.875rem;
  font-weight: 600;
  color: var(--ink);
}

.toc {
  padding: 2.25rem 1rem 2rem 0.25rem;
  position: sticky;
  top: var(--header-height);
  height: calc(100vh - var(--header-height));
  overflow-y: auto;
}

.toc-title {
  font-size: 0.6875rem;
  font-weight: 600;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: var(--ink-subtle);
  margin-bottom: 0.6rem;
}

.toc-list {
  list-style: none;
  margin: 0;
  padding: 0;
  border-left: 1px solid var(--border);
}

.toc-item a {
  display: block;
  padding: 0.25rem 0 0.25rem 0.75rem;
  font-size: 0.78125rem;
  color: var(--ink-muted);
  text-decoration: none;
  line-height: 1.35;
}

.toc-item.toc-level-3 a {
  padding-left: 1.35rem;
  font-size: 0.75rem;
}

.toc-item a:hover {
  color: var(--ink);
}

.search-modal[hidden] {
  display: none;
}

.search-modal {
  position: fixed;
  inset: 0;
  z-index: 100;
  display: flex;
  align-items: flex-start;
  justify-content: center;
  padding: 12vh 1rem 1rem;
  background: rgb(0 0 0 / 48%);
}

.search-dialog {
  width: 100%;
  max-width: 560px;
  border: 1px solid var(--border-strong);
  border-radius: 10px;
  background: var(--bg-elevated);
  box-shadow: 0 18px 48px rgb(0 0 0 / 28%);
  overflow: hidden;
}

.search-input-row {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  padding: 0.7rem 0.9rem;
  border-bottom: 1px solid var(--border);
  color: var(--ink-muted);
}

.search-input {
  flex: 1;
  border: 0;
  outline: 0;
  background: transparent;
  color: var(--ink);
  font: inherit;
  font-size: 0.9375rem;
}

.search-close {
  border: 1px solid var(--border);
  border-radius: 4px;
  background: var(--bg);
  color: var(--ink-subtle);
  font-family: var(--font-mono);
  font-size: 0.7rem;
  padding: 0.15rem 0.4rem;
  cursor: pointer;
}

.search-results {
  max-height: 55vh;
  overflow-y: auto;
  padding: 0.4rem;
}

.search-result {
  display: block;
  padding: 0.55rem 0.75rem;
  border-radius: 6px;
  text-decoration: none;
  color: var(--ink);
}

.search-result:hover,
.search-result.is-selected {
  background: var(--bg-hover);
}

.search-result-title {
  font-size: 0.875rem;
  font-weight: 600;
}

.search-result-snippet {
  font-size: 0.78125rem;
  color: var(--ink-muted);
  margin-top: 0.15rem;
}

.search-empty {
  padding: 1rem;
  text-align: center;
  font-size: 0.84375rem;
  color: var(--ink-muted);
}

@media (max-width: 1160px) {
  .shell {
    grid-template-columns: var(--nav-width) minmax(0, 1fr);
  }
  .toc {
    display: none;
  }
}

@media (min-width: 861px) and (max-width: 1160px) {
  [data-nav-collapsed="true"] .shell {
    grid-template-columns: 0 minmax(0, 1fr);
  }
}

@media (max-width: 860px) {
  .mobile-nav-toggle {
    display: inline-flex;
  }
  .desktop-nav-toggle,
  .topbar-links,
  .search-trigger-label,
  .search-kbd {
    display: none;
  }
  .shell {
    grid-template-columns: minmax(0, 1fr);
  }
  .sidebar {
    position: fixed;
    left: 0;
    top: var(--header-height);
    z-index: 60;
    width: var(--nav-width);
    height: calc(100vh - var(--header-height));
    transform: translateX(-100%);
    transition: transform 0.16s ease;
  }
  [data-nav-open="true"] .sidebar {
    transform: translateX(0);
  }
  .nav-backdrop:not([hidden]) {
    display: block;
    position: fixed;
    inset: var(--header-height) 0 0 0;
    z-index: 50;
    background: rgb(0 0 0 / 40%);
  }
  .main {
    padding: 1.5rem 1rem 3rem;
  }
}
`;
}

function buildClientJs() {
  return `(function () {
  var THEME_KEY = 'orbyn-doc-theme';
  var root = document.documentElement;

  function applyTheme(theme, persist) {
    if (theme !== 'light' && theme !== 'dark' && theme !== 'dim') return;
    root.setAttribute('data-theme', theme);
    if (persist) {
      try {
        localStorage.setItem(THEME_KEY, theme);
      } catch (_) {}
    }
    var buttons = document.querySelectorAll('[data-theme-value]');
    for (var i = 0; i < buttons.length; i++) {
      var btn = buttons[i];
      var active = btn.getAttribute('data-theme-value') === theme;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    }
  }

  applyTheme(root.getAttribute('data-theme') || 'light', false);

  document.addEventListener('click', function (e) {
    var themeBtn = e.target.closest('[data-theme-value]');
    if (themeBtn) {
      applyTheme(themeBtn.getAttribute('data-theme-value'), true);
      return;
    }

    var copyBtn = e.target.closest('[data-copy]');
    if (copyBtn) {
      var block = copyBtn.closest('.code-block');
      var codeEl = block && block.querySelector('pre code');
      if (codeEl && navigator.clipboard) {
        navigator.clipboard.writeText(codeEl.textContent || '').then(function () {
          copyBtn.textContent = 'Copied';
          setTimeout(function () {
            copyBtn.textContent = 'Copy';
          }, 1400);
        });
      }
      return;
    }

    if (e.target.closest('[data-rail-toggle]')) {
      var collapsed = root.getAttribute('data-nav-collapsed') === 'true';
      root.setAttribute('data-nav-collapsed', collapsed ? 'false' : 'true');
      return;
    }

    if (e.target.closest('[data-nav-toggle]')) {
      setMobileNav(root.getAttribute('data-nav-open') !== 'true');
      return;
    }

    if (e.target.closest('[data-nav-backdrop]') || e.target.closest('.sidebar .nav-link')) {
      setMobileNav(false);
      return;
    }

    if (e.target.closest('[data-search-open]')) {
      openSearch();
      return;
    }

    if (e.target.closest('[data-search-close]') || e.target.id === 'search-modal') {
      closeSearch();
    }
  });

  function setMobileNav(open) {
    root.setAttribute('data-nav-open', open ? 'true' : 'false');
    var backdrop = document.querySelector('[data-nav-backdrop]');
    var toggle = document.querySelector('[data-nav-toggle]');
    if (backdrop) backdrop.hidden = !open;
    if (toggle) toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
  }

  var searchIndex = null;
  var searchModal = document.getElementById('search-modal');
  var searchInput = document.getElementById('search-input');
  var searchResults = document.getElementById('search-results');

  function loadIndex() {
    if (searchIndex) return Promise.resolve(searchIndex);
    return fetch('/search-index.json')
      .then(function (r) { return r.json(); })
      .then(function (data) {
        searchIndex = data;
        return data;
      })
      .catch(function () {
        return [];
      });
  }

  function renderResults(query) {
    if (!searchResults) return;
    searchResults.textContent = '';
    if (!searchIndex) {
      var loading = document.createElement('div');
      loading.className = 'search-empty';
      loading.textContent = 'Loading index...';
      searchResults.appendChild(loading);
      return;
    }
    var q = query.trim().toLowerCase();
    var matches = [];
    for (var i = 0; i < searchIndex.length; i++) {
      var item = searchIndex[i];
      var titleMatch = item.title.toLowerCase().indexOf(q) !== -1;
      var matchedHeading = null;
      for (var j = 0; j < item.headings.length; j++) {
        if (q && item.headings[j].text.toLowerCase().indexOf(q) !== -1) {
          matchedHeading = item.headings[j];
          break;
        }
      }
      var contentIdx = q ? item.content.toLowerCase().indexOf(q) : 0;
      if (!q || titleMatch || matchedHeading || contentIdx !== -1) {
        var href = matchedHeading ? item.route + '#' + matchedHeading.id : item.route;
        var title = matchedHeading ? item.navTitle + ' / ' + matchedHeading.text : item.title;
        var start = Math.max(0, contentIdx - 40);
        var snippet = item.content.slice(start, start + 140);
        if (start > 0) snippet = '...' + snippet;
        matches.push({ href: href, title: title, snippet: snippet });
      }
    }

    if (matches.length === 0) {
      var empty = document.createElement('div');
      empty.className = 'search-empty';
      empty.textContent = 'No matching documentation found.';
      searchResults.appendChild(empty);
      return;
    }

    var frag = document.createDocumentFragment();
    var limit = Math.min(matches.length, 12);
    for (var k = 0; k < limit; k++) {
      var m = matches[k];
      var link = document.createElement('a');
      link.className = 'search-result';
      link.setAttribute('role', 'option');
      link.setAttribute('href', m.href);

      var titleEl = document.createElement('div');
      titleEl.className = 'search-result-title';
      titleEl.textContent = m.title;

      var snippetEl = document.createElement('div');
      snippetEl.className = 'search-result-snippet';
      snippetEl.textContent = m.snippet;

      link.appendChild(titleEl);
      link.appendChild(snippetEl);
      frag.appendChild(link);
    }
    searchResults.appendChild(frag);
  }

  function openSearch() {
    if (!searchModal) return;
    searchModal.hidden = false;
    loadIndex().then(function () {
      renderResults(searchInput ? searchInput.value : '');
    });
    if (searchInput) {
      searchInput.focus();
      searchInput.select();
    }
  }

  function closeSearch() {
    if (!searchModal) return;
    searchModal.hidden = true;
  }

  if (searchInput) {
    searchInput.addEventListener('input', function () {
      renderResults(searchInput.value);
    });
  }

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      if (searchModal && !searchModal.hidden) {
        closeSearch();
        return;
      }
      if (root.getAttribute('data-nav-open') === 'true') {
        setMobileNav(false);
        return;
      }
    }
    var tag = document.activeElement && document.activeElement.tagName;
    var typing = tag === 'INPUT' || tag === 'TEXTAREA' || (document.activeElement && document.activeElement.isContentEditable);
    if ((e.key === 'k' && (e.metaKey || e.ctrlKey)) || (!typing && e.key === '/')) {
      e.preventDefault();
      openSearch();
    }
  });
})();
`;
}

export function buildSite() {
  fs.rmSync(DIST, { recursive: true, force: true });
  fs.mkdirSync(path.join(DIST, 'assets'), { recursive: true });

  const searchIndex = [];

  PAGES.forEach((page, index) => {
    const rawMd = fs.readFileSync(path.join(ROOT, page.source), 'utf8');
    const rendered = renderMarkdown(rawMd, page.source);
    const firstSentence = rendered.plainText.slice(0, 160);
    const html = renderDocument({
      pageTitle: rendered.title,
      metaDescription: firstSentence,
      activeRoute: page.route,
      contentHtml: rendered.html,
      headings: rendered.headings,
      pageIndex: index,
    });

    const outPath = path.join(DIST, page.outFile);
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, html, 'utf8');

    searchIndex.push({
      title: rendered.title,
      navTitle: page.navTitle,
      group: page.group,
      route: page.route,
      headings: rendered.headings,
      content: rendered.plainText,
    });
  });

  const notFoundHtml = renderDocument({
    pageTitle: 'Page not found',
    metaDescription: 'The requested page does not exist on doc.orbyn.dev.',
    activeRoute: '',
    contentHtml:
      '<span class="error-badge">404 Not Found</span><h1>Page not found</h1><p>The page you requested could not be found. Browse the documentation from <a href="/">Overview</a> or open search with <code>/</code>.</p>',
    headings: [],
    pageIndex: -1,
  });

  fs.writeFileSync(path.join(DIST, '404.html'), notFoundHtml, 'utf8');
  fs.writeFileSync(path.join(DIST, 'favicon.svg'), FAVICON_SVG, 'utf8');
  fs.writeFileSync(path.join(DIST, 'assets', 'site.css'), buildCss(), 'utf8');
  fs.writeFileSync(path.join(DIST, 'assets', 'site.js'), buildClientJs(), 'utf8');
  fs.writeFileSync(path.join(DIST, 'search-index.json'), JSON.stringify(searchIndex, null, 2), 'utf8');
  fs.writeFileSync(
    path.join(DIST, '_headers'),
    '/*\n  X-Content-Type-Options: nosniff\n  X-Frame-Options: DENY\n  Referrer-Policy: strict-origin-when-cross-origin\n\n/assets/*\n  Cache-Control: public, max-age=3600\n',
    'utf8',
  );

  return { pagesBuilt: PAGES.length, distDir: DIST };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const result = buildSite();
  console.log(`Built ${result.pagesBuilt} documentation pages into dist/`);
}
