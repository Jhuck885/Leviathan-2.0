/**
 * Table rows across page breaks, printed by real Chrome (jsdom has no layout or print).
 *
 * The fixture (fixtures/row-break-print-fixture.ts) is a print window with a 40-row troubleshooting
 * table under the app's print CSS, with fixed line heights. Each row carries markers S<i> (start of
 * its last cell) and E<i> (end of its last cell) in inline <h6> elements, so Chrome's PDF outline
 * gives the printed page of both ends of every row. For each pad the page is first laid out the way
 * the export does it (releaseOversizedRows, repeatMergedCellsAtPageBreaks, then measurePrintPages as
 * the TOC measure does) and then printed to PDF, which is read back with pdf-lib:
 * - no row prints on two pages, except a row taller than a page, which is the only one released;
 * - a merged cell (rowspan) group that fits a page prints whole on one page; the rows of one taller
 *   than a page are the ones released;
 * - the measured page of every row and heading, and the page count, are the printed ones;
 * - on every page the table prints on, the last row closes with a bottom border across the table,
 *   a split row too (the footer added with a released row);
 * - every page the table continues on starts with the repeated (blue) header row.
 * Skipped where no Chrome is installed, except in CI (CI set), where a missing Chrome fails.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { build } from 'esbuild';
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFRawStream, PDFRef, decodePDFRawStream } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { ROW_BREAK_PRINT_CSS, rowBreakPrintRoot } from './fixtures/row-break-print-fixture';

const CHROME = [process.env.CHROME_BIN, '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find(
  (p): p is string => !!p && existsSync(p),
);

type Laid = { key: string; html: string; rows: number[]; heads: number[]; pageCount: number; released: number[]; cuts: number };
/** noFoot: the closing footer is taken off again after the release (the layout as without it). */
type Job = [key: string, pad: number, tallRow: number, merge?: number, mergeLines?: number, noFoot?: boolean];

const chrome = (dir: string, args: string[]) =>
  execFileSync(CHROME!, ['--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars', '--no-pdf-header-footer', `--user-data-dir=${path.join(dir, 'profile')}`, ...args], {
    maxBuffer: 64 * 1024 * 1024,
    timeout: 60000,
    stdio: ['ignore', 'pipe', 'ignore'],
  }).toString();

/** Lay each [key, pad, tall row, merge, merged lines, no footer] out in Chrome as the export does; returns the measured pages. */
async function layOut(dir: string, jobs: Job[]): Promise<Laid[]> {
  const lib = await build({
    stdin: {
      contents:
        "import { measurePrintPages, releaseOversizedRows } from './om-print-pages';\nimport { repeatMergedCellsAtPageBreaks } from './om-print-merge';\n" +
        '(window as any).OMPM = { measurePrintPages, releaseOversizedRows, repeatMergedCellsAtPageBreaks };',
      resolveDir: path.join(__dirname, '..', 'lib'),
      loader: 'ts',
    },
    bundle: true,
    write: false,
    format: 'iife',
    logLevel: 'silent',
  });
  const run = `
    const out = [];
    const root = document.getElementById('om-root');
    for (const [key, html, noFoot] of ${JSON.stringify(jobs.map(([k, p, t, g, n, f]) => [k, rowBreakPrintRoot(p, t, g, n), !!f]))}) {
      root.innerHTML = html;
      const rows = Array.from(root.querySelector('table.om-grid').tBodies[0].rows);
      rows.forEach((r, i) => {
        r.setAttribute('data-x', i);
        // Both in the last cell, never a merged one: a cut merged cell repeats its text on the next page.
        const last = r.cells[r.cells.length - 1];
        last.insertAdjacentHTML('afterbegin', '<h6 class="om-mark">S' + i + '</h6>');
        last.insertAdjacentHTML('beforeend', '<h6 class="om-mark">E' + i + '</h6>');
      });
      const released = OMPM.releaseOversizedRows(root).map((r) => rows.indexOf(r)).sort((a, b) => a - b);
      if (noFoot) root.querySelectorAll('table.om-grid > tfoot').forEach((f) => f.remove());
      const cuts = OMPM.repeatMergedCellsAtPageBreaks(root);
      const heads = Array.from(root.querySelectorAll('h3[data-sec]'));
      const m = OMPM.measurePrintPages(root, 'tr[data-x], h3[data-sec]');
      out.push({ key, released, rows: rows.map((r) => m.pages.get(r) || 0), heads: heads.map((h) => m.pages.get(h) || 0), pageCount: m.pageCount, cuts, html: root.innerHTML });
    }
    const pre = document.createElement('pre');
    pre.id = 'out';
    pre.textContent = JSON.stringify(out);
    document.body.appendChild(pre);`;
  const file = path.join(dir, 'layout.html');
  writeFileSync(
    file,
    `<!doctype html><html><head><style>${ROW_BREAK_PRINT_CSS}</style></head><body><div id="om-root"></div>` +
      `<script>${lib.outputFiles[0].text}</script><script>${run}</script></body></html>`,
  );
  const dom = chrome(dir, ['--window-size=1280,720', '--dump-dom', `file://${file}`]);
  const m = /<pre id="out">([\s\S]*?)<\/pre>/.exec(dom);
  if (!m) throw new Error('Chrome printed no result');
  return JSON.parse(m[1].replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&'));
}

type Rect = { x: number; y: number; w: number; h: number; fill: string };
type Printed = { pageCount: number; marks: Record<string, number>; rects: Rect[][] };

/** Print the laid-out window to PDF and read the outline (marker -> page) and each page's filled rects. */
async function print(dir: string, key: string, html: string): Promise<Printed> {
  const file = path.join(dir, `${key}.html`);
  const pdfFile = path.join(dir, `${key}.pdf`);
  writeFileSync(file, `<!doctype html><html><head><style>${ROW_BREAK_PRINT_CSS}</style></head><body><div id="om-root">${html}</div></body></html>`);
  chrome(dir, ['--generate-pdf-document-outline', `--print-to-pdf=${pdfFile}`, `file://${file}`]);
  const pdf = await PDFDocument.load(readFileSync(pdfFile));
  const pages = pdf.getPages();
  const refs = pages.map((p) => p.ref.toString());
  const marks: Record<string, number> = {};
  const walk = (item: PDFDict | undefined) => {
    for (let it = item; it; it = it.lookupMaybe(PDFName.of('Next'), PDFDict)) {
      const title = (it.lookup(PDFName.of('Title')) as unknown as { decodeText(): string }).decodeText();
      const dest = it.lookupMaybe(PDFName.of('Dest'), PDFArray);
      if (dest) marks[title.trim()] = refs.indexOf((dest.get(0) as PDFRef).toString()) + 1;
      walk(it.lookupMaybe(PDFName.of('First'), PDFDict));
    }
  };
  walk(pdf.catalog.lookupMaybe(PDFName.of('Outlines'), PDFDict)?.lookupMaybe(PDFName.of('First'), PDFDict));
  // Chrome draws borders and cell backgrounds as filled rectangles ("x y w h re f") in CSS px.
  const rects = pages.map((p) => {
    const c = p.node.Contents();
    const streams = c instanceof PDFArray ? c.asArray().map((r) => pdf.context.lookup(r)) : [c];
    const text = streams.map((s) => Buffer.from(decodePDFRawStream(s as PDFRawStream).decode()).toString('latin1')).join('\n');
    const out: Rect[] = [];
    let fill = '';
    const lines = text.split('\n').map((l) => l.trim());
    lines.forEach((line, i) => {
      const rg = /(?:^| )([\d.]+) ([\d.]+) ([\d.]+) rg$/.exec(line);
      if (rg) fill = rg.slice(1, 4).map((v) => Math.round(Number(v) * 255)).join(',');
      const r = /^([-\d.]+) ([-\d.]+) ([-\d.]+) ([-\d.]+) re$/.exec(line);
      if (r && lines[i + 1] === 'f') out.push({ x: +r[1], y: +r[2], w: +r[3], h: +r[4], fill });
    });
    return out;
  });
  return { pageCount: pages.length, marks, rects };
}

const BLUE_FILL = '23,176,230';
const BORDER_FILL = '17,17,17';

/** Pages the table prints on where its last row does not close with a bottom border across the table. */
function openFeet(printed: Printed, rowsOnPage: number[]): number[] {
  return rowsOnPage.filter((p) => {
    const rs = printed.rects[p - 1].filter((r) => r.fill === BORDER_FILL);
    const v = rs.filter((r) => r.w <= 1.5 && r.h > 3);
    const h = rs.filter((r) => r.h <= 1.5 && r.w > 3);
    if (!v.length) return true;
    const left = Math.min(...v.map((r) => r.x));
    const right = Math.max(...v.map((r) => r.x + r.w));
    const foot = Math.max(...v.map((r) => r.y + r.h));
    let x = left;
    h.filter((r) => Math.abs(r.y + r.h - foot) <= 1.5)
      .sort((a, b) => a.x - b.x)
      .forEach((r) => {
        if (r.x <= x + 1 && r.x + r.w > x) x = r.x + r.w;
      });
    return x < right - 1;
  });
}

const PADS = [0, 40, 95, 150, 205, 260, 330, 410];

describe.skipIf(!CHROME && !process.env.CI)('table rows across page breaks, printed in Chrome', () => {
  it('rows print whole, closed by a bottom border, under the repeated header, on the measured pages', async () => {
    if (!CHROME) throw new Error('No Chrome found (set CHROME_BIN): the row break Chrome test must run in CI');
    const dir = mkdtempSync(path.join(tmpdir(), 'om-rowbreak-'));
    try {
      const laid = await layOut(dir, PADS.map((p) => [`p${p}`, p, -1]));
      let crossings = 0;
      for (const l of laid) {
        const printed = await print(dir, l.key, l.html);
        const start = l.rows.map((_, i) => printed.marks[`S${i}`]);
        const end = l.rows.map((_, i) => printed.marks[`E${i}`]);
        expect({ key: l.key, released: l.released, split: start.map((s, i) => (s !== end[i] ? i : -1)).filter((i) => i >= 0) }).toEqual({ key: l.key, released: [], split: [] });
        expect({ key: l.key, rows: l.rows, heads: l.heads, pages: l.pageCount }).toEqual({
          key: l.key,
          rows: start,
          heads: ['6', '6.1', '6.2', '6.3'].map((n) => printed.marks[`${n} ${n === '6' ? 'Troubleshooting Guide' : 'After the table'}`]),
          pages: printed.pageCount,
        });
        const onPages = [...new Set(start)];
        crossings += onPages.length - 1;
        expect({ key: l.key, open: openFeet(printed, onPages) }).toEqual({ key: l.key, open: [] });
        const headless = onPages.filter((p) => !printed.rects[p - 1].some((r) => r.fill === BLUE_FILL && r.h > 10));
        expect({ key: l.key, headless }).toEqual({ key: l.key, headless: [] });
      }
      expect(crossings).toBeGreaterThan(PADS.length);
    } finally {
      if (process.env.ROWBREAK_KEEP) console.log('kept', dir); else rmSync(dir, { recursive: true, force: true });
    }
  }, 180000);

  it('a row taller than a page still splits, is the one row released, closed at each break, and the pages stay measured right', async () => {
    if (!CHROME) throw new Error('No Chrome found (set CHROME_BIN): the row break Chrome test must run in CI');
    const dir = mkdtempSync(path.join(tmpdir(), 'om-rowbreak-'));
    try {
      const laid = await layOut(dir, [0, 300].map((p) => [`tall${p}`, p, 12]));
      for (const l of laid) {
        const printed = await print(dir, l.key, l.html);
        const start = l.rows.map((_, i) => printed.marks[`S${i}`]);
        const end = l.rows.map((_, i) => printed.marks[`E${i}`]);
        expect({ key: l.key, released: l.released, split: start.map((s, i) => (s !== end[i] ? i : -1)).filter((i) => i >= 0) }).toEqual({ key: l.key, released: [12], split: [12] });
        expect(end[12] - start[12]).toBeGreaterThanOrEqual(1);
        expect({ key: l.key, rows: l.rows, pages: l.pageCount }).toEqual({ key: l.key, rows: start, pages: printed.pageCount });
        // Every page the table prints on closes with a border, the pages the tall row splits on too.
        const onPages = [...new Set([...start, ...end])];
        expect({ key: l.key, open: openFeet(printed, onPages) }).toEqual({ key: l.key, open: [] });
      }
    } finally {
      if (process.env.ROWBREAK_KEEP) console.log('kept', dir); else rmSync(dir, { recursive: true, force: true });
    }
  }, 180000);

  it('a merged group moves to the next page whole; one taller than a page is released, closed at each break, and measured right', async () => {
    if (!CHROME) throw new Error('No Chrome found (set CHROME_BIN): the row break Chrome test must run in CI');
    const dir = mkdtempSync(path.join(tmpdir(), 'om-rowbreak-'));
    try {
      const small: Job[] = [0, 95, 205, 330].map((p) => [`m4p${p}`, p, -1, 4]);
      // Groups of 15, 24 and 35 rows, each taller than the room left on its page; 17 layouts. At pads
      // 21 and 168 a released row's text runs into the repeated footer at a page foot by under 2px:
      // print splits it there, carrying its last line over (the copy alone would move it whole).
      const big: Job[] = [
        ...[0, 21, 60, 120, 168, 180, 240, 300, 360].map((p): Job => [`m15p${p}`, p, -1, 15]),
        ...[21, 168].map((p): Job => [`m24p${p}`, p, -1, 24]),
        ...[0, 21, 100, 168, 200, 300].map((p): Job => [`m35p${p}`, p, -1, 35]),
      ];
      const laid = await layOut(dir, [...small, ...big]);
      for (const l of laid) {
        const merge = Number(/^m(\d+)/.exec(l.key)![1]);
        const printed = await print(dir, l.key, l.html);
        const start = l.rows.map((_, i) => printed.marks[`S${i}`]);
        const end = l.rows.map((_, i) => printed.marks[`E${i}`]);
        expect({ key: l.key, rows: l.rows, heads: l.heads, pages: l.pageCount }).toEqual({
          key: l.key,
          rows: start,
          heads: ['6', '6.1', '6.2', '6.3'].map((n) => printed.marks[`${n} ${n === '6' ? 'Troubleshooting Guide' : 'After the table'}`]),
          pages: printed.pageCount,
        });
        const onPages = [...new Set([...start, ...end])];
        expect({ key: l.key, open: openFeet(printed, onPages) }).toEqual({ key: l.key, open: [] });
        const headless = onPages.filter((p) => !printed.rects[p - 1].some((r) => r.fill === BLUE_FILL && r.h > 10));
        expect({ key: l.key, headless }).toEqual({ key: l.key, headless: [] });
        const group = Array.from({ length: merge }, (_, i) => 2 + i);
        if (merge === 4) {
          expect({ key: l.key, released: l.released, groupPages: end[2 + merge - 1] - start[2] }).toEqual({ key: l.key, released: [], groupPages: 0 });
        } else {
          expect({ key: l.key, released: l.released }).toEqual({ key: l.key, released: group });
          expect(end[2 + merge - 1]).toBeGreaterThan(start[2]);
        }
        // Only rows of a released group may print on two pages.
        const split = start.map((s, i) => (s !== end[i] ? i : -1)).filter((i) => i >= 0);
        expect({ key: l.key, outside: split.filter((i) => !l.released.includes(i)) }).toEqual({ key: l.key, outside: [] });
      }
    } finally {
      if (process.env.ROWBREAK_KEEP) console.log('kept', dir); else rmSync(dir, { recursive: true, force: true });
    }
  }, 240000);
  it('a merged cell whose own text is taller than a page is cut as without the closing footer, closed at each break, and measured right', async () => {
    if (!CHROME) throw new Error('No Chrome found (set CHROME_BIN): the row break Chrome test must run in CI');
    const dir = mkdtempSync(path.join(tmpdir(), 'om-rowbreak-'));
    try {
      // A 15-row group whose merged cell holds 70 lines, more than a page. Its rows are stretched to
      // their share of that text, past their own cells' content: at a page foot Chrome breaks such a
      // row in that empty part (it does not move it whole), as it does without the footer. Each
      // layout is also laid out with the footer taken off again, where the cuts are the ones main
      // makes; the footer must not change the cuts or the page count.
      const pads = [0, 105, 210];
      const laid = await layOut(dir, pads.flatMap((p): Job[] => [[`t15p${p}`, p, -1, 15, 70], [`t15p${p}-nofoot`, p, -1, 15, 70, true]]));
      const byKey = new Map(laid.map((l) => [l.key, l]));
      for (const p of pads) {
        const l = byKey.get(`t15p${p}`)!;
        const ref = byKey.get(`t15p${p}-nofoot`)!;
        const printed = await print(dir, l.key, l.html);
        const refPrinted = await print(dir, ref.key, ref.html);
        const start = l.rows.map((_, i) => printed.marks[`S${i}`]);
        const end = l.rows.map((_, i) => printed.marks[`E${i}`]);
        expect({ key: l.key, rows: l.rows, heads: l.heads, pages: l.pageCount }).toEqual({
          key: l.key,
          rows: start,
          heads: ['6', '6.1', '6.2', '6.3'].map((n) => printed.marks[`${n} ${n === '6' ? 'Troubleshooting Guide' : 'After the table'}`]),
          pages: printed.pageCount,
        });
        expect({ key: l.key, released: l.released }).toEqual({ key: l.key, released: Array.from({ length: 15 }, (_, i) => 2 + i) });
        expect({ key: l.key, cuts: l.cuts, pages: printed.pageCount }).toEqual({ key: l.key, cuts: ref.cuts, pages: refPrinted.pageCount });
        expect(l.cuts).toBeGreaterThan(0);
        const onPages = [...new Set([...start, ...end])];
        expect({ key: l.key, open: openFeet(printed, onPages) }).toEqual({ key: l.key, open: [] });
        const headless = onPages.filter((q) => !printed.rects[q - 1].some((r) => r.fill === BLUE_FILL && r.h > 10));
        expect({ key: l.key, headless }).toEqual({ key: l.key, headless: [] });
      }
    } finally {
      if (process.env.ROWBREAK_KEEP) console.log('kept', dir); else rmSync(dir, { recursive: true, force: true });
    }
  }, 240000);
});
