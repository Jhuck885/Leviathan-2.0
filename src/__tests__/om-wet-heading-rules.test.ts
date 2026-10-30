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

// sha256 of main 0a7d02a's output for the same inputs (print CSS, running header, document HTML, text PDF).
const MAIN: Record<'ftx' | 'mci' | 'floboy', Record<'css' | 'header' | 'html' | 'pdf', string>> = {
  ftx: {
    css: 'c4c35cadcc57d19f0a6b55d93cee5cb8ddfbaef66b00403f9929cf8ea52c0076',
    header: 'ebcee828acbcdcc686d3b5414367e43b403c4c3025c8fa09674946b003cc7f9b',
    // Revision page now prints its tables like any other table; stubbing that page on main and this branch gives identical hashes, so nothing else changed.
    html: '3ffa1dcb4efc9237b21f0d82abd8f85304e2e261b9833a410bb66ae59394283f',
    pdf: 'ef9eb245802fc3e2548e37c53627158064ca28120ecb8681f591ec2ed7f9150b',
  },
  mci: {
    css: '5c596795341ada2c3b5f1ecad824f779f39160972d9d29d20faaf850a4aaf691',
    header: 'ec98916ea70c5d050e43df3c0ebb6534e67a3805f4b274e8d5ff78398da19ea6',
    html: '91aa0de4ccedffee024c64985007db35642dd667d474f356b343e9c2c062d4d6', // always-emit empty fixed headings
    pdf: 'e216177840112381e02bb1ba3fc49d0f320b4c45d5225494f290e3001adfbdcc',
  },
  floboy: {
    // Rebased 2026-10-28: FloBoy print accents → FTX_BRAND_BLUE; primary PNG logo (VERT).
    // css/pdf unchanged; header/html moved with logo path.
    css: 'c4c35cadcc57d19f0a6b55d93cee5cb8ddfbaef66b00403f9929cf8ea52c0076',
    header: '4171796624b14fea83435001602c094ce02309d6bb43366667469a8e929a938f',
    html: 'db3c5581eed0bc1783ef4d33ae58f87385d2ffb487b406fe50be9cd6db5d24e4', // always-emit empty fixed headings
    pdf: 'd64fd90248b8c5878f1ef58eb0c2706564951ba7d2ecd03e9fe965a39a73a320',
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
    expect(d.every((x) => near(x.rgb, GREY) || near(x.rgb, rgbOf(WET_HEADING_TEAL)) || near(x.rgb, rgbOf(WET_DEEP_BLUE)) || !x.s)).toBe(true);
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
