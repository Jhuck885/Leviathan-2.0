// WET output: table header fills and teal text (major headings, level-1 TOC, links) print in WET deep
// blue; teal stays only as a non-text accent. Flowtronex keeps its own blue everywhere.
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
  const fields = Object.fromEntries(tpl.fixed.map(([id]) => [id, 'Body ' + id]));
  return buildOmDocumentHtml({
    ctx: c as never,
    cover: emptyCover(),
    revisionRows: defaultRevisionRows(c as never),
    fields,
    fixed: tpl.fixed,
    customSections: {},
    mediaMap: {
      [first]: { images: [], alerts: [], tables: [{ id: 't1', headers: ['Item', 'Value'], rows: [['A', '[link](https://example.com)']] }] },
    } as never,
    sectionOverrides: emptySectionOverrides(),
  });
}

const colorsOf = (html: string, re: RegExp) => [...new Set([...html.matchAll(re)].map((m) => m[1].toUpperCase()))];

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

  it('prints WET table headers, major headings and level-1 TOC entries in deep blue, never teal', () => {
    const html = render(WET);
    expect(colorsOf(html, /<th[^>]*background:(#[0-9A-Fa-f]{6})/g)).toEqual([WET_DEEP_BLUE]);
    expect(colorsOf(html, /class="toc-line l1"[^>]*color:(#[0-9A-Fa-f]{6})/g)).toEqual([WET_DEEP_BLUE]);
    expect(colorsOf(html, /<strong style="color:(#[0-9A-Fa-f]{6});">Section \d+(?:\.0)? /g)).toEqual([WET_DEEP_BLUE]);
    expect(html.toUpperCase()).not.toContain(WET_BRAND_BLUE);
    const css = buildPrintCss(brandTableBlue('TRT'));
    expect(css).toContain(`background-color: ${WET_DEEP_BLUE} !important`);
    expect(css).toContain(`.toc-line.l1, .toc-line.l1 span { color: ${WET_DEEP_BLUE} !important; }`);
    expect(css.toUpperCase()).not.toContain(WET_BRAND_BLUE);
  });

  it('prints Flowtronex table headers, headings and TOC in the Flowtronex blue', () => {
    const html = render(FTX);
    expect(colorsOf(html, /<th[^>]*background:(#[0-9A-Fa-f]{6})/g)).toEqual([FTX_BRAND_BLUE]);
    expect(colorsOf(html, /class="toc-line l1"[^>]*color:(#[0-9A-Fa-f]{6})/g)).toEqual([FTX_BRAND_BLUE]);
    expect(colorsOf(html, /<strong style="color:(#[0-9A-Fa-f]{6});">Section \d+(?:\.0)? /g)).toEqual([FTX_BRAND_BLUE]);
    expect(html.toUpperCase()).not.toContain(WET_DEEP_BLUE);
    expect(buildPrintCss(brandTableBlue('PS'))).toContain(`background-color: ${FTX_BRAND_BLUE} !important`);
  });
});
