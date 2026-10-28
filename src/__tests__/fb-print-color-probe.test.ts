import { createHash } from 'crypto';
import { mkdirSync, writeFileSync } from 'fs';
import { describe, expect, it } from 'vitest';
import {
  brandHeadingColor,
  brandLogoDataUrl,
  brandTableBlue,
  FLOBOY_BRAND_BLUE,
  FTX_BRAND_BLUE,
} from '@/lib/brand-logos';
import { buildPrintCss } from '@/lib/om-pdf-export';
import { pageHeaderHtml, renderCoverPageHtml, emptyCover, defaultRevisionRows } from '@/lib/om-front-matter';
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { getOmTemplate } from '@/lib/om-template';
import { emptySectionOverrides } from '@/lib/om-section-overrides';
import { initialOmFields, initialOmMedia } from '@/lib/om-defaults';

const OUT = '/workspace/lev2-floboy/shots/cortex';
const BOOK = {
  documentNumber: 'FP-CTX-9999997-OMM-REV0.1',
  projectType: 'FB',
  projectNumber: '9999997',
  docType: 'OMM',
  client: 'Cortex Walk',
  description: 'FloBoy Cortex',
} as const;

describe('FB print colour probe (designer rev2.2)', () => {
  it('FB uses FTX_BRAND_BLUE; dumps cover/header/document; no #2E7D32', () => {
    mkdirSync(OUT, { recursive: true });
    expect(FTX_BRAND_BLUE).toBe('#00468B');
    expect(brandTableBlue('FB')).toBe(FTX_BRAND_BLUE);
    expect(brandHeadingColor('FB')).toBe(FTX_BRAND_BLUE);
    expect(FLOBOY_BRAND_BLUE).toBe(FTX_BRAND_BLUE);

    const css = buildPrintCss(brandTableBlue('FB'), 'FB');
    const header = pageHeaderHtml('FB', BOOK.documentNumber);
    const cover = renderCoverPageHtml(
      {
        documentNumber: BOOK.documentNumber,
        projectType: 'FB',
        projectNumber: BOOK.projectNumber,
        client: BOOK.client,
        description: BOOK.description,
        docType: 'OMM',
      },
      emptyCover()
    );
    const tpl = getOmTemplate('FB', BOOK as never);
    const fields = initialOmFields(BOOK as never);
    const html = buildOmDocumentHtml({
      ctx: BOOK as never,
      cover: emptyCover(),
      revisionRows: defaultRevisionRows(BOOK as never),
      fields,
      fixed: tpl.fixed,
      customSections: {},
      mediaMap: initialOmMedia('FB', null, false, undefined, undefined, 'OMM', BOOK.documentNumber),
      sectionOverrides: emptySectionOverrides(),
    });

    writeFileSync(`${OUT}/print.css`, css);
    writeFileSync(`${OUT}/header.html`, header);
    writeFileSync(`${OUT}/cover.html`, cover);
    writeFileSync(`${OUT}/document.html`, html);
    writeFileSync(
      `${OUT}/print-color-probe.json`,
      JSON.stringify(
        {
          brandTableBlue: brandTableBlue('FB'),
          brandHeadingColor: brandHeadingColor('FB'),
          cssSha: createHash('sha256').update(css).digest('hex'),
          headerSha: createHash('sha256').update(header).digest('hex'),
          htmlSha: createHash('sha256').update(html).digest('hex'),
          cssHasFtx: css.includes(FTX_BRAND_BLUE),
          htmlHasFtx: html.toUpperCase().includes('00468B'),
          anyGreen: /#2E7D32/i.test(css + header + cover + html),
          coverLine: /FP-CTX-9999997-OMM/.test(cover),
        },
        null,
        2
      )
    );

    expect(css).toContain(FTX_BRAND_BLUE);
    expect(html.toUpperCase()).toContain('00468B');
    expect(css + header + cover + html).not.toMatch(/#2E7D32/i);
    expect(cover).toMatch(/FP-CTX-9999997-OMM/);
    expect(decodeURIComponent(brandLogoDataUrl('FB'))).toContain(FTX_BRAND_BLUE);
    expect(decodeURIComponent(brandLogoDataUrl('FB'))).not.toContain('#2E7D32');
  });
});
