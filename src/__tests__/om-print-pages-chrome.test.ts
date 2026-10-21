/**
 * measurePrintPages and the merged-cell cuts in real Chrome (jsdom has no layout).
 *
 * The fixture (fixtures/merged-print-fixture.ts) is a print window with a merged-cell table whose
 * lines have fixed heights, so its page breaks do not depend on installed fonts. For each pad the
 * expected pages below are where Chrome prints the rows (checked against Chrome 155 print-to-PDF
 * with pdftotext: uncut, and after the cuts). The pads are the ones where leaving out one of the
 * rowspan rules in repeatTableHeads puts rows on the wrong page:
 * - a row under a merged cell that starts a page gets its cells pushed down, not a header row,
 *   by the header's height (added up by fragment when the header is itself split);
 * - that row is kept whole there;
 * - the empty box a merged row leaves on the next page does not count as that page's start.
 * (The split-row gap kept in one piece inside a merged group lands where a grown gap would, so no
 * layout here tells the two apart.) Skipped where no Chrome is installed.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { build } from 'esbuild';
import { describe, expect, it } from 'vitest';
import { MERGED_PRINT_CSS, mergedPrintRoot } from './fixtures/merged-print-fixture';

const CHROME = [process.env.CHROME_BIN, '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find(
  (p): p is string => !!p && existsSync(p),
);

/** Page of each table row, uncut and after the cuts, and the rows each merged cell is cut above. */
type Result = { pad: number; uncut: string; cut: string; cuts: string };

/** pad -> [uncut pages, pages after the cuts, cut rows (row:group)], as Chrome prints them. */
const EXPECTED: Record<number, [string, string, string]> = {
  0: ['2,2,2,2,2,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,4,4,4,4,4', '2,2,2,2,2,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,4,4,4,4,4', '5:0 24:3 24:6'],
  49: ['2,2,2,2,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,4,4,4,4,4,4', '2,2,2,2,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,4,4,4,4,4,4', '4:0 23:3 23:6'],
  126: ['2,2,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,4,4,4,4,4,4,4,4,4', '2,2,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,4,4,4,4,4,4,4,4,4', '2:0 20:3 20:5'],
  189: ['2,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,4,4,4,4,4,4,4,4,4,4', '2,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,4,4,4,4,4,4,4,4,4,4', '1:0 19:3'],
  203: ['2,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,4,4,4,4,4,4,4,4,4,4', '2,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,4,4,4,4,4,4,4,4,4,4', '1:0 19:3'],
  263: ['3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,4,4,4,4,4,4,4,4,4,4,4', '3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,4,4,4,4,4,4,4,4,4,4,4', '18:3 18:4'],
  300: ['3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,4,4,4,4,4,4,4,4,4,4,4,4', '3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,4,4,4,4,4,4,4,4,4,4,4,4', ''],
  343: ['3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,4,4,4,4,4,4,4,4,4,4,4,4,4', '3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,4,4,4,4,4,4,4,4,4,4,4,4,4', '16:2'],
  392: ['3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,4,4,4,4,4,4,4,4,4,4,4,4,4,4', '3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,4,4,4,4,4,4,4,4,4,4,4,4,4,4', '15:2'],
  469: ['3,3,3,3,3,3,3,3,3,3,3,3,3,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4', '3,3,3,3,3,3,3,3,3,3,3,3,3,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4', '13:2'],
  700: ['3,3,3,3,3,3,3,3,3,3,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4', '3,3,3,3,3,3,3,3,3,3,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4', ''],
  833: ['3,3,3,3,3,3,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4,5,5,5', '3,3,3,3,3,3,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4,5,5,5', '6:0 26:7'],
};

async function runInChrome(pads: number[]): Promise<Result[]> {
  const lib = await build({
    stdin: {
      contents:
        "import { measurePrintPages } from './om-print-pages';\nimport { repeatMergedCellsAtPageBreaks } from './om-print-merge';\n" +
        '(window as any).OMPM = { measurePrintPages, repeatMergedCellsAtPageBreaks };',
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
    for (const [pad, html] of ${JSON.stringify(pads.map((p) => [p, mergedPrintRoot(p)]))}) {
      root.innerHTML = html;
      const rows = Array.from(root.querySelector('table.om-table').tBodies[0].rows);
      const pages = () => {
        rows.forEach((r, i) => r.setAttribute('data-x', i));
        const m = OMPM.measurePrintPages(root, 'tr[data-x]').pages;
        rows.forEach((r) => r.removeAttribute('data-x'));
        return rows.map((r) => m.get(r) || 0).join(',');
      };
      const uncut = pages();
      OMPM.repeatMergedCellsAtPageBreaks(root);
      const cuts = rows.flatMap((r, i) => Array.from(r.querySelectorAll('td[data-om-merge-cont]')).map((td) => i + ':' + /L(\\d+)Z/.exec(td.textContent)[1])).join(' ');
      out.push({ pad, uncut, cut: pages(), cuts });
    }
    const pre = document.createElement('pre');
    pre.id = 'out';
    pre.textContent = JSON.stringify(out);
    document.body.appendChild(pre);`;
  const dir = mkdtempSync(path.join(tmpdir(), 'om-pp-chrome-'));
  try {
    const file = path.join(dir, 'print.html');
    writeFileSync(
      file,
      `<!doctype html><html><head><style>${MERGED_PRINT_CSS}</style></head><body><div id="om-root"></div>` +
        `<script>${lib.outputFiles[0].text}</script><script>${run}</script></body></html>`,
    );
    const dom = execFileSync(
      CHROME!,
      ['--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars', '--window-size=1280,720', `--user-data-dir=${path.join(dir, 'profile')}`, '--dump-dom', `file://${file}`],
      { maxBuffer: 64 * 1024 * 1024, timeout: 60000, stdio: ['ignore', 'pipe', 'ignore'] },
    ).toString();
    const m = /<pre id="out">([\s\S]*?)<\/pre>/.exec(dom);
    if (!m) throw new Error('Chrome printed no result');
    return JSON.parse(m[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>'));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe.skipIf(!CHROME)('print pages in Chrome: rows under merged cells', () => {
  it('measures every row on the page Chrome prints it on, uncut and after the merged cells are cut', async () => {
    const pads = Object.keys(EXPECTED).map(Number);
    const got = await runInChrome(pads);
    expect(Object.fromEntries(got.map((r) => [r.pad, [r.uncut, r.cut, r.cuts]]))).toEqual(EXPECTED);
  }, 120000);
});
