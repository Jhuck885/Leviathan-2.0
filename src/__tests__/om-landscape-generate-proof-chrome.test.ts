// @vitest-environment node
/**
 * 9999997 Cortex-shaped book: custom L3 landscape + after-text figure.
 * Generate PDF prepare path → Chrome print-to-PDF must yield 792×612 for that page.
 */
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { emptyCover, defaultRevisionRows } from '@/lib/om-front-matter';
import { emptySectionOverrides, withLandscape } from '@/lib/om-section-overrides';
import { getOmTemplate } from '@/lib/om-template';
import {
  buildPrintCss,
  htmlHasLandscapeSection,
  LANDSCAPE_PRINT_CSS,
  prepareOmPrintDocument,
} from '@/lib/om-pdf-export';
import { brandTableBlue } from '@/lib/brand-logos';
import { bodyPxFromHtml } from '@/lib/om-body-typo';
import { writeOmPdfBytes } from '@/lib/om-pdf-write';
import type { CustomSection } from '@/components/OmSectionInsert';

const require = createRequire(import.meta.url);
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { JSDOM } = require('jsdom') as { JSDOM: new (html?: string, options?: object) => { window: { document: Document; DOMParser: typeof DOMParser } } };

const CHROME = [process.env.CHROME_BIN, '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find(
  (p): p is string => !!p && existsSync(p)
);

const OUT = path.join('/workspace/lev2-cortex-landscape/evidence/repro-9999997');
const TINY =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFUlEQVR42mP8z8BQz0AEYBxVSF+FABJADveWkH6mAAAAAElFTkSuQmCC';

const ctx = {
  documentNumber: 'MCI-FB-9999997-L3LAND-OMM-REV0',
  projectType: 'FB',
  projectNumber: '9999997',
  docType: 'OMM',
  psTemplateId: 'ps-go-by',
  client: 'E2E Landscape L3 open-new',
};

function bookHtml(): string {
  const tpl = getOmTemplate('FB', { psTemplateId: 'ps-go-by', documentNumber: ctx.documentNumber } as never);
  const fields: Record<string, string> = {};
  tpl.fixed.forEach(([id]) => (fields[id] = `Body of ${id}.`));
  const L3_ID = 'c_l3_251_station';
  const customs: Record<number, CustomSection[]> = {
    2: [
      {
        id: L3_ID,
        level: 3,
        sectionNum: '2.5.1',
        title: 'Station Nameplate Schema',
        content: '<p>Station nameplate schema body text.</p>',
        insertAfter: '2.5',
      } as CustomSection,
    ],
  };
  const mediaMap = {
    [L3_ID]: {
      images: [
        {
          id: 'img_part_number',
          caption: 'Part Number Breakdown',
          placement: 'after' as const,
          dataUrl: TINY,
          widthPercent: 70,
        },
      ],
      tables: [],
      alerts: [],
      pdfs: [],
      hmiPlates: [],
      textBoxes: [],
    },
  };
  const overrides = withLandscape(emptySectionOverrides(), L3_ID, true);
  return buildOmDocumentHtml({
    ctx: ctx as never,
    cover: emptyCover(),
    revisionRows: defaultRevisionRows(ctx as never),
    fields,
    fixed: tpl.fixed,
    customSections: customs,
    mediaMap,
    sectionOverrides: overrides,
  } as never);
}

describe('9999997 Cortex-shaped Generate PDF landscape proof', () => {
  it.skipIf(!CHROME)('Chrome PDF: landscape page is 792x612; other pages Letter portrait', async () => {
    mkdirSync(OUT, { recursive: true });
    const htmlBody = bookHtml();
    expect(htmlHasLandscapeSection(htmlBody)).toBe(true);

    const PRINT_CSS = buildPrintCss(brandTableBlue('FB'), 'FB', bodyPxFromHtml(htmlBody));
    const fullHtml = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"/><style>${PRINT_CSS}</style><style id="om-landscape-print-css">${LANDSCAPE_PRINT_CSS}</style></head><body><div id="om-root">${htmlBody}</div></body></html>`;
    const dom = new JSDOM(fullHtml, { contentType: 'text/html', pretendToBeVisual: true });
    prepareOmPrintDocument(dom.window.document, 'FB');
    const land = dom.window.document.querySelector('table.om-print-shell.om-print-landscape');
    expect(land).toBeTruthy();
    expect(land!.textContent).toContain('2.5.1');
    expect(land!.textContent).toContain('Part Number Breakdown');

    const preparedPath = path.join(OUT, 'generate-prepared.html');
    writeFileSync(preparedPath, `<!DOCTYPE html>${dom.window.document.documentElement.outerHTML}`);
    const pdfPath = path.join(OUT, 'generate-chrome.pdf');
    execFileSync(
      CHROME!,
      ['--headless=new', '--disable-gpu', '--no-pdf-header-footer', '--no-margins', `--print-to-pdf=${pdfPath}`, `file://${preparedPath}`],
      { stdio: 'pipe', timeout: 120000 }
    );

    const pdfBytes = new Uint8Array(readFileSync(pdfPath));
    expect(pdfBytes.byteLength).toBeGreaterThan(1000);
    const pdf = await PDFDocument.load(pdfBytes);
    const pages = pdf.getPages().map((p, i) => {
      const w = Math.round(p.getWidth());
      const h = Math.round(p.getHeight());
      return { page: i + 1, width: w, height: h, orientation: w > h ? 'landscape' : 'portrait' };
    });
    const landscapePages = pages.filter((p) => p.orientation === 'landscape');
    expect(landscapePages.length).toBeGreaterThanOrEqual(1);
    expect(landscapePages.every((p) => p.width === 792 && p.height === 612)).toBe(true);
    expect(pages.filter((p) => p.orientation === 'portrait').every((p) => p.width === 612 && p.height === 792)).toBe(
      true
    );

    (globalThis as unknown as { DOMParser: unknown }).DOMParser = dom.window.DOMParser;
    const textBytes = await writeOmPdfBytes(htmlBody, ctx.documentNumber, { headingColor: '#111111' });
    writeFileSync(path.join(OUT, 'orientation-safe.pdf'), Buffer.from(textBytes));
    const textPdf = await PDFDocument.load(textBytes);
    const textLand = textPdf.getPages().filter((p) => p.getWidth() > p.getHeight());
    expect(textLand.some((p) => Math.round(p.getWidth()) === 792 && Math.round(p.getHeight()) === 612)).toBe(true);

    writeFileSync(
      path.join(OUT, 'summary.json'),
      JSON.stringify(
        {
          documentNumber: ctx.documentNumber,
          projectNumber: '9999997',
          chromePdf: { path: pdfPath, count: pages.length, landscapePages: landscapePages.map((p) => p.page), pages },
          orientationSafe: { path: path.join(OUT, 'orientation-safe.pdf'), landscapeCount: textLand.length },
        },
        null,
        2
      )
    );
  }, 180_000);
});
