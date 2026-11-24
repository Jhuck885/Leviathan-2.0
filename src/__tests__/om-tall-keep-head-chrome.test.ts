// @vitest-environment jsdom
/**
 * Should (a): Chrome proof — heading + taller-than-page table / figure on a synthetic 9999997
 * print DOM. Heading must not strand; first and last markers must both appear (nothing clipped).
 * Evidence only: run via `npx vitest run scripts/om-tall-keep-head-chrome.test.ts` (not in suite include).
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildPrintCss, prepareOmPrintDocument } from '@/lib/om-pdf-export';

const CHROME = [process.env.CHROME_BIN, '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium'].find(
  (p): p is string => !!p && existsSync(p),
)!;
const OUT = path.join(tmpdir(), 'lev2-evidence', 'tall-keep');

function el(tag: string, attrs: Record<string, string> = {}, text = ''): HTMLElement {
  const node = document.createElement(tag);
  Object.entries(attrs).forEach(([k, v]) => node.setAttribute(k, v));
  if (text) node.textContent = text;
  return node;
}

function chromePrint(htmlPath: string, pdfPath: string) {
  execFileSync(
    CHROME,
    [
      '--headless=new',
      '--disable-gpu',
      '--no-sandbox',
      '--no-pdf-header-footer',
      '--print-to-pdf-no-header',
      `--print-to-pdf=${pdfPath}`,
      'file://' + htmlPath,
    ],
    { stdio: 'pipe', timeout: 180000 },
  );
}

function pdfPages(pdfPath: string) {
  const info = execFileSync('pdfinfo', [pdfPath], { encoding: 'utf8' });
  const pages = Number((info.match(/^Pages:\s+(\d+)/m) || [])[1] || 0);
  const last = [];
  for (let i = 1; i <= pages; i++) {
    const text = execFileSync('pdftotext', ['-layout', '-f', String(i), '-l', String(i), pdfPath, '-'], {
      encoding: 'utf8',
    })
      .replace(/\f/g, '')
      .split('\n')
      .map((l) => l.replace(/\s+$/g, ''))
      .filter((l) => l.trim().length > 0);
    last.push({ page: i, last: text[text.length - 1] || '', lines: text });
  }
  return { pages, last };
}

function buildBook(kind: 'table' | 'figure') {
  const root = el('div', { id: 'om-root' });
  const header = el('div', { class: 'om-page-header' });
  header.appendChild(el('div', { class: 'om-hdr-left' }, 'MCI-TRT-9999997-TALLKEEP-OMM-REV0'));
  header.appendChild(el('div', { class: 'om-hdr-right' }, 'LEFT / RIGHT'));
  root.appendChild(header);

  const headSec = kind === 'table' ? '5.13' : '12.0';
  const head = el(kind === 'table' ? 'h3' : 'h2', {
    class: kind === 'table' ? 'om-sub-heading' : 'om-major-heading',
    'data-sec': headSec,
  }, `Section ${headSec} Tall ${kind} proof`);

  const markers = {
    head: `Section ${headSec} Tall ${kind} proof`,
    first: `TALL-${kind.toUpperCase()}-FIRST-ROW`,
    last: `TALL-${kind.toUpperCase()}-LAST-ROW`,
  };

  if (kind === 'table') {
    const block = el('div', { class: 'om-table-block' });
    const table = el('table', { class: 'om-grid' });
    const tb = document.createElement('tbody');
    for (let i = 0; i < 80; i++) {
      const tr = document.createElement('tr');
      const td = document.createElement('td');
      td.style.cssText = 'padding:10px;border:1px solid #333;font-size:13px;line-height:1.4;';
      if (i === 0) td.textContent = markers.first + ' — start of oversize table';
      else if (i === 79) td.textContent = markers.last + ' — end of oversize table';
      else td.textContent = `Row ${i + 1}: pumps valves HMI alarms maintenance notes for tall keep-head proof.`;
      tr.appendChild(td);
      tb.appendChild(tr);
    }
    table.appendChild(tb);
    block.appendChild(table);
    root.appendChild(head);
    root.appendChild(block);
  } else {
    const fig = el('div', { class: 'om-figure' });
    for (let i = 0; i < 40; i++) {
      const row = el('div', {}, '');
      row.style.cssText = 'height:36px;border:1px solid #555;margin:2px 0;font-size:12px;padding:4px;';
      if (i === 0) row.textContent = markers.first + ' — start of oversize figure';
      else if (i === 39) row.textContent = markers.last + ' — end of oversize figure';
      else row.textContent = `Figure band ${i + 1}`;
      fig.appendChild(row);
    }
    root.appendChild(head);
    root.appendChild(fig);
  }

  document.body.innerHTML = '';
  document.body.appendChild(root);
  prepareOmPrintDocument(document, 'TRT');

  const wrap = document.querySelector('.om-keep-head') as HTMLElement | null;
  expect(wrap).toBeTruthy();
  expect(wrap!.querySelector(`[data-sec="${headSec}"]`)).toBeTruthy();
  const row = wrap!.closest('tr');
  expect(row?.classList.contains('om-shell-flow')).toBe(true);

  const css = buildPrintCss('#1565A3', 'TRT', 13);
  const keep = document.getElementById('om-keep-head-style')?.textContent || '';
  const html =
    `<!DOCTYPE html><html><head><meta charset="utf-8"><style>${css}</style><style>${keep}</style></head>` +
    `<body>${document.getElementById('om-root')!.outerHTML}</body></html>`;
  return { html, markers };
}

describe.skipIf(!CHROME)('tall keep-head Chrome proof (9999997 synthetic)', () => {
  it('heading+table taller than a page: heading not stranded; first and last rows present', () => {
    mkdirSync(OUT, { recursive: true });
    const { html, markers } = buildBook('table');
    const htmlPath = path.join(OUT, 'head-table.html');
    const pdfPath = path.join(OUT, 'head-table-chrome.pdf');
    writeFileSync(htmlPath, html);
    chromePrint(htmlPath, pdfPath);
    const { pages, last } = pdfPages(pdfPath);
    const all = last.flatMap((p) => p.lines).join('\n');
    const stranded = last.filter((p) => p.last.trim() === markers.head);
    const meta = {
      kind: 'table',
      pages,
      sha12: createHash('sha256').update(readFileSync(pdfPath)).digest('hex').slice(0, 12),
      strandedHeadingPages: stranded.map((p) => p.page),
      hasHead: all.includes(markers.head),
      hasFirst: all.includes(markers.first),
      hasLast: all.includes(markers.last),
      lastLines: last.map((p) => ({ page: p.page, last: p.last })),
    };
    writeFileSync(path.join(OUT, 'head-table-meta.json'), JSON.stringify(meta, null, 2));
    expect(pages).toBeGreaterThan(1);
    expect(meta.hasHead).toBe(true);
    expect(meta.hasFirst).toBe(true);
    expect(meta.hasLast).toBe(true);
    expect(meta.strandedHeadingPages).toEqual([]);
  });

  it('heading+figure taller than a page: heading not stranded; first and last bands present', () => {
    mkdirSync(OUT, { recursive: true });
    const { html, markers } = buildBook('figure');
    const htmlPath = path.join(OUT, 'head-figure.html');
    const pdfPath = path.join(OUT, 'head-figure-chrome.pdf');
    writeFileSync(htmlPath, html);
    chromePrint(htmlPath, pdfPath);
    const { pages, last } = pdfPages(pdfPath);
    const all = last.flatMap((p) => p.lines).join('\n');
    const stranded = last.filter((p) => p.last.trim() === markers.head);
    const meta = {
      kind: 'figure',
      pages,
      sha12: createHash('sha256').update(readFileSync(pdfPath)).digest('hex').slice(0, 12),
      strandedHeadingPages: stranded.map((p) => p.page),
      hasHead: all.includes(markers.head),
      hasFirst: all.includes(markers.first),
      hasLast: all.includes(markers.last),
      lastLines: last.map((p) => ({ page: p.page, last: p.last })),
    };
    writeFileSync(path.join(OUT, 'head-figure-meta.json'), JSON.stringify(meta, null, 2));
    expect(pages).toBeGreaterThan(1);
    expect(meta.hasHead).toBe(true);
    expect(meta.hasFirst).toBe(true);
    expect(meta.hasLast).toBe(true);
    expect(meta.strandedHeadingPages).toEqual([]);
  });
});
