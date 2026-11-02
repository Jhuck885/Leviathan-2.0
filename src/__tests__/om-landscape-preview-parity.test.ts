// @vitest-environment jsdom
/**
 * Preview Document installs the same landscape shells/CSS as Generate PDF
 * (prepareOmPrintDocument / mountOmPreviewPrint). Cortex-shaped case:
 * FB/ps-go-by, custom L3 under portrait L2 2.5, Landscape ON, body + after-text figure.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { emptyCover, defaultRevisionRows } from '@/lib/om-front-matter';
import {
  emptySectionOverrides,
  withLandscape,
} from '@/lib/om-section-overrides';
import { getOmTemplate } from '@/lib/om-template';
import {
  buildPrintCss,
  exportOmPdf,
  htmlHasLandscapeSection,
  LANDSCAPE_PRINT_CSS,
  mountOmPreviewPrint,
  prepareOmPrintDocument,
  scopePrintCssToPreview,
} from '@/lib/om-pdf-export';
import { brandTableBlue } from '@/lib/brand-logos';
import { bodyPxFromHtml } from '@/lib/om-body-typo';
import { PRINT_PAGE } from '@/lib/om-print-pages';
import { writeOmPdfBytes } from '@/lib/om-pdf-write';
import { PDFDocument } from 'pdf-lib';
import type { CustomSection } from '@/components/OmSectionInsert';

const TINY =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFUlEQVR42mP8z8BQz0AEYBxVSF+FABJADveWkH6mAAAAAElFTkSuQmCC';

const ctx = {
  documentNumber: 'MCI-FB-9999997-L3LAND-OMM-REV0',
  projectType: 'FB',
  projectNumber: '9999997',
  docType: 'OMM',
  psTemplateId: 'ps-go-by',
  client: 'E2E Landscape L3',
};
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

const html = () =>
  buildOmDocumentHtml({
    ctx: ctx as never,
    cover: emptyCover(),
    revisionRows: defaultRevisionRows(ctx as never),
    fields,
    fixed: tpl.fixed,
    customSections: customs,
    mediaMap,
    sectionOverrides: overrides,
  } as never);

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.head.innerHTML = '';
  document.body.innerHTML = '';
});

describe('FB/ps-go-by custom L3 landscape + after-text figure', () => {
  it('export HTML wraps 2.5.1 heading, body and caption in .om-landscape', () => {
    const doc = new DOMParser().parseFromString(html(), 'text/html');
    const wrap = doc.querySelector('.om-landscape');
    expect(wrap).toBeTruthy();
    expect(wrap!.querySelector('[data-sec="2.5.1"]')?.textContent).toMatch(/Station Nameplate Schema/);
    expect(wrap!.textContent).toContain('Station nameplate schema body text');
    expect(wrap!.textContent).toContain('Part Number Breakdown');
    // Portrait parent 2.5 is outside the landscape wrapper (or not inside it as the landscape root).
    const parent = doc.querySelector('[data-sec="2.5"]');
    expect(parent).toBeTruthy();
    expect(parent!.closest('.om-landscape')).toBeNull();
  });

  it('Generate PDF print shell is om-print-landscape and holds 2.5.1 + figure', async () => {
    const frame = document.createElement('iframe');
    document.body.appendChild(frame);
    const win = frame.contentWindow!;
    const w = { document: win.document, alert: () => {}, focus: () => {}, close: () => {}, print: () => {} };
    vi.stubGlobal('open', () => w);
    await exportOmPdf(html().replace(/<img [^>]*>/g, ''), 'x.pdf', undefined, 'FB', overrides);
    const land = win.document.querySelector('table.om-print-shell.om-print-landscape');
    expect(land).toBeTruthy();
    expect(land!.textContent).toContain('2.5.1');
    expect(land!.textContent).toContain('Station Nameplate Schema');
    expect(land!.textContent).toContain('Part Number Breakdown');
    expect(win.document.getElementById('om-landscape-print-css')!.textContent).toBe(LANDSCAPE_PRINT_CSS);
    expect(LANDSCAPE_PRINT_CSS).toMatch(/break-after: page !important/);
  });

  it('Preview mount installs the same landscape shell as Generate PDF', () => {
    const host = document.createElement('div');
    host.className = 'om-preview';
    document.body.appendChild(host);
    const body = html().replace(/<img [^>]*>/g, '');
    mountOmPreviewPrint(host, body, 'FB');
    const root = host.querySelector('#om-root');
    expect(root).toBeTruthy();
    const land = host.querySelector('table.om-print-shell.om-print-landscape');
    expect(land).toBeTruthy();
    expect(land!.textContent).toContain('2.5.1');
    expect(land!.textContent).toContain('Part Number Breakdown');
    // Wrappers consumed into shells
    expect(host.querySelector('.om-landscape')).toBeNull();
    expect(document.getElementById('om-landscape-print-css')!.textContent).toBe(LANDSCAPE_PRINT_CSS);
    // Shared function path: prepareOmPrintDocument is what mount calls
    expect(prepareOmPrintDocument).toBeTypeOf('function');
  });

  it('Preview and Generate PDF share buildPrintCss (page-orientation parity)', async () => {
    const body = html().replace(/<img [^>]*>/g, '');
    const expected = buildPrintCss(brandTableBlue('FB'), 'FB', bodyPxFromHtml(body));
    // Generate PDF window gets #om-print-css = buildPrintCss
    const frame = document.createElement('iframe');
    document.body.appendChild(frame);
    const win = frame.contentWindow!;
    const w = { document: win.document, alert: () => {}, focus: () => {}, close: () => {}, print: () => {} };
    vi.stubGlobal('open', () => w);
    await exportOmPdf(body, 'x.pdf', undefined, 'FB', overrides);
    const genCss =
      win.document.getElementById('om-print-css')?.textContent ||
      Array.from(win.document.querySelectorAll('head style'))
        .map((s) => s.textContent || '')
        .find((s) => s.includes('@page { size:')) ||
      '';
    expect(genCss).toBe(expected);
    expect(genCss).toContain(`@page { size: ${PRINT_PAGE.portrait.size}`);
    expect(win.document.getElementById('om-landscape-print-css')!.textContent).toBe(LANDSCAPE_PRINT_CSS);
    const genLand = win.document.querySelector('table.om-print-shell.om-print-landscape');
    expect(genLand?.textContent).toContain('Station Nameplate Schema');

    // Preview installs the same stylesheet (scoped under .om-preview) + same landscape CSS/shell
    const host = document.createElement('div');
    host.className = 'om-preview';
    document.body.appendChild(host);
    mountOmPreviewPrint(host, body, 'FB');
    const prevCss = document.getElementById('om-preview-print-css')?.textContent || '';
    const scoped = scopePrintCssToPreview(expected);
    expect(prevCss.startsWith(scoped)).toBe(true);
    // Print path uses the same unscoped buildPrintCss as Generate (inside @media print).
    expect(prevCss).toContain('@media print');
    expect(prevCss).toContain(expected.trim().slice(0, 80));
    expect(prevCss).toContain(`@page { size: ${PRINT_PAGE.portrait.size}`);
    expect(prevCss).toMatch(/\.om-preview\s*\{[^}]*padding:\s*0/);
    expect(prevCss).toMatch(/font-size:\s*\d+px/);
    expect(document.getElementById('om-landscape-print-css')!.textContent).toBe(LANDSCAPE_PRINT_CSS);
    const prevLand = host.querySelector('table.om-print-shell.om-print-landscape');
    expect(prevLand?.textContent).toContain('Station Nameplate Schema');
    expect(prevLand?.textContent).toContain('Part Number Breakdown');
    // Same landscape section + figure in the shared shell (Generate may ASCII-fold dashes in sanitize).
    const norm = (s: string) => s.replace(/[\u2013\u2014-]/g, '-').replace(/\s+/g, ' ').trim();
    expect(norm(prevLand?.textContent || '')).toBe(norm(genLand?.textContent || ''));
  });

  it('text PDF has a landscape page size for the L3 section', async () => {
    const bytes = await writeOmPdfBytes(html().replace(/<img [^>]*>/g, ''), ctx.documentNumber, {
      headingColor: '#111111',
    });
    const pdf = await PDFDocument.load(bytes);
    const sizes = pdf.getPages().map((p) => {
      const w = p.getWidth();
      const h = p.getHeight();
      return { w: Math.round(w), h: Math.round(h), land: w > h };
    });
    expect(sizes.some((s) => s.land && s.w === 792 && s.h === 612)).toBe(true);
  });

  it('Generate PDF writes landscape @page CSS at parse time and downloads orientation-safe PDF', async () => {
    const body = html().replace(/<img [^>]*>/g, '');
    expect(htmlHasLandscapeSection(body)).toBe(true);
    const frame = document.createElement('iframe');
    document.body.appendChild(frame);
    const win = frame.contentWindow!;
    const writes: string[] = [];
    const origWrite = win.document.write.bind(win.document);
    win.document.write = ((...args: string[]) => {
      writes.push(args.join(''));
      return origWrite(...args);
    }) as typeof win.document.write;
    const downloaded: string[] = [];
    const click = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () {
      if (this.download) downloaded.push(this.download);
      return click.apply(this, []);
    };
    // jsdom lacks blob URLs; stub so downloadPdfBytes can finish like a real browser.
    const urlObj = URL as unknown as { createObjectURL?: (b: Blob) => string; revokeObjectURL?: (u: string) => void };
    const hadCreate = urlObj.createObjectURL;
    const hadRevoke = urlObj.revokeObjectURL;
    urlObj.createObjectURL = () => 'blob:land-test';
    urlObj.revokeObjectURL = () => {};
    const w = { document: win.document, alert: () => {}, focus: () => {}, close: () => {}, print: () => {} };
    vi.stubGlobal('open', () => w);
    try {
      await exportOmPdf(body, 'MCI-FB-9999997-L3LAND-OMM-REV0.pdf', undefined, 'FB', overrides);
      expect(writes.some((s) => s.includes('id="om-landscape-print-css"') && s.includes('@page landscape'))).toBe(
        true
      );
      expect(win.document.getElementById('om-landscape-print-css')!.textContent).toBe(LANDSCAPE_PRINT_CSS);
      expect(downloaded.some((n) => n.endsWith('-LANDSCAPE.pdf'))).toBe(true);
    } finally {
      HTMLAnchorElement.prototype.click = click;
      if (hadCreate) urlObj.createObjectURL = hadCreate;
      else delete urlObj.createObjectURL;
      if (hadRevoke) urlObj.revokeObjectURL = hadRevoke;
      else delete urlObj.revokeObjectURL;
    }
  });
});
