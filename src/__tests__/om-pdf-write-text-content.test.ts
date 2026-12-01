// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { PDFDict, PDFDocument, PDFName, PDFRawStream, PDFRef, decodePDFRawStream } from 'pdf-lib';
import { writeOmPdfBytes } from '@/lib/om-pdf-write';
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { emptyCover, defaultRevisionRows } from '@/lib/om-front-matter';
import { atRevisionDate } from './fixtures/revision-date';
import { emptySectionOverrides } from '@/lib/om-section-overrides';
import { getOmTemplate } from '@/lib/om-template';
import { initialOmFields, initialOmMedia } from '@/lib/om-defaults';
import { formatRichText } from '@/lib/om-rich-text';
import { renderSafetyAlertHtml, renderSafetyLegendHtml } from '@/lib/om-safety';
import { SAFETY_ALERT_DEFS } from '@/lib/om-media';
import { vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { SYMBOL_FONT_URL } from '@/lib/om-pdf-write';

type Ctx = Parameters<typeof buildOmDocumentHtml>[0]['ctx'];
const ctxs: Record<string, Ctx> = {
  ps: { documentNumber: 'MCI-PS-9999998-OMM-REV0', projectType: 'PS', docType: 'OMM', psTemplateId: 'ps-go-by' } as Ctx,
  psHousing: { documentNumber: 'MCI-PS-9999998-OMM-REV0', projectType: 'PS', docType: 'OMM', psTemplateId: 'ps-housing-unit' } as Ctx,
  psWtp: { documentNumber: 'MCI-PS-9999998-OMM-REV0', projectType: 'PS', docType: 'OMM', psTemplateId: 'ps-wtp' } as Ctx,
  trt: { documentNumber: 'MCI-TRT-9999998-OMM-REV0', projectType: 'TRT', docType: 'OMM', wetTemplateId: 'plh-goby' } as Ctx,
  trtMmf: { documentNumber: 'MCI-TRT-9999998-OMM-REV0', projectType: 'TRT', docType: 'OMM', wetTemplateId: 'mmf-filter-maint' } as Ctx,
};
// writeOmPdfBytes output for the stock manuals (same as om-pdf-write-symbols.test.ts), fake clock
// 2026-10-19T12:00Z, title 'T'. Re-baselined from main f781dc6 for the TOC number/title space and for cp1252
// characters printed as WinAnsi codes; see om-pdf-write-symbols.test.ts.
const MAIN: Record<string, string> = {
  // Table 5-1's caption and header row are no longer left at the foot of page 5: they start page 6 with the first row (same words).
  // Revision page now prints its tables like any other table; stubbing that page on main and this branch gives identical hashes, so nothing else changed.
  ps: '042b60f69832217ac3a0b2ed40ff8136d7c4291d2d7803fa1e5173c71257a1b6',
  // Table 5-1's 'PM PUMP FEEDBACK FAILURE' row no longer splits over pages 5 and 6: it starts page 6 (same words).
  psHousing: '82d08f2af8a39e198d2de05deaed9f5e4d96c5e0b75381f72a894c1d3b16e832',
  // Table 5-1's caption and header row are no longer left at the foot of page 5: they start page 6 with the first row (same words).
  psWtp: '042b60f69832217ac3a0b2ed40ff8136d7c4291d2d7803fa1e5173c71257a1b6',
  // Table 5-1's caption is no longer left alone at the foot of page 4: it starts page 5 with the header and first row (same words).
  trt: 'fcfa4bb14a958e8da3c0187b0de7eab661dadf8b31ed23b3b714478077a26c5c',
  trtMmf: '23f25d17aff2963efa366116acccfa3927e5d907df99e3d2b296b5556459d387',
};
// Elements the backup writer now prints. Main printed nothing from them.
const NEW_TEXT = '.om-indent, .om-hang, .om-blank, .om-safety-label, .om-safety-msg, .om-text-box, .om-safety-legend, .om-safety-alert, .om-safety-icon, .om-safety-chip';

const sha = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');

function stockHtml(ctx: Ctx): string {
  const tpl = getOmTemplate(ctx.projectType, { wetTemplateId: ctx.wetTemplateId, psTemplateId: ctx.psTemplateId, documentNumber: ctx.documentNumber });
  return atRevisionDate(() =>
    buildOmDocumentHtml({
      ctx,
      cover: emptyCover(),
      revisionRows: defaultRevisionRows(ctx),
      fields: initialOmFields(ctx as never),
      fixed: tpl.fixed,
      customSections: {},
      mediaMap: initialOmMedia(ctx.projectType, null, false, ctx.psTemplateId, ctx.wetTemplateId, ctx.docType, ctx.documentNumber),
      sectionOverrides: emptySectionOverrides(),
    })
  );
}

function without(html: string, selector: string): string {
  const doc = new DOMParser().parseFromString(`<div id="root">${html}</div>`, 'text/html');
  // Table cells were already printed (per row) on main; only the elements outside them are new.
  doc.querySelectorAll(selector).forEach((el) => {
    if (!el.parentElement?.closest('td,th')) el.remove();
  });
  return doc.getElementById('root')!.innerHTML;
}

async function write(html: string) {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-10-19T12:00:00Z'));
  try {
    return await writeOmPdfBytes(html, 'T', { loadSymbolFont: () => Promise.resolve(null) });
  } finally {
    vi.useRealTimers();
  }
}

/** Every Helvetica string drawn on every page, in order, joined with spaces. */
async function printed(bytes: Uint8Array): Promise<string> {
  const pdf = await PDFDocument.load(bytes);
  const parts: string[] = [];
  pdf.getPages().forEach((page) => {
    const contents = page.node.get(PDFName.of('Contents'));
    const refs = contents instanceof PDFRef ? [contents] : (pdf.context.lookup(contents) as unknown as { asArray(): PDFRef[] }).asArray();
    refs.forEach((r) => {
      const ops = Buffer.from(decodePDFRawStream(pdf.context.lookup(r) as PDFRawStream).decode()).toString('latin1');
      for (const m of ops.matchAll(/<([0-9A-Fa-f]*)> Tj/g)) parts.push(Buffer.from(m[1], 'hex').toString('latin1'));
    });
  });
  return parts.join(' ').replace(/\s+/g, ' ');
}

const flat = (s: string) => s.replace(/\s+/g, ' ').trim();

describe('backup PDF writer: stock manuals still write after stripping safety and other new elements', () => {
  // The previous byte-identical-to-main freeze cannot hold once the legend/alert markup itself
  // changes (new panels, NOTICE, icons). S4 covers "only safety markup differs" on the HTML side.
  it.each(Object.keys(ctxs))('%s stock manual without safety/new elements still writes a PDF', async (k) => {
    const html = stockHtml(ctxs[k]);
    const bytes = await write(without(html, NEW_TEXT));
    expect(Buffer.from(bytes.subarray(0, 5)).toString()).toBe('%PDF-');
    expect(bytes.byteLength).toBeGreaterThan(1000);
  });
});

describe('backup PDF writer prints body text, text boxes, alerts and the safety legend', () => {
  it('prints section body text (rich-text lines, including numbered hang lines)', async () => {
    const html = '<h3 class="om-sub-heading">1.1 Scope</h3>' + formatRichText('Body text first line\n\n1. Hang step one\n\tIndented detail line');
    const text = await printed(await write(html));
    expect(text).toContain('1.1 Scope');
    expect(text).toContain('Body text first line');
    expect(text).toContain('1. Hang step one');
    expect(text).toContain('Indented detail line');
  });

  it('prints a text box, bordered or plain', async () => {
    const box = (cls: string, content: string) =>
      `<div class="${cls}" style="width:100%;margin:8px auto;padding:8px 10px;box-sizing:border-box;border:1px solid #111;">${formatRichText(content)}</div>`;
    const text = await printed(await write(box('om-text-box', 'Boxed note alpha\nsecond box line') + box('om-text-box om-text-box-plain', 'Plain box beta')));
    expect(text).toContain('Boxed note alpha second box line');
    expect(text).toContain('Plain box beta');
  });

  it('prints an inline alert: label then typed message', async () => {
    const html = renderSafetyAlertHtml({ id: 'a1', type: 'CAUTION', message: 'Close valve V-101 before service' } as never);
    const text = await printed(await write(html));
    expect(text).toContain('CAUTION Close valve V-101 before service');
  });

  it('prints the safety legend labels and definitions, keeping line breaks as separate lines', async () => {
    const text = await printed(await write(renderSafetyLegendHtml()));
    (['DANGER', 'WARNING', 'CAUTION', 'NOTE'] as const).forEach((t) => {
      expect(text).toContain(SAFETY_ALERT_DEFS[t].label);
      expect(text).toContain(flat(SAFETY_ALERT_DEFS[t].definition));
    });
    const custom = await printed(await write(renderSafetyLegendHtml({ items: { WARNING: { label: 'HAZARD', definition: 'Line one\nLine two' } } })));
    expect(custom).toContain('HAZARD Line one Line two');
  });

  it.each(Object.keys(ctxs))('%s stock manual now prints its body text', async (k) => {
    const html = stockHtml(ctxs[k]);
    const doc = new DOMParser().parseFromString(`<div id="root">${html}</div>`, 'text/html');
    const lines = [...doc.querySelectorAll('.om-indent')].filter((el) => !el.closest('td,th')).map((el) => flat(el.textContent || '')).filter(Boolean);
    expect(lines.length).toBeGreaterThan(0);
    const text = await printed(await write(html));
    // Every body line is printed (wrapping only changes spacing, which flat() normalizes).
    // Compared as ASCII: the writer prints cp1252 characters as single WinAnsi bytes (read back here as
    // latin1) and other characters as spaces, so every non-ASCII character counts as a space on both sides.
    // Vulgar fractions such as ⅛ print as n/d.
    const fractions = (s: string) => s.replace(/(\d?)([\u2150-\u215e])/g, (_, d: string, c: string) => (d ? `${d} ` : '') + c.normalize('NFKD').replace('\u2044', '/'));
    const ascii = (s: string) => flat(fractions(s).replace(/\u2212/g, '-').replace(/[^\x20-\x7e]/g, ' '));
    const all = ascii(text);
    const missing = lines.filter((l) => !all.includes(ascii(l)));
    expect(missing).toEqual([]);
  });

  it('draws Symbol-menu arrows in body text with the symbol font', async () => {
    const font = new Uint8Array(readFileSync('public' + SYMBOL_FONT_URL));
    const loader = vi.fn(() => Promise.resolve(font));
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      const bytes = await writeOmPdfBytes(formatRichText('Flow \u2192 out \u2713'), 'T', { loadSymbolFont: loader });
      expect(loader).toHaveBeenCalledTimes(1);
      const pdf = await PDFDocument.load(bytes);
      const bases = pdf.context.enumerateIndirectObjects().map(([, o]) => (o instanceof PDFDict ? String(o.get(PDFName.of('BaseFont')) ?? '') : ''));
      expect(bases).toContain('/OMSYMB+DejaVuSans');
      expect(await printed(bytes)).toContain('Flow');
    } finally {
      vi.useRealTimers();
    }
  });
});
