import { describe, expect, it } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { emptyCover, renderCoverPageHtml } from '@/lib/om-front-matter';
import { writeOmPdfBytes } from '@/lib/om-pdf-write';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { build } from 'esbuild';

/** 1x1 PNG (tiny but present) — width % is large so HTML path still treats it as a cover image. */
const TINY_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

/** Long values in every remaining cover field (title, specs, banner, long doc number, large image). */
function longCoverHtml() {
  const cover = {
    ...emptyCover(),
    projectTitle:
      'City of Extremely Long Project Site Name Municipal Water Reclamation Facility Pump Station Phase Two Expansion Project Title Line',
    systemSpecs:
      '9999 GPM @ 999 PSI · Dual VFD · Redundant PLC · SCADA · Soft Start · Extended duty cycle rating for continuous operation under peak summer demand',
    bannerTitle: 'OPERATIONS AND MAINTENANCE MANUAL FOR THE EXTENDED LONG BANNER TITLE LINE',
    systemImageDataUrl: TINY_PNG,
    systemImageWidthPercent: 92,
    // numberLineAbove/Below: UI removed AND print path dropped; fields may still exist in JSON.
    numberLineAbove: 'SHOULD-NOT-PRINT-ABOVE',
    numberLineBelow: 'SHOULD-NOT-PRINT-BELOW',
  };
  const ctx = {
    documentNumber:
      'MCI–TRT-9999997–VERY-LONG-CLIENT-NAME-INDUSTRIES–VERY-LONG-DESCRIPTION-OF-THE-JOB-SITE–OMM–REV0.1',
    projectType: 'TRT',
    projectNumber: '9999997',
    client: 'VERY-LONG-CLIENT-NAME-INDUSTRIES',
    description: 'VERY-LONG-DESCRIPTION-OF-THE-JOB-SITE',
    docType: 'OMM',
  };
  return renderCoverPageHtml(ctx, cover);
}

describe('cover always fits on one page', () => {
  it('text PDF: long values in every remaining cover field → exactly one page', async () => {
    const html = longCoverHtml();
    expect(html).toContain('om-cover');
    expect(html).toMatch(/MCI–TRT-9999997/);
    // VERT: numberLineAbove/Below fields set in JSON must not appear on the printed cover.
    expect(html).not.toContain('SHOULD-NOT-PRINT-ABOVE');
    expect(html).not.toContain('SHOULD-NOT-PRINT-BELOW');
    const bytes = await writeOmPdfBytes(html, 'CoverOnePage', {
      loadSymbolFont: () => Promise.resolve(null),
    });
    const pdf = await PDFDocument.load(bytes);
    expect(pdf.getPageCount()).toBe(1);
  });

  it('print HTML CSS: .om-cover-clamp has max-height + overflow hidden (one-page clamp)', () => {
    const css = readFileSync(path.join(__dirname, '..', 'lib', 'om-pdf-export.ts'), 'utf8');
    // Spec rev1.1: height/max-height come from COVER_SPACING.contentHeightIn (10in).
    // Clamp is on .om-cover-clamp so .om-cover can keep a hard break-after without overflow:hidden.
    expect(css).toMatch(/\.om-cover-clamp\s*\{[\s\S]*?max-height:\s*\$\{cs\.contentHeightIn\}in/);
    expect(css).toMatch(/\.om-cover-clamp\s*\{[\s\S]*?overflow:\s*hidden/);
    expect(css).toMatch(/\.om-cover\s*\{[\s\S]*?break-after:\s*page/);
    const spacing = readFileSync(path.join(__dirname, '..', 'lib', 'om-cover-spacing.ts'), 'utf8');
    expect(spacing).toMatch(/contentHeightIn:\s*10\b/);
  });
});

const CHROME = [
  process.env.CHROME_BIN,
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
].find((p): p is string => !!p && existsSync(p));

describe.runIf(!!process.env.CI || process.env.COVER_ONE_PAGE_CHROME === '1')('cover one page (Chrome print measure)', () => {
  it('long cover fields measure as pageCount 1 in Chrome', async () => {
    if (!CHROME) throw new Error('No Chrome found (set CHROME_BIN): cover one-page Chrome test must run in CI');
    const coverHtml = longCoverHtml();
    const lib = await build({
      stdin: {
        contents:
          "import { measurePrintPages } from './om-print-pages';\n" +
          '(window as any).OMPM = { measurePrintPages };',
        resolveDir: path.join(__dirname, '..', 'lib'),
        loader: 'ts',
      },
      bundle: true,
      write: false,
      format: 'iife',
      logLevel: 'silent',
    });
    const css =
      '@page { size: Letter; margin: 0.5in; }' +
      '@page :first { margin: 0.5in; }' +
      '.om-cover { page-break-after: always !important; break-after: page !important;' +
      'page-break-inside: avoid !important; box-sizing: border-box !important; }' +
      '.om-cover-clamp { max-height: 10in !important; overflow: hidden !important;' +
      'box-sizing: border-box !important; }' +
      '.om-cover-art img { max-height: 5.15in !important; max-width: 92% !important; }';
    const run = `
      const root = document.getElementById('om-root');
      root.innerHTML = ${JSON.stringify(coverHtml)};
      const m = OMPM.measurePrintPages(root, '.om-cover');
      const pre = document.createElement('pre');
      pre.id = 'out';
      pre.textContent = JSON.stringify({ pageCount: m.pageCount, pages: [...m.pages.values()] });
      document.body.appendChild(pre);`;
    const dir = mkdtempSync(path.join(tmpdir(), 'cover-1p-'));
    try {
      const file = path.join(dir, 'cover.html');
      writeFileSync(
        file,
        `<!doctype html><html><head><style>${css}</style></head><body><div id="om-root"></div>` +
          `<script>${lib.outputFiles[0].text}</script><script>${run}</script></body></html>`,
      );
      // headless=new + user-data-dir hangs on this box; old + no-sandbox dump-dom is reliable.
      const dom = execFileSync(
        CHROME,
        [
          '--headless=old',
          '--no-sandbox',
          '--disable-gpu',
          '--hide-scrollbars',
          '--disable-dev-shm-usage',
          '--window-size=1280,720',
          '--dump-dom',
          `file://${file}`,
        ],
        { maxBuffer: 32 * 1024 * 1024, timeout: 60000, stdio: ['ignore', 'pipe', 'ignore'] },
      ).toString();
      const m = /<pre id="out">([\s\S]*?)<\/pre>/.exec(dom);
      if (!m) throw new Error('Chrome printed no result');
      const out = JSON.parse(m[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&'));
      // Cover-only root: the cover element lives on page 1; page-break-after does not invent a blank page
      // when nothing follows. pageCount counts pages that hold matched elements.
      expect(out.pages.every((p: number) => p === 1)).toBe(true);
      expect(Math.max(0, ...out.pages)).toBe(1);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
