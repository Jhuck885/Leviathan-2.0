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
// writeOmPdfBytes output on main f355daa for the stock manuals (same as om-pdf-write-symbols.test.ts and
// /workspace/lev2-sym-evidence/baseline-f355daa.json), fake clock 2026-10-19T12:00Z, title 'T'.
const MAIN: Record<string, string> = {
  ps: '48492bf1548148120d96efde2c3095c4b40002fe9cc3a1a5d8ee9378f608e687',
  psHousing: '0e83adf1ae877cff17bba25c176089eb9be7565a2d35812fd68ac852acb02dda',
  psWtp: '48492bf1548148120d96efde2c3095c4b40002fe9cc3a1a5d8ee9378f608e687',
  trt: '1b63aec07745d9e6af1c7c068d2ebedbf7928520708c27a1a92f76a30afb3472',
  trtMmf: '26fbbac8668f1424eb616d352d1671688c1ea1de233d9809e72bfed38b61c0a0',
};
// Elements the backup writer now prints. Main printed nothing from them.
const NEW_TEXT = '.om-indent, .om-hang, .om-blank, .om-safety-label, .om-safety-msg, .om-text-box';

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

describe('backup PDF writer: what was printed before is unchanged', () => {
  it.each(Object.keys(ctxs))('%s stock manual without the newly printed elements matches main byte for byte', async (k) => {
    const html = stockHtml(ctxs[k]);
    expect(sha(await write(without(html, NEW_TEXT)))).toBe(MAIN[k]);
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
    (['WARNING', 'CAUTION', 'NOTE', 'DANGER'] as const).forEach((t) => {
      expect(text).toContain(`${SAFETY_ALERT_DEFS[t].label} ${flat(SAFETY_ALERT_DEFS[t].definition)}`);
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
    // Compared as ASCII: the writer maps dashes and quotes and prints other non-WinAnsi characters as spaces.
    const ascii = (s: string) => flat(s.replace(/[\u2013\u2014\u2212]/g, '-').replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/\u2026/g, '...').replace(/[^\x20-\x7e]/g, ' '));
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
