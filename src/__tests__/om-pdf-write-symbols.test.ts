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
const DRAWN = ['\u2190', '\u2193', '\u2191', '\u2192', '\u2197', '\u2198', '\u2713'];
const WINANSI = ['\u00B0', '\u00B5', '\u00A9', '\u2122'];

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
// writeOmPdfBytes output on main f355daa (before this change), fake clock 2026-10-19T12:00Z, title 'T'.
const MAIN: Record<string, string> = {
  // Stock manuals are compared without the body text, text boxes and alerts the writer now also prints
  // (see om-pdf-write-text-content.test.ts); everything printed on main is still byte-identical.
  ps: '48492bf1548148120d96efde2c3095c4b40002fe9cc3a1a5d8ee9378f608e687',
  psHousing: '0e83adf1ae877cff17bba25c176089eb9be7565a2d35812fd68ac852acb02dda',
  psWtp: '48492bf1548148120d96efde2c3095c4b40002fe9cc3a1a5d8ee9378f608e687',
  trt: '1b63aec07745d9e6af1c7c068d2ebedbf7928520708c27a1a92f76a30afb3472',
  trtMmf: '26fbbac8668f1424eb616d352d1671688c1ea1de233d9809e72bfed38b61c0a0',
  ascii: 'f035b0ffe2d8ec26f7e0f7baa527abfa781fe68605528b9db417c75e0d463e24',
  punct: 'e822da695c366ab811acad8aec572211f0f7347c5e505774d55696f6e728f60e',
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
    const html = stockHtml(ctxs[k]);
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
    expect(loader).not.toHaveBeenCalled();
  });
});

describe('backup PDF writer: Symbol-menu characters print as themselves', () => {
  it('covers exactly the non-WinAnsi characters of the Symbol menu', () => {
    const menu = new Set(OM_SYMBOLS.flatMap((s) => Array.from(s.value)).filter((c) => c > '\u007e'));
    expect(new Set([...SYMBOL_FONT_CHARS, ...WINANSI])).toEqual(menu);
    expect([...SYMBOL_FONT_CHARS].sort()).toEqual([...DRAWN].sort());
  });

  it('keeps degree, micro, copyright and trademark in Helvetica (WinAnsi codes)', async () => {
    const loader = vi.fn(loadFont);
    const { fonts, text } = await inspect(await write('<p>0\u00B0C 5\u00B5m \u00A9 MCI\u2122</p>', loader));
    expect(loader).not.toHaveBeenCalled();
    expect(fonts.map((f) => f.base)).toEqual(['/Helvetica']);
    // "0°C 5µm © MCI™": WinAnsi B0, B5, A9, 99.
    expect(text).toContain('<30B0432035B56D20A9204D434999>');
  });

  it('draws arrows and the check mark with an embedded, subset symbol font; the rest stays Helvetica', async () => {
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
    expect(symRuns).toBe(10); // 7 in the paragraph, 2 in the table row, 1 in the heading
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
    const blank = await write(html.replace(/[\u2190\u2191\u2192\u2193\u2197\u2198\u2713]/g, ' '));
    expect(sha(failed)).toBe(sha(blank));
    expect(sha(missing)).toBe(sha(blank));
    expect(warn).toHaveBeenCalled();
  });
});
