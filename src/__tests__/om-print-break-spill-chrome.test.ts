// @vitest-environment jsdom
/**
 * A table that ends right at a page foot, just before a major section: its bottom margin must not
 * print a page of its own. Real Chrome print (puppeteer-core) over the print DOM that
 * prepareOmPrintDocument builds; the pads move the table's end across the page foot in 4px steps
 * (at 640-652 px the margin alone used to make page 2 blank).
 * Skipped where no Chrome is installed.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import puppeteer, { type Browser } from 'puppeteer-core';
import { buildPrintCss, prepareOmPrintDocument } from '@/lib/om-pdf-export';

const CHROME = [process.env.CHROME_BIN, '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium'].find(
  (p): p is string => !!p && existsSync(p),
);

function printHtml(pad: number): string {
  document.body.innerHTML = '';
  const root = document.createElement('div');
  root.id = 'om-root';
  const rows = Array.from({ length: 6 }, (_, i) => `<tr><td>Row ${i + 1}</td><td>Value ${i + 1}</td></tr>`).join('');
  root.innerHTML =
    `<div class="om-page-header">MCI-TRT-9999997-SPILL-OMM-REV0</div>` +
    `<div class="om-major-section"><h2 class="om-major-heading" data-sec="1">1 First</h2>` +
    `<div style="height:${pad}px">FIRSTA</div>` +
    `<div class="om-table-block" style="margin:12px 0 18px;"><table class="om-table om-grid" style="width:100%;margin:6px auto 12px;">` +
    `<thead><tr><th>Name</th><th>Value</th></tr></thead><tbody>${rows}</tbody></table></div></div>` +
    `<div class="om-major-section"><h2 class="om-major-heading" data-sec="2">2 Second SECONDB</h2><p>Text</p></div>`;
  document.body.appendChild(root);
  prepareOmPrintDocument(document, 'TRT');
  const css = buildPrintCss('#1565A3', 'TRT', 13);
  const keep = document.getElementById('om-keep-head-style')?.textContent || '';
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>${css}</style><style>${keep}</style></head><body>${root.outerHTML}</body></html>`;
}

let browser: Browser;
let lib = '';
beforeAll(async () => {
  if (!CHROME) return;
  // esbuild's CLI: its JS API does not run under jsdom.
  const esbuild = path.join(__dirname, '..', '..', 'node_modules', '.bin', 'esbuild');
  lib = execFileSync(esbuild, [path.join(__dirname, '..', 'lib', 'om-print-break-spill.ts'), '--bundle', '--format=iife', '--global-name=OMSPILL_LIB', '--log-level=warning'], {
    encoding: 'utf8',
  });
  lib += '\nwindow.OMSPILL = OMSPILL_LIB.collapseSpillBeforeBreaks;';
  browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox', '--disable-gpu'] });
}, 60000);
afterAll(async () => browser?.close());

/** Pages, the page "Row 6" and section 2 print on, and how many rows the pass changed. */
async function print(pad: number, fix: boolean) {
  const page = await browser.newPage();
  try {
    await page.setContent(printHtml(pad), { waitUntil: 'load' });
    let changed = 0;
    if (fix) {
      await page.addScriptTag({ content: lib });
      changed = await page.evaluate(() => (window as unknown as { OMSPILL: (r: HTMLElement) => unknown[] }).OMSPILL(document.getElementById('om-root')!).length);
    }
    const dir = mkdtempSync(path.join(tmpdir(), 'om-spill-'));
    const file = path.join(dir, 'b.pdf');
    let pages = 0;
    const at: Record<string, number> = {};
    try {
      writeFileSync(file, await page.pdf({ format: 'Letter', printBackground: true, preferCSSPageSize: true }));
      pages = Number((execFileSync('pdfinfo', [file], { encoding: 'utf8' }).match(/^Pages:\s+(\d+)/m) || [])[1] || 0);
      for (let i = 1; i <= pages; i++) {
        const text = execFileSync('pdftotext', ['-f', String(i), '-l', String(i), file, '-'], { encoding: 'utf8' });
        for (const m of ['Row 6', 'SECONDB']) if (!at[m] && text.includes(m)) at[m] = i;
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
    return { pages, last: at['Row 6'], second: at.SECONDB, changed };
  } finally {
    await page.close();
  }
}

describe.skipIf(!CHROME)('blank page before a major section in Chrome print', () => {
  it('a table ending at the page foot: no page of margin alone before the next section; elsewhere nothing changes', async () => {
    let blankBefore = 0;
    for (let pad = 600; pad <= 700; pad += 4) {
      const off = await print(pad, false);
      const on = await print(pad, true);
      if (off.second - off.last >= 2) blankBefore++;
      // With the pass, the next section always prints on the page after the table's last row.
      expect(on.second - on.last, `pad ${pad}`).toBe(1);
      // Only the gap cases change; every other layout is left as it was.
      expect(on.changed, `pad ${pad}`).toBe(off.second - off.last >= 2 ? 1 : 0);
      expect(on.pages, `pad ${pad}`).toBe(off.pages - (off.second - off.last - 1));
    }
    // The fixture really hits the gap (the case the pass is for).
    expect(blankBefore).toBeGreaterThan(0);
  }, 600000);
});
