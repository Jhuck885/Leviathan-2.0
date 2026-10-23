/**
 * Table words in print, laid out by real Chrome (jsdom has no layout).
 *
 * Data tables print with table-layout:fixed and the editor's column widths, so a long word in a
 * narrow column ("Concentration" in the 5.13 RO Cleaning Log Sheet's first column) was broken
 * between two letters by the cell's break-word CSS. fitPrintTableColumns widens such columns to
 * their longest word from columns with room to spare. Checked under the app's print CSS at the
 * printed width of the portrait and the landscape page:
 * - before the fit the label column breaks words mid-word (the bug the fit is for);
 * - after it no word in the table breaks inside itself, and the columns still add up to 100%;
 * - a table whose words all fit is left byte-identical;
 * - an unbreakable string wider than the whole table takes all the spare room, then gets hyphens:auto.
 * Skipped where no Chrome is installed, except in CI (CI set), where a missing Chrome fails.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { build } from 'esbuild';
import { describe, expect, it } from 'vitest';
import { buildPrintCss, LANDSCAPE_PRINT_CSS } from '@/lib/om-pdf-export';
import { renderSectionTableHtml } from '@/lib/om-preview-media';
import { fittingTable, partNumberTable, roCleaningLogTable } from './fixtures/col-fit-print-fixture';

const CHROME = [process.env.CHROME_BIN, '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find(
  (p): p is string => !!p && existsSync(p),
);
const BLUE = '#00468B';
/** Century Gothic where installed, else URW Gothic (a geometric sans as wide), else the fallback. */
const CENTURY_GOTHIC_STAND_IN = "@font-face { font-family: 'Century Gothic'; src: local('Century Gothic'), local('CenturyGothic'), local('URW Gothic Book'), local('URWGothic-Book'); }";

type Result = {
  broken: Record<string, string[]>;
  fitted: string[];
  widths: Record<string, number[]>;
  same: Record<string, boolean>;
  hyphens: Record<string, string>;
};

function shell(id: string, inner: string, landscape: boolean): string {
  return (
    `<table class="om-print-shell${landscape ? ' om-print-landscape' : ''}" style="width:100%;border:none;border-collapse:collapse;"><tbody><tr>` +
    `<td style="border:none;padding:0;"><div id="${id}">${inner}</div></td></tr></tbody></table>`
  );
}

async function run(): Promise<Result> {
  const dir = mkdtempSync(path.join(tmpdir(), 'om-col-fit-'));
  try {
    const lib = await build({
      stdin: {
        contents:
          "import { fitPrintTableColumns } from './om-print-col-fit';\nimport { printMediaOn, printPageBoxOf } from './om-print-pages';\n" +
          '(window as any).OMCF = { fitPrintTableColumns, printMediaOn, printPageBoxOf };',
        resolveDir: path.join(__dirname, '..', 'lib'),
        loader: 'ts',
      },
      bundle: true,
      write: false,
      format: 'iife',
      logLevel: 'silent',
    });
    const body =
      shell('portrait', renderSectionTableHtml(roCleaningLogTable(), BLUE) + renderSectionTableHtml(fittingTable(), BLUE), false) +
      shell('landscape', renderSectionTableHtml(roCleaningLogTable(), BLUE) + renderSectionTableHtml(partNumberTable(), BLUE), true);
    const script = `
      const root = document.getElementById('om-root');
      const ids = ['portrait', 'landscape'];
      const tables = () => ids.flatMap((id) => Array.from(document.querySelectorAll('#' + id + ' table.om-grid')).map((t, i) => [id + i, t]));
      // Words of a table broken inside themselves at the printed page width: a word laid out on two lines.
      const brokenWords = () => {
        const out = {};
        const restore = OMCF.printMediaOn(document);
        try {
          for (const [key, t] of tables()) {
            const w = OMCF.printPageBoxOf(t).width;
            const s = document.createElement('style');
            s.textContent = '#om-root { width: ' + w + 'px !important; max-width: none !important; }';
            document.head.appendChild(s);
            const words = [];
            const walker = document.createTreeWalker(t, NodeFilter.SHOW_TEXT);
            for (let n = walker.nextNode(); n; n = walker.nextNode()) {
              const re = /[^\\s\\-\\/_]+/g;
              let m;
              while ((m = re.exec(n.data))) {
                const r = document.createRange();
                r.setStart(n, m.index);
                r.setEnd(n, m.index + m[0].length);
                const tops = new Set(Array.from(r.getClientRects()).filter((x) => x.width > 0).map((x) => Math.round(x.top)));
                if (tops.size > 1) words.push(m[0]);
              }
            }
            s.remove();
            out[key] = words;
          }
        } finally {
          restore();
        }
        return out;
      };
      const html0 = Object.fromEntries(tables().map(([k, t]) => [k, t.outerHTML]));
      const before = brokenWords();
      const fitted = OMCF.fitPrintTableColumns(root).map((t) => tables().find(([, x]) => x === t)[0]);
      const after = brokenWords();
      const widths = Object.fromEntries(tables().map(([k, t]) => [k, Array.from(t.querySelectorAll('col')).map((c) => parseFloat(c.style.width))]));
      const same = Object.fromEntries(tables().map(([k, t]) => [k, t.outerHTML === html0[k]]));
      const hyphens = Object.fromEntries(tables().map(([k, t]) => [k, t.querySelector('tbody td').style.getPropertyValue('hyphens')]));
      const pre = document.createElement('pre');
      pre.id = 'out';
      pre.textContent = JSON.stringify({ broken: { ...Object.fromEntries(Object.entries(before).map(([k, v]) => ['before:' + k, v])), ...Object.fromEntries(Object.entries(after).map(([k, v]) => ['after:' + k, v])) }, fitted, widths, same, hyphens });
      document.body.appendChild(pre);`;
    const file = path.join(dir, 'fit.html');
    writeFileSync(
      file,
      `<!doctype html><html lang="en"><head><style>${CENTURY_GOTHIC_STAND_IN}</style><style>${buildPrintCss(BLUE, 'WET')}</style><style>${LANDSCAPE_PRINT_CSS}</style></head>` +
        `<body><div id="om-root">${body}</div><script>${lib.outputFiles[0].text}</script><script>${script}</script></body></html>`,
    );
    const dom = execFileSync(
      CHROME!,
      ['--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars', `--user-data-dir=${path.join(dir, 'profile')}`, '--window-size=1280,900', '--dump-dom', `file://${file}`],
      { maxBuffer: 64 * 1024 * 1024, timeout: 60000, stdio: ['ignore', 'pipe', 'ignore'] },
    ).toString();
    const m = /<pre id="out">([\s\S]*?)<\/pre>/.exec(dom);
    if (!m) throw new Error('Chrome printed no result');
    return JSON.parse(m[1].replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&'));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe.skipIf(!CHROME && !process.env.CI)('print table columns fit their longest word (Chrome)', () => {
  it('no word breaks between two letters; tables that fit are left as they are', { timeout: 120000 }, async () => {
    const r = await run();
    // The bug: the label column is narrower than its longest words. Portrait breaks with any
    // font; landscape breaks "Concentration" with Century Gothic or its URW Gothic stand-in.
    expect(r.broken['before:portrait0']).toContain('Concentration');
    const landscapeBroke = r.broken['before:landscape0'].length > 0;
    // Fitted: every word of the RO log prints whole, portrait and landscape.
    expect(r.broken['after:portrait0']).toEqual([]);
    expect(r.broken['after:landscape0']).toEqual([]);
    expect(r.fitted).toContain('portrait0');
    if (landscapeBroke) expect(r.fitted).toContain('landscape0');
    else expect(r.same.landscape0).toBe(true);
    for (const key of landscapeBroke ? ['portrait0', 'landscape0'] : ['portrait0']) {
      const w = r.widths[key];
      expect(w[0]).toBeGreaterThan(9.5);
      expect(w.reduce((a, b) => a + b, 0)).toBeCloseTo(100, 1);
      w.slice(1).forEach((x) => expect(x).toBeLessThan(8));
    }
    // A table whose words all fit is not touched.
    expect(r.broken['before:portrait1']).toEqual([]);
    expect(r.same.portrait1).toBe(true);
    expect(r.fitted).not.toContain('portrait1');
    // A part number wider than the table: all the spare room goes to it, then hyphenation and
    // break-word as the last resort.
    expect(r.widths.landscape1[0]).toBeGreaterThan(50);
    expect(r.hyphens.landscape1).toBe('auto');
  });
});
