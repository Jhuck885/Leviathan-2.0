// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { PDFDict, PDFDocument, PDFName, PDFRawStream, PDFRef, decodePDFRawStream } from 'pdf-lib';
import { SYMBOL_FONT_CHARS, SYMBOL_FONT_URL, writeOmPdfBytes } from '@/lib/om-pdf-write';
import { OM_SYMBOLS } from '@/lib/om-symbols';
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { emptyCover, defaultRevisionRows } from '@/lib/om-front-matter';
import { atRevisionDate } from './fixtures/revision-date';
import { emptySectionOverrides } from '@/lib/om-section-overrides';
import { getOmTemplate } from '@/lib/om-template';
import { initialOmFields, initialOmMedia } from '@/lib/om-defaults';

const FONT = new Uint8Array(readFileSync('public' + SYMBOL_FONT_URL));
const loadFont = () => Promise.resolve(FONT);
const TYPED = ['\u2265', '\u2264', '\u03A9'];
const DRAWN = ['\u2190', '\u2193', '\u2191', '\u2192', '\u2197', '\u2198', '\u2713', '\u0394'];
const WINANSI = ['\u00B0', '\u00B5', '\u00A9', '\u2122', '\u00D8'];

type Ctx = Parameters<typeof buildOmDocumentHtml>[0]['ctx'];
const ctxs: Record<string, Ctx> = {
  ps: { documentNumber: 'MCI-PS-9999998-OMM-REV0', projectType: 'PS', docType: 'OMM', psTemplateId: 'ps-go-by' } as Ctx,
  psHousing: { documentNumber: 'MCI-PS-9999998-OMM-REV0', projectType: 'PS', docType: 'OMM', psTemplateId: 'ps-housing-unit' } as Ctx,
  psWtp: { documentNumber: 'MCI-PS-9999998-OMM-REV0', projectType: 'PS', docType: 'OMM', psTemplateId: 'ps-wtp' } as Ctx,
  trt: { documentNumber: 'MCI-TRT-9999998-OMM-REV0', projectType: 'TRT', docType: 'OMM', wetTemplateId: 'plh-goby' } as Ctx,
  trtMmf: { documentNumber: 'MCI-TRT-9999998-OMM-REV0', projectType: 'TRT', docType: 'OMM', wetTemplateId: 'mmf-filter-maint' } as Ctx,
};
const PLAIN: Record<string, string> = {
  ascii: '<h2 class="om-major-heading">1 Intro</h2><p>Pump 1 -> 2, &lt;tag&gt; &amp; "q" <a href="https://example.com/x">link</a></p><table><tr><td>A</td><td>B</td></tr></table>',
  punct: '<p>1\u20132\u20143\u22124 \u2018one\u2019 \u201ctwo\u201d wait\u2026 a\u00a0b caf\u00e9 \u2264 \u00bd \u03a9 \u21d2 \u2794 \u{1F600}</p>',
};
// writeOmPdfBytes output, fake clock 2026-10-19T12:00Z, title 'T'. Re-baselined from main f781dc6 for two
// intended changes only: TOC lines print a space between number and title ("1.0 Introduction"), and cp1252
// characters (– — ‘ ’ “ ” … é ½ ...) print as their WinAnsi codes instead of '-', quotes, '...' or a space.
// After undoing those two, the drawn words are identical to f781dc6 (see the PR's evidence). ascii is unchanged.
const MAIN: Record<string, string> = {
  // Stock manuals are compared without the body text, text boxes and alerts the writer now also prints
  // (see om-pdf-write-text-content.test.ts).
  // Table 5-1's caption and header row are no longer left at the foot of page 5: they start page 6 with the first row (same words).
  // Revision page now prints its tables like any other table; stubbing that page on main and this branch gives identical hashes, so nothing else changed.
  ps: '042b60f69832217ac3a0b2ed40ff8136d7c4291d2d7803fa1e5173c71257a1b6', // TOC + 6 –, 6 —, 2 ’
  // Table 5-1's 'PM PUMP FEEDBACK FAILURE' row no longer splits over pages 5 and 6: it starts page 6 (same words).
  psHousing: '82d08f2af8a39e198d2de05deaed9f5e4d96c5e0b75381f72a894c1d3b16e832', // TOC + 6 –, 6 —
  // Table 5-1's caption and header row are no longer left at the foot of page 5: they start page 6 with the first row (same words).
  psWtp: '042b60f69832217ac3a0b2ed40ff8136d7c4291d2d7803fa1e5173c71257a1b6', // same as ps
  // Table 5-1's caption is no longer left alone at the foot of page 4: it starts page 5 with the header and first row (same words).
  trt: 'fcfa4bb14a958e8da3c0187b0de7eab661dadf8b31ed23b3b714478077a26c5c', // TOC + 1 –
  trtMmf: '23f25d17aff2963efa366116acccfa3927e5d907df99e3d2b296b5556459d387', // TOC only
  ascii: 'e7e3826b8674c11ad41de1b0d6311ff1414c8597481c194a78f85606c6a04fa2', // unchanged
  punct: '8fc8e32a6f831a164cce331c3ec1d6b37e0ee0a529a002fdba32819c2980b865', // – — ‘ ’ “ ” … é ½ now printed; ≤ Ω drawn with the symbol font
};

const sha = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');

/** Stock HTML without the elements main did not print (outside table cells, which main printed per row). */
function mainPrintedOnly(html: string): string {
  const doc = new DOMParser().parseFromString(`<div id="root">${html}</div>`, 'text/html');
  doc.querySelectorAll('.om-indent, .om-hang, .om-blank, .om-safety-label, .om-safety-msg, .om-text-box').forEach((el) => {
    if (!el.parentElement?.closest('td,th')) el.remove();
  });
  return doc.getElementById('root')!.innerHTML;
}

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

async function write(html: string, loadSymbolFont: () => Promise<Uint8Array | null> = loadFont) {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-10-19T12:00:00Z'));
  try {
    return await writeOmPdfBytes(html, 'T', { loadSymbolFont });
  } finally {
    vi.useRealTimers();
  }
}

/** Fonts on page 1 and the decoded text of its content streams. */
async function inspect(bytes: Uint8Array) {
  const pdf = await PDFDocument.load(bytes);
  const page = pdf.getPages()[0];
  const fontDict = page.node.Resources()!.lookup(PDFName.of('Font'), PDFDict);
  const fonts = fontDict.keys().map((k) => {
    const f = fontDict.lookup(k, PDFDict);
    const base = String(f.get(PDFName.of('BaseFont')));
    return { key: String(k), base, composite: f.has(PDFName.of('DescendantFonts')) };
  });
  const contents = page.node.get(PDFName.of('Contents'));
  const refs = contents instanceof PDFRef ? [contents] : (pdf.context.lookup(contents) as unknown as { asArray(): PDFRef[] }).asArray();
  const text = refs
    .map((r) => Buffer.from(decodePDFRawStream(pdf.context.lookup(r) as PDFRawStream).decode()).toString('latin1'))
    .join('\n');
  return { fonts, text };
}

afterEach(() => vi.restoreAllMocks());

describe('backup PDF writer: output unchanged without Symbol-font characters', () => {
  it.each(Object.keys(ctxs))('%s stock manual', async (k) => {
    // Main printed the WET PM table's \u0394 as a space; it is now drawn, so compare with it blanked.
    const html = stockHtml(ctxs[k]).replace(/\u0394/g, ' ');
    expect(DRAWN.some((c) => html.includes(c))).toBe(false);
    const loader = vi.fn(loadFont);
    expect(sha(await write(mainPrintedOnly(html), loader))).toBe(MAIN[k]);
    // The full manual (degree signs in body text are WinAnsi) still never loads the symbol font.
    await write(html, loader);
    expect(loader).not.toHaveBeenCalled();
  });

  it.each(Object.keys(PLAIN))('%s text', async (k) => {
    const loader = vi.fn(loadFont);
    expect(sha(await write(PLAIN[k], loader))).toBe(MAIN[k]);
    expect(loader).toHaveBeenCalledTimes(k === 'punct' ? 1 : 0);
  });
});

describe('backup PDF writer: Symbol-menu characters print as themselves', () => {
  it('covers exactly the non-WinAnsi characters of the Symbol menu, plus typed ≥ ≤ Ω', () => {
    const menu = new Set(OM_SYMBOLS.flatMap((s) => Array.from(s.value)).filter((c) => c > '\u007e'));
    expect(new Set([...SYMBOL_FONT_CHARS, ...WINANSI])).toEqual(new Set([...menu, ...TYPED]));
    expect([...SYMBOL_FONT_CHARS].sort()).toEqual([...DRAWN, ...TYPED].sort());
  });

  it('keeps degree, micro, copyright and trademark in Helvetica (WinAnsi codes)', async () => {
    const loader = vi.fn(loadFont);
    const { fonts, text } = await inspect(await write('<p>0\u00B0C 5\u00B5m \u00A9 MCI\u2122</p>', loader));
    expect(loader).not.toHaveBeenCalled();
    expect(fonts.map((f) => f.base)).toEqual(['/Helvetica']);
    // "0°C 5µm © MCI™": WinAnsi B0, B5, A9, 99.
    expect(text).toContain('<30B0432035B56D20A9204D434999>');
  });

  it('draws arrows, the check mark and delta with an embedded, subset symbol font; the rest stays Helvetica', async () => {
    const loader = vi.fn(loadFont);
    const html = `<p>Flow ${DRAWN.join(' ')} at 0\u00B0C</p><table><tr><td>Valve \u2192 open</td><td>\u2713</td></tr></table><h3 class="om-sub-heading">Up \u2191</h3>`;
    const { fonts, text } = await inspect(await write(html, loader));
    expect(loader).toHaveBeenCalledTimes(1);
    const sym = fonts.find((f) => f.composite);
    expect(sym?.base).toBe('/OMSYMB+DejaVuSans');
    // pdf-lib adds a resource name per font switch; they point at three fonts.
    expect([...new Set(fonts.map((f) => f.base))].sort()).toEqual(['/Helvetica', '/Helvetica-Bold', '/OMSYMB+DejaVuSans']);
    // Plain parts are still drawn as Helvetica WinAnsi strings.
    expect(text).toContain('<466C6F7720>'); // "Flow "
    expect(text).toContain('<20617420305B>'.replace('305B', '30B043')); // " at 0°C"
    // Every symbol run uses the symbol font resource.
    const symKeys = fonts.filter((f) => f.composite).map((f) => f.key);
    const symRuns = symKeys.reduce((n, key) => n + text.split(`${key} `).length - 1, 0);
    expect(symRuns).toBe(11); // 8 in the paragraph, 2 in the table row, 1 in the heading
  });

  it('draws typed ≥ ≤ Ω with the symbol font instead of a blank', async () => {
    const loader = vi.fn(loadFont);
    const { fonts, text } = await inspect(await write('<p>Head \u2265 5 ft, \u2264 10 \u03A9</p>', loader));
    expect(loader).toHaveBeenCalledTimes(1);
    const symKeys = fonts.filter((f) => f.composite).map((f) => f.key);
    expect(symKeys.reduce((n, key) => n + text.split(`${key} `).length - 1, 0)).toBe(3);
  });

  it('embeds the font file only once per PDF and keeps link annotations', async () => {
    const bytes = await write('<p>A \u2192 <a href="https://example.com/a">link \u2197</a> B</p>');
    const pdf = await PDFDocument.load(bytes);
    const descriptors = pdf.context
      .enumerateIndirectObjects()
      .filter(([, o]) => o instanceof PDFDict && o.get(PDFName.of('Type')) === PDFName.of('FontDescriptor'));
    expect(descriptors).toHaveLength(1);
    expect((descriptors[0][1] as PDFDict).has(PDFName.of('FontFile2'))).toBe(true);
    // Subset: far smaller than the 757 KB source font.
    expect(bytes.length).toBeLessThan(60_000);
    expect(pdf.getPages()[0].node.Annots()?.size()).toBe(1);
  });

  it('prints the characters as spaces, as before, when the font cannot be loaded', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const html = `<p>Flow ${DRAWN.join(' ')} end</p>`;
    const failed = await write(html, () => Promise.reject(new Error('offline')));
    const missing = await write(html, () => Promise.resolve(null));
    const blank = await write(html.replace(/[\u2190\u2191\u2192\u2193\u2197\u2198\u2713\u0394]/g, ' '));
    expect(sha(failed)).toBe(sha(blank));
    expect(sha(missing)).toBe(sha(blank));
    expect(warn).toHaveBeenCalled();
  });
});
