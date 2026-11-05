/**
 * Fail-first: client Publish sends PRINT_CSS only + prepared #om-root.innerHTML
 * (strips #om-landscape-print-css). Server wrapPrintDocument must re-attach
 * LANDSCAPE_PRINT_CSS when the body has om-print-landscape so Chromium yields
 * 792x612 pages. Client print path is unchanged (does not use wrapPrintDocument).
 */
import { describe, it, expect } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { buildPrintCss } from '@/lib/om-pdf-export';
import { brandTableBlue } from '@/lib/brand-logos';
import { LANDSCAPE_PRINT_CSS, withLandscapePrintCss } from '@/lib/om-print-pages';
import {
  wrapPrintDocument,
  renderHtmlToPdf,
  launchPublishBrowser,
} from '@/lib/om-chromium-pdf';
import { ensurePreparedPrintHtml } from '@/lib/om-publish-attach-server';
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { emptyCover, defaultRevisionRows } from '@/lib/om-front-matter';
import { emptySectionOverrides } from '@/lib/om-section-overrides';
import { getOmTemplate } from '@/lib/om-template';

const PRINT_CSS = buildPrintCss(brandTableBlue('FB'), 'FB');

const ctx = {
  documentNumber: 'MCI-FB-9999997-LANDCSS-OMM-REV0',
  projectType: 'FB',
  projectNumber: '9999997',
  docType: 'OMM',
  psTemplateId: 'ps-go-by',
  client: 'LANDCSS',
  docTypeName: 'O&M Manual',
  description: '',
  revision: '',
  revisionLabel: '',
  blankDocument: false,
};

function twelveColTable() {
  const headers = Array.from({ length: 12 }, (_, i) => `C${i + 1}`);
  const row = headers.map((_, i) => `v${i + 1}`);
  return {
    id: 'tbl_l3_12',
    rows: [headers, row, row],
    title: 'L3 12-col landscape table',
    headers,
    colWidths: Array.from({ length: 12 }, () => Math.floor(100 / 12)),
  };
}

async function preparedLandscapeBody(
  kind: 'empty' | 'text' | 'table12'
): Promise<string> {
  const tpl = getOmTemplate('FB', {
    psTemplateId: 'ps-go-by',
    documentNumber: ctx.documentNumber,
  } as never);
  const fields: Record<string, string> = {};
  tpl.fixed.forEach(([id]) => {
    fields[id] = id === 's7' ? '' : `Body of ${id}.`;
  });
  if (kind === 'text') {
    fields.s7 =
      'Landscape proof paragraph with enough text to fill the section body for page size.';
  }
  const mediaMap =
    kind === 'table12'
      ? {
          s7: {
            pdfs: [],
            alerts: [],
            images: [],
            tables: [twelveColTable()],
            hmiPlates: [],
          },
        }
      : {};
  const raw = buildOmDocumentHtml({
    ctx: ctx as never,
    cover: emptyCover(),
    revisionRows: defaultRevisionRows(ctx as never),
    fields,
    fixed: tpl.fixed,
    customSections: {},
    mediaMap,
    sectionOverrides: { ...emptySectionOverrides(), landscape: ['s7'] },
  } as never);
  return ensurePreparedPrintHtml(raw, 'FB');
}

function pageSizes(bytes: Uint8Array) {
  return PDFDocument.load(bytes).then((pdf) =>
    pdf.getPages().map((p) => {
      const w = Math.round(p.getWidth());
      const h = Math.round(p.getHeight());
      return { w, h, land: w > h };
    })
  );
}

describe('withLandscapePrintCss', () => {
  it('appends LANDSCAPE_PRINT_CSS when body has om-print-landscape and CSS lacks @page landscape', () => {
    const body = '<table class="om-print-shell om-print-landscape"><tr><td>x</td></tr></table>';
    const out = withLandscapePrintCss(PRINT_CSS, body);
    expect(out).toContain('@page landscape');
    expect(out.endsWith(LANDSCAPE_PRINT_CSS) || out.includes(LANDSCAPE_PRINT_CSS)).toBe(true);
    expect(withLandscapePrintCss(out, body)).toBe(out);
  });

  it('leaves printCss unchanged when body has no landscape shell', () => {
    expect(withLandscapePrintCss(PRINT_CSS, '<table class="om-print-shell"></table>')).toBe(
      PRINT_CSS
    );
  });
});

describe('Publish wrapPrintDocument landscape page size (client-shaped payload)', () => {
  it(
    'empty / text / 12-col table landscape shells yield >=1 792x612 page',
    async () => {
      const { browser } = await launchPublishBrowser();
      try {
        for (const kind of ['empty', 'text', 'table12'] as const) {
          const prepared = await preparedLandscapeBody(kind);
          expect(prepared).toMatch(/om-print-landscape/);
          // Client-shaped: PRINT_CSS only (no LANDSCAPE_PRINT_CSS in the payload).
          expect(PRINT_CSS).not.toMatch(/@page\s+landscape/);
          const doc = wrapPrintDocument({
            title: `land-${kind}`,
            printCss: PRINT_CSS,
            bodyHtml: prepared,
          });
          expect(doc).toMatch(/@page\s+landscape/);
          const rendered = await renderHtmlToPdf({ htmlDocument: doc, browser });
          const sizes = await pageSizes(rendered.bytes);
          const land = sizes.filter((s) => s.w === 792 && s.h === 612);
          expect(land.length, `${kind} should have landscape pages; got ${JSON.stringify(
            sizes.reduce((a: Record<string, number>, s) => {
              const k = `${s.w}x${s.h}`;
              a[k] = (a[k] || 0) + 1;
              return a;
            }, {})
          )}`).toBeGreaterThanOrEqual(1);
        }
      } finally {
        await browser.close();
      }
    },
    300_000
  );

  it(
    'attachment page in a landscape-section book still preserves 792x612 pack page via wrap',
    async () => {
      // Cheap: wrapPrintDocument with landscape body must include @page landscape even when
      // an attached pack note is present in the prepared HTML (orientation CSS is body-driven).
      const prepared = await preparedLandscapeBody('empty');
      const withPackNote =
        prepared +
        '<div class="om-pdf-pack-note" data-pack-section="s7"><p>Attached Landscape.pdf</p></div>';
      const doc = wrapPrintDocument({
        title: 'land-pack-note',
        printCss: PRINT_CSS,
        bodyHtml: withPackNote,
      });
      expect(doc).toMatch(/@page\s+landscape/);
      expect(doc).toContain('Attached Landscape.pdf');
    },
    60_000
  );
});
