/**
 * Tall table row with an in-cell bare alert across a page break.
 *
 * 1) jsdom: bare alerts must not match KEEP_TOGETHER_SELECTOR (same selector
 *    om-pdf-export / releaseOversizedRows use). Section alerts stay keep-together.
 * 2) Real Chrome (--headless=old print-to-pdf, same flags as #156/#157 Designer
 *    shots; no --user-data-dir — that combo hangs on this box): a Filter Fans
 *    cell holding a WARNING prints across >1 page and the PDF text still
 *    contains the alert label + message. Skipped where Chrome is missing
 *    (except CI).
 *
 * Note: under vitest jsdom, Node Buffer is not `instanceof Uint8Array`, so
 * pdf-lib must be given `new Uint8Array(readFileSync(...))`.
 */
/** @vitest-environment jsdom */
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import type { SectionTable } from '@/lib/om-media';
import { renderSectionTableHtml } from '@/lib/om-preview-media';
import { buildPrintCss } from '@/lib/om-pdf-export';

/** Must stay in sync with KEEP_TOGETHER_SELECTOR in om-pdf-export.ts */
const KEEP_TOGETHER_SELECTOR =
  '.om-safety-alert:not(.om-safety-alert--bare), .om-safety-legend, .hmi-plate, .hmi-note-with-image';

const CHROME = [process.env.CHROME_BIN, '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find(
  (p): p is string => !!p && existsSync(p),
);

const BLUE = '#17B0E6';
const ALERT_MSG =
  'Risk of injury from rotating fan blades. Remove all power to the fans before opening the fan grill.';

function tallAlertTable(): SectionTable {
  const alert = `{alert:WARNING}${ALERT_MSG}{/alert}`;
  // Enough lines that Letter print of one cell spans more than one page.
  const lines = Array.from({ length: 120 }, (_, i) => `${i + 1}. Maintenance step line for Filter Fans.`);
  return {
    id: 'tbl_cell_alert_break',
    title: 'Table 5-1 - Filter Fans',
    headers: ['Procedure'],
    rows: [[`Filter Fans\n${alert}\n${lines.join('\n')}`]],
    rowKinds: ['data'],
    colWidths: [100],
  } as SectionTable;
}

describe('in-cell alert tall row (keep-together)', () => {
  it('bare alert is present, page-break-inside auto, and is not a keep-together target', () => {
    const tableHtml = renderSectionTableHtml(tallAlertTable(), BLUE);
    expect(tableHtml).toContain('om-safety-alert--bare');
    expect(tableHtml).toMatch(/page-break-inside:\s*auto\s*!important/);
    expect(tableHtml).toMatch(/break-inside:\s*auto\s*!important/);

    document.body.innerHTML = tableHtml;
    const bare = document.querySelector('.om-safety-alert--bare');
    expect(bare).toBeTruthy();
    expect(bare!.matches(KEEP_TOGETHER_SELECTOR)).toBe(false);

    const boxed = document.createElement('div');
    boxed.className = 'om-safety-alert';
    expect(boxed.matches(KEEP_TOGETHER_SELECTOR)).toBe(true);

    expect(document.querySelectorAll('table.om-grid tbody tr').length).toBeGreaterThanOrEqual(1);
  });
});

describe('in-cell alert tall row (Chrome print)', () => {
  it('prints a tall Filter Fans cell with WARNING across more than one page', async () => {
    if (!CHROME) {
      if (process.env.CI) throw new Error('No Chrome found (set CHROME_BIN)');
      return;
    }

    const tableHtml = renderSectionTableHtml(tallAlertTable(), BLUE);
    expect(tableHtml).toContain('om-safety-alert--bare');
    expect(tableHtml).toContain('WARNING');
    expect(tableHtml).toContain(ALERT_MSG.slice(0, 40));

    const css = buildPrintCss(BLUE, 'TRT');
    const fullHtml =
      `<!doctype html><html><head><meta charset="utf-8"><style>${css}</style></head>` +
      `<body><div id="om-root"><h3 data-sec="5.1">5.1 Filter Fans</h3>${tableHtml}</div></body></html>`;

    const dir = mkdtempSync(path.join(tmpdir(), 'om-cell-alert-break-'));
    try {
      const htmlPath = path.join(dir, 'tall.html');
      const pdfPath = path.join(dir, 'tall.pdf');
      writeFileSync(htmlPath, fullHtml);

      // Same launch as #156/#157 Designer print shots: headless=old, no user-data-dir
      // (headless=new + user-data-dir hangs on this box; CDP pipe is used for screenshots).
      const r = spawnSync(
        CHROME,
        [
          '--headless=old',
          '--no-sandbox',
          '--disable-gpu',
          `--print-to-pdf=${pdfPath}`,
          '--print-to-pdf-no-header',
          `file://${htmlPath}`,
        ],
        { timeout: 60000, encoding: 'utf8' },
      );
      if (r.error) throw r.error;
      if (r.status !== 0) {
        throw new Error(`Chrome print-to-pdf failed status=${r.status} stderr=${r.stderr?.slice(0, 500)}`);
      }
      expect(existsSync(pdfPath)).toBe(true);
      const bytes = readFileSync(pdfPath);
      expect(bytes.length, 'Chrome PDF should be non-empty').toBeGreaterThan(100);

      // jsdom vitest: Buffer is not instanceof Uint8Array → pdf-lib rejects it as NaN
      const pdf = await PDFDocument.load(new Uint8Array(bytes));
      expect(pdf.getPageCount(), 'tall alert cell should span more than one printed page').toBeGreaterThan(1);

      const text = execFileSync('pdftotext', ['-layout', pdfPath, '-'], { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 });
      expect(text).toMatch(/WARNING/i);
      expect(text).toMatch(/rotating fan blades/i);
      expect(text).toMatch(/Filter Fans/);
    } finally {
      rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    }
  }, 90000);
});
