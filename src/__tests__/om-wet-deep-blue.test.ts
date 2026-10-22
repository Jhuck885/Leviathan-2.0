// WET output: table header fills and teal text (major headings, level-1 TOC, links, cross-references,
// pack-note title) print in WET deep blue; teal stays only on the pack-note frame. Flowtronex keeps
// its own blue everywhere.
import { describe, it, expect } from 'vitest';
import {
  brandAccentColor,
  brandTableBlue,
  FTX_BRAND_BLUE,
  WET_BRAND_BLUE,
  WET_DEEP_BLUE,
} from '@/lib/brand-logos';
import { tableHeaderBlue, WET_TABLE_BLUE, FLOWTRONEX_TABLE_BLUE } from '@/lib/om-media';
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { buildPrintCss } from '@/lib/om-pdf-export';
import { emptyCover, defaultRevisionRows } from '@/lib/om-front-matter';
import { emptySectionOverrides } from '@/lib/om-section-overrides';
import { getOmTemplate } from '@/lib/om-template';

const WET = { documentNumber: 'MCI-TRT-9999997-OMM-REV0', projectType: 'TRT', docType: 'OMM' };
const FTX = { documentNumber: 'MCI-PS-9999997-OMM-REV0', projectType: 'PS', docType: 'OMM', psTemplateId: 'ps-go-by' };

function render(c: typeof WET | typeof FTX): string {
  const tpl = getOmTemplate(c.projectType, c as never);
  const first = tpl.fixed[0][0];
  const target = tpl.fixed[1][0];
  const fields = Object.fromEntries(tpl.fixed.map(([id]) => [id, 'Body ' + id]));
  // A body link and a cross-reference in body text, and a PDF pack (pack note) on the same section.
  fields[first] = `Body link [manual](https://example.com/body) and see {xref:${target}}.`;
  return buildOmDocumentHtml({
    ctx: c as never,
    cover: emptyCover(),
    revisionRows: defaultRevisionRows(c as never),
    fields,
    fixed: tpl.fixed,
    customSections: {},
    mediaMap: {
      [first]: {
        images: [],
        alerts: [],
        tables: [{ id: 't1', headers: ['Item', 'Value'], rows: [['A', '[link](https://example.com)']] }],
        pdfs: [{ id: 'p1', fileName: 'pack.pdf', dataUrl: 'data:application/pdf;base64,AAAA', byteSize: 3, pageCount: 2 }],
      },
    } as never,
    sectionOverrides: emptySectionOverrides(),
  });
}

const colorsOf = (html: string, re: RegExp) => [...new Set([...html.matchAll(re)].map((m) => m[1].toUpperCase()))];

// Colors read from the rendered HTML, so a change at any call site shows here (not via the constants).
const bodyLinkColors = (html: string) => colorsOf(html, /<a (?![^>]*class="om-xref")[^>]*href="https:\/\/example\.com\/body"[^>]*style="[^"]*color:(#[0-9A-Fa-f]{6})/g);
const xrefColors = (html: string) => colorsOf(html, /<a class="om-xref"[^>]*style="[^"]*color:(#[0-9A-Fa-f]{6})/g);
const packFrameColors = (html: string) => colorsOf(html, /<div class="om-pdf-pack-note" style="[^"]*border:1px solid (#[0-9A-Fa-f]{6})/g);
const packTitleColors = (html: string) =>
  colorsOf(html, /<div class="om-pdf-pack-note"[^>]*><p style="[^"]*color:(#[0-9A-Fa-f]{6});">Attached PDF pack/g);

describe('WET deep blue', () => {
  it('names one WET deep blue and keeps the teal as the WET accent', () => {
    expect(WET_DEEP_BLUE).toBe('#1F58A5');
    expect(WET_BRAND_BLUE).toBe('#17B0E6');
    expect(brandTableBlue('TRT')).toBe(WET_DEEP_BLUE);
    expect(tableHeaderBlue('TRT')).toBe(WET_DEEP_BLUE);
    expect(WET_TABLE_BLUE).toBe(WET_DEEP_BLUE);
    expect(brandAccentColor('TRT')).toBe(WET_BRAND_BLUE);
  });

  it('leaves Flowtronex on its own blue', () => {
    expect(brandTableBlue('PS')).toBe(FTX_BRAND_BLUE);
    expect(tableHeaderBlue('PS')).toBe(FLOWTRONEX_TABLE_BLUE);
    expect(brandAccentColor('PS')).toBe(FTX_BRAND_BLUE);
    expect(FTX_BRAND_BLUE).toBe('#00468B');
  });

  it('prints WET table headers and level-1 TOC entries in deep blue, teal only on the pack frame', () => {
    const html = render(WET);
    expect(colorsOf(html, /<th[^>]*background:(#[0-9A-Fa-f]{6})/g)).toEqual([WET_DEEP_BLUE]);
    expect(colorsOf(html, /class="toc-line l1"[^>]*color:(#[0-9A-Fa-f]{6})/g)).toEqual([WET_DEEP_BLUE]);
    // Level 1 headings print in WET teal #14B1E7 (om-wet-heading-rules.test.ts).
    expect(colorsOf(html, /<strong style="color:(#[0-9A-Fa-f]{6});">Section \d+(?:\.0)? /g)).toEqual(['#14B1E7']);
    // Teal is left only on the pack-note frame.
    expect(html.toUpperCase().split(WET_BRAND_BLUE).length - 1).toBe(1);
    const css = buildPrintCss(brandTableBlue('TRT'));
    expect(css).toContain(`background-color: ${WET_DEEP_BLUE} !important`);
    expect(css).toContain(`.toc-line.l1, .toc-line.l1 span { color: ${WET_DEEP_BLUE} !important; }`);
    expect(css.toUpperCase()).not.toContain(WET_BRAND_BLUE);
  });

  it('prints WET body links and cross-references in deep blue', () => {
    const html = render(WET);
    expect(bodyLinkColors(html)).toEqual(['#1F58A5']);
    expect(xrefColors(html)).toEqual(['#1F58A5']);
  });

  it('prints the WET pack-note title in deep blue and keeps its frame teal', () => {
    const html = render(WET);
    expect(packTitleColors(html)).toEqual(['#1F58A5']);
    expect(packFrameColors(html)).toEqual(['#17B0E6']);
  });

  it('prints Flowtronex table headers, headings and TOC in the Flowtronex blue', () => {
    const html = render(FTX);
    expect(colorsOf(html, /<th[^>]*background:(#[0-9A-Fa-f]{6})/g)).toEqual([FTX_BRAND_BLUE]);
    expect(colorsOf(html, /class="toc-line l1"[^>]*color:(#[0-9A-Fa-f]{6})/g)).toEqual([FTX_BRAND_BLUE]);
    expect(colorsOf(html, /<strong style="color:(#[0-9A-Fa-f]{6});">Section \d+(?:\.0)? /g)).toEqual([FTX_BRAND_BLUE]);
    expect(bodyLinkColors(html)).toEqual([FTX_BRAND_BLUE]);
    expect(xrefColors(html)).toEqual([FTX_BRAND_BLUE]);
    expect(packTitleColors(html)).toEqual([FTX_BRAND_BLUE]);
    expect(packFrameColors(html)).toEqual([FTX_BRAND_BLUE]);
    expect(html.toUpperCase()).not.toContain(WET_DEEP_BLUE);
    expect(buildPrintCss(brandTableBlue('PS'))).toContain(`background-color: ${FTX_BRAND_BLUE} !important`);
  });
});
