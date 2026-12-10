// @vitest-environment jsdom
// WET (TRT) books: level 1 headings print in WET teal #14B1E7, and the running header rule, now also drawn
// as a footer rule, keeps its 1px width in #B1B3B3. Links, table headers and level 1
// TOC lines keep WET deep blue. Flowtronex, MCI and FloBoy output is byte-identical to main.
import { createHash } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PDFArray, PDFDocument, PDFName, PDFRawStream, decodePDFRawStream } from 'pdf-lib';

const saved = vi.hoisted(() => ({ bytes: [] as Uint8Array[] }));
vi.mock('@/lib/om-pdf-write', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/om-pdf-write')>()),
  downloadPdfBytes: vi.fn((bytes: Uint8Array) => saved.bytes.push(bytes)),
}));

import {
  brandHeadingColor,
  brandPageRule,
  brandTableBlue,
  FLOBOY_BRAND_BLUE,
  FTX_BRAND_BLUE,
  MCI_RED,
  WET_DEEP_BLUE,
  WET_HEADING_TEAL,
  WET_RULE_GRAY,
} from '@/lib/brand-logos';
import { writeOmPdfBytes } from '@/lib/om-pdf-write';
import { buildPrintCss, exportOmPdf } from '@/lib/om-pdf-export';
import { paintLevel1BrandBlue } from '@/lib/om-level1-color';
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { emptyCover, defaultRevisionRows, pageHeaderHtml } from '@/lib/om-front-matter';
import { emptySectionOverrides } from '@/lib/om-section-overrides';
import { getOmTemplate } from '@/lib/om-template';
import { initialOmFields, initialOmMedia } from '@/lib/om-defaults';
import { atRevisionDate } from './fixtures/revision-date';
import { asMainWetStyle } from './fixtures/wet-main-colors';

const BOOKS = {
  wet: { documentNumber: 'MCI-TRT-9999997-OMM-REV0', projectType: 'TRT', projectNumber: '9999997', docType: 'OMM', wetTemplateId: 'plh-goby' },
  ftx: { documentNumber: 'MCI-PS-9999997-OMM-REV0', projectType: 'PS', projectNumber: '9999997', docType: 'OMM', psTemplateId: 'ps-go-by' },
  mci: { documentNumber: 'MCI-CP-9999997-OMM-REV0', projectType: 'CP', projectNumber: '9999997', docType: 'OMM' },
  floboy: { documentNumber: 'MCI-FB-9999997-OMM-REV0', projectType: 'FB', projectNumber: '9999997', docType: 'OMM' },
};
type Book = (typeof BOOKS)[keyof typeof BOOKS];
const sha = (b: string | Uint8Array) => createHash('sha256').update(b).digest('hex');

/** The stock book, with a body link and a cross-reference in the first section. */
function docHtml(c: Book): string {
  const tpl = getOmTemplate(c.projectType, c as never);
  const fields = initialOmFields(c as never);
  fields[tpl.fixed[0][0]] = `Body link [manual](https://example.com/body) and see {xref:${tpl.fixed[1][0]}} here.`;
  return atRevisionDate(() =>
    buildOmDocumentHtml({
      ctx: c as never,
      cover: emptyCover(),
      revisionRows: defaultRevisionRows(c as never),
      fields,
      fixed: tpl.fixed,
      customSections: {},
      mediaMap: initialOmMedia(
        c.projectType,
        null,
        false,
        (c as { psTemplateId?: string }).psTemplateId,
        (c as { wetTemplateId?: string }).wetTemplateId,
        c.docType,
        c.documentNumber
      ),
      sectionOverrides: emptySectionOverrides(),
    })
  );
}

/** The backup text PDF exportOmPdf saves when the print window is blocked. */
async function textPdfOf(c: Book, html = docHtml(c)): Promise<Uint8Array> {
  saved.bytes = [];
  vi.stubGlobal('window', { open: () => null, location: { origin: 'https://example.test' } });
  await expect(exportOmPdf(html, 'x.pdf', undefined, c.projectType, undefined)).rejects.toThrow(/Pop-up blocked/);
  vi.unstubAllGlobals();
  expect(saved.bytes).toHaveLength(1);
  return saved.bytes[0];
}

/** Each drawn string with the fill colour it was drawn in. */
async function drawn(bytes: Uint8Array) {
  const pdf = await PDFDocument.load(bytes);
  const out: { s: string; rgb: number[] }[] = [];
  pdf.getPages().forEach((page) => {
    const contents = page.node.Contents();
    const refs = contents instanceof PDFArray ? contents.asArray() : [page.node.get(PDFName.of('Contents'))];
    refs.forEach((r) => {
      const ops = Buffer.from(decodePDFRawStream(pdf.context.lookup(r) as PDFRawStream).decode()).toString('latin1');
      let rgb: number[] = [];
      for (const m of ops.matchAll(/([\d.]+) ([\d.]+) ([\d.]+) rg|<([0-9A-Fa-f]*)> Tj/g)) {
        if (m[4] === undefined) rgb = [Number(m[1]), Number(m[2]), Number(m[3])];
        else out.push({ s: Buffer.from(m[4], 'hex').toString('latin1').trim(), rgb });
      }
    });
  });
  return out;
}
const rgbOf = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
const near = (a: number[], b: number[]) => a.length === 3 && a.every((v, i) => Math.abs(v - b[i]) < 0.002);
const GREY = [0.07, 0.07, 0.07];
const colorsOf = (html: string, re: RegExp) => [...new Set([...html.matchAll(re)].map((m) => m[1].toUpperCase()))];
const headingColors = (html: string) => colorsOf(html, /<strong style="color:(#[0-9A-Fa-f]{6});">Section \d+(?:\.0)? /g);
const h2Colors = (html: string) => colorsOf(html, /<h2 [^>]*class="om-major-heading" style="[^"]*color:(#[0-9A-Fa-f]{6})/g);

// sha256 of print CSS, running header, document HTML, text PDF. Rebaselined for header doc-number 11 pt; text PDF unchanged.
// Re-baselined 2026-12-04 for the legend (DANGER, WARNING, CAUTION, NOTE) and VERT's new default definitions; with the old legend defaults the earlier hashes return.
const MAIN: Record<'ftx' | 'mci' | 'floboy', Record<'css' | 'header' | 'html' | 'pdf', string>> = {
  ftx: {
    css: '0b8f44e669b4f88f268992945d19f1b7d448b78b45f30403a128e978ff2b76dc',
    header: '524f4a628867dea371013ec3446fa500d79bdc742c1ae65173ef499341dd64dc',
    // Rebaselined for OM_BODY_TYPO body 13px (+2 from 11).
    html: '20a94a352f023794e2865f54795ec4d5e3820944f528840815a3b4807d9bd059',
    pdf: '09efbdb23431b2674026473c566e2fb10904ce3c53a6fe90eabac6bc322490e4',
  },
  mci: {
    css: 'bdfcc61838d9c2ca23eea87b79e3ba0a52ec6933191c91f874f480152f2f44ce',
    header: '5df5c96e0d43371356efbddc43bd63d714a3e47807a41fce651d8aa764e38b6a',
    html: 'd3fe5bf0183d3c1f67d15c677fdb1f2069f6564e68c4b503542fce68947c0959', // OM_BODY_TYPO body 13px
    pdf: '41b9b31908fdbbe791d79d451c01b2fb6ba8f492e97b0674d9d26f060fc784ae',
  },
  floboy: {
    // Rebaselined for OM_BODY_TYPO body 13px (+2 from 11). FloBoy accents/logo unchanged.
    css: '0b8f44e669b4f88f268992945d19f1b7d448b78b45f30403a128e978ff2b76dc',
    header: 'b91ae26d9143281fd8e9271ac6373ac0295ddc8b2a513c842868eea709184a36',
    html: '29dcf24aeaad89a5661b98a9e989176e4faccf7f9c5b488cbe344d2fbf1a1141',
    pdf: '8c21f742de9ec4615588d9bd85a09788af79aa59fa3d8f00b1b899b6c639adf1',
  },
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-10-21T12:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('WET level 1 heading teal and page rules', () => {
  it('names the WET heading teal and rule gray; only WET changes', () => {
    expect(WET_HEADING_TEAL).toBe('#14B1E7');
    expect(rgbOf(WET_HEADING_TEAL).map((v) => Math.round(v * 255))).toEqual([20, 177, 231]);
    expect(WET_RULE_GRAY).toBe('#B1B3B3');
    expect(rgbOf(WET_RULE_GRAY).map((v) => Math.round(v * 255))).toEqual([177, 179, 179]);
    expect(brandHeadingColor('TRT')).toBe(WET_HEADING_TEAL);
    expect(brandPageRule('TRT')).toBe('1px solid #B1B3B3');
    expect(brandTableBlue('TRT')).toBe(WET_DEEP_BLUE);
    expect([brandHeadingColor('PS'), brandHeadingColor('CP'), brandHeadingColor('FB'), brandHeadingColor('')]).toEqual([
      FTX_BRAND_BLUE,
      MCI_RED,
      FLOBOY_BRAND_BLUE,
      MCI_RED,
    ]);
    ['PS', 'CP', 'FB', ''].forEach((t) => expect(brandPageRule(t)).toBe('1px solid #ccc'));
  });

  it('WET preview: level 1 headings in teal; TOC, links and table headers stay deep blue; header rule 1px #B1B3B3', () => {
    const html = docHtml(BOOKS.wet);
    expect(headingColors(html)).toEqual([WET_HEADING_TEAL]);
    expect(h2Colors(html)).toEqual([WET_HEADING_TEAL]);
    expect(colorsOf(html, /class="toc-line l1"[^>]*color:(#[0-9A-Fa-f]{6})/g)).toEqual([WET_DEEP_BLUE]);
    expect(colorsOf(html, /<th[^>]*background:(#[0-9A-Fa-f]{6})/g)).toEqual([WET_DEEP_BLUE]);
    expect(colorsOf(html, /<a [^>]*href="https:\/\/example\.com\/body"[^>]*style="[^"]*color:(#[0-9A-Fa-f]{6})/g)).toEqual([WET_DEEP_BLUE]);
    expect(colorsOf(html, /<a class="om-xref"[^>]*style="[^"]*color:(#[0-9A-Fa-f]{6})/g)).toEqual([WET_DEEP_BLUE]);
    // Teal only on level 1 headings (h2 and its label).
    const teal = html.toUpperCase().split(WET_HEADING_TEAL).length - 1;
    expect(teal).toBe(2 * (html.match(/class="om-major-heading"/g) || []).length);
    const header = pageHeaderHtml('TRT', BOOKS.wet.documentNumber);
    expect(header).toContain('border-bottom:1px solid #B1B3B3;');
    expect(html).not.toContain('1px solid #ccc');
  });

  it('WET print CSS: teal headings, 1px #B1B3B3 header rules and a matching footer rule off the cover', () => {
    const css = buildPrintCss(brandTableBlue('TRT'), 'TRT');
    expect(css).toContain('h2.om-major-heading, .om-major-heading, h2.om-major-heading strong, .om-major-heading strong { color: #14B1E7 !important; }');
    expect(css.match(/border-bottom: 1px solid #B1B3B3 !important/g)).toHaveLength(2);
    expect(css).not.toContain('1px solid #ccc');
    expect(css).toContain("@page { @bottom-center { content: ''; width: 100%; vertical-align: top; border-top: 1px solid #B1B3B3; } }");
    expect(css).toContain('@page :first { @bottom-center { content: none; } }');
    // The teal override comes after the deep-blue heading rules, so it wins; TOC, links, table headers stay deep blue.
    expect(css.lastIndexOf('#14B1E7')).toBeGreaterThan(css.lastIndexOf(`.toc-line.l1, .toc-line.l1 span { color: ${WET_DEEP_BLUE} !important; }`));
    expect(css).toContain(`.toc-line.l1, .toc-line.l1 span { color: ${WET_DEEP_BLUE} !important; }`);
    expect(css).toContain(`background-color: ${WET_DEEP_BLUE} !important`);
    expect(css).toContain(`a, a.om-link { color: ${WET_DEEP_BLUE}; text-decoration: underline; font-weight: 700; }`);
    // Everything else is the CSS without the WET extras.
    expect(asMainWetStyle(css)).toBe(buildPrintCss(brandTableBlue('TRT')));
  });

  it('print paint: level 1 headings take the heading colour, level 1 TOC lines keep the brand blue', () => {
    const doc = new DOMParser().parseFromString(docHtml(BOOKS.wet), 'text/html');
    paintLevel1BrandBlue(doc, WET_DEEP_BLUE, WET_HEADING_TEAL);
    const majors = Array.from(doc.querySelectorAll<HTMLElement>('h2.om-major-heading, h2.om-major-heading strong'));
    expect(majors.length).toBeGreaterThan(4);
    majors.forEach((el) => expect(el.style.getPropertyValue('color').replace(/\s/g, '')).toMatch(/^(#14b1e7|rgb\(20,177,231\))$/i));
    const toc = Array.from(doc.querySelectorAll<HTMLElement>('.toc-line.l1'));
    expect(toc.length).toBeGreaterThan(4);
    toc.forEach((el) => expect(el.style.getPropertyValue('color').replace(/\s/g, '')).toMatch(/^(#1f58a5|rgb\(31,88,165\))$/i));
    // Without a heading colour it paints both in the brand blue, as before.
    const again = new DOMParser().parseFromString(docHtml(BOOKS.ftx), 'text/html');
    const ref = new DOMParser().parseFromString(docHtml(BOOKS.ftx), 'text/html');
    paintLevel1BrandBlue(again, FTX_BRAND_BLUE, brandHeadingColor('PS'));
    paintLevel1BrandBlue(ref, FTX_BRAND_BLUE);
    expect(again.body.innerHTML).toBe(ref.body.innerHTML);
  });

  it('WET text PDF: level 1 headings drawn in teal, links deep blue, everything else in the text grey; nothing moves', async () => {
    const html = docHtml(BOOKS.wet);
    const d = await drawn(await textPdfOf(BOOKS.wet, html));
    const titles = Array.from(new DOMParser().parseFromString(html, 'text/html').querySelectorAll('h2.om-major-heading')).map((h) =>
      (h.textContent || '').replace(/\s+/g, ' ').trim()
    );
    expect(titles.length).toBeGreaterThan(4);
    const teal = d.filter((x) => near(x.rgb, rgbOf(WET_HEADING_TEAL)));
    expect(teal.length).toBeGreaterThanOrEqual(titles.length);
    teal.forEach((x) => expect(x.s.startsWith('Section ') || titles.some((t) => t.includes(x.s)), x.s).toBe(true));
    titles.forEach((t) => expect(teal.some((x) => t.startsWith(x.s)), t).toBe(true));
    expect(d.filter((x) => near(x.rgb, rgbOf(WET_DEEP_BLUE))).map((x) => x.s)).toContain('manual');
    const PANEL_WORDS = new Set(['DANGER', 'WARNING', 'CAUTION', 'NOTE']);
    const whiteOrBlack = (x: { rgb: number[] }) => near(x.rgb, rgbOf('#FFFFFF')) || near(x.rgb, rgbOf('#000000'));
    const z535PanelFill = (x: { rgb: number[] }) =>
      near(x.rgb, rgbOf('#C8102E')) ||
      near(x.rgb, rgbOf('#FF8200')) ||
      near(x.rgb, rgbOf('#FFD100')) ||
      near(x.rgb, rgbOf('#0072CE'));
    // Body text stays grey; level 1 headings teal; links deep blue.
    // White/black (and the Z535 panel fills) are accepted only as panel ink, not on other text.
    expect(
      d.every(
        (x) =>
          !x.s ||
          near(x.rgb, GREY) ||
          near(x.rgb, rgbOf(WET_HEADING_TEAL)) ||
          near(x.rgb, rgbOf(WET_DEEP_BLUE)) ||
          (PANEL_WORDS.has(x.s) && (whiteOrBlack(x) || z535PanelFill(x)))
      )
    ).toBe(true);
    // Same pages and words as the writer without a heading colour: only the fill of heading lines differs.
    const plain = await writeOmPdfBytes(html, 'x', { linkColor: WET_DEEP_BLUE });
    const strip = (b: Uint8Array) => drawn(b).then((r) => r.map((x) => x.s));
    expect(await strip(await textPdfOf(BOOKS.wet, html))).toEqual(await strip(plain));
  });

  for (const k of ['ftx', 'mci', 'floboy'] as const) {
    it(`${k}: print CSS, running header, document HTML and text PDF are byte-identical to main`, async () => {
      const c = BOOKS[k];
      const html = docHtml(c);
      expect(sha(buildPrintCss(brandTableBlue(c.projectType), c.projectType))).toBe(MAIN[k].css);
      expect(buildPrintCss(brandTableBlue(c.projectType), c.projectType)).toBe(buildPrintCss(brandTableBlue(c.projectType)));
      expect(sha(pageHeaderHtml(c.projectType, c.documentNumber))).toBe(MAIN[k].header);
      expect(sha(html)).toBe(MAIN[k].html);
      expect(sha(await textPdfOf(c, html))).toBe(MAIN[k].pdf);
      expect(html.toUpperCase()).not.toContain(WET_HEADING_TEAL);
      expect(html.toUpperCase()).not.toContain(WET_RULE_GRAY);
    });
  }


});
