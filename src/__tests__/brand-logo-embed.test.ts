import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { emptyCover, defaultRevisionRows, pageHeaderHtml, renderCoverPageHtml } from '@/lib/om-front-matter';
import { emptySectionOverrides } from '@/lib/om-section-overrides';
import { getOmTemplate } from '@/lib/om-template';
import { normalizeContext } from '@/lib/om-builder-model';
import { brandLogoDataUrl } from '@/lib/brand-logos';
import { FTX_LOGO_DATA } from '@/lib/ftx-logo-data';
import { WET_LOGO_DATA } from '@/lib/wet-logo-data';
import { MCI_LOGO_PNG_DATA } from '@/lib/mci-logo-png-data';

const PNG = 'data:image/png;base64,';
const logoSrcs = (html: string) =>
  [...html.matchAll(/<img\s+src="([^"]*)"\s+alt="Logo"/g)].map((m) => m[1]);

const books = [
  ['PS', { psTemplateId: 'ps-go-by' }],
  ['TRT', { wetTemplateId: 'plh-goby' }],
  ['CP', {}],
] as const;

describe('brand logos are embedded', () => {
  it('the embedded modules match public/branding byte for byte', () => {
    const b64 = (f: string) => PNG + readFileSync(join(process.cwd(), 'public/branding', f)).toString('base64');
    expect(FTX_LOGO_DATA).toBe(b64('MCI_FLOWTRONEX_Primary_Logo.png'));
    expect(WET_LOGO_DATA).toBe(b64('WET_Primary_Logo.png'));
    expect(MCI_LOGO_PNG_DATA).toBe(b64('MCI_Primary_Red_Logo.png'));
  });

  it('PS, TRT, CP and unknown divisions use PNG data URLs (FB keeps its SVG wordmark)', () => {
    for (const pt of ['PS', 'TRT', 'CP', 'ENG', '']) expect(brandLogoDataUrl(pt).startsWith(PNG)).toBe(true);
    expect(brandLogoDataUrl('FB').startsWith('data:image/svg+xml')).toBe(true);
  });

  it.each(books)('%s: every cover and header logo is a PNG data URL and no /branding/ path remains', (pt, extra) => {
    const ctx = normalizeContext({ documentNumber: `MCI-${pt}-9999997-E2E-OMM-REV0`, projectType: pt, docType: 'OMM', ...extra })!;
    const cover = renderCoverPageHtml(ctx, emptyCover());
    const header = pageHeaderHtml(pt, ctx.documentNumber);
    expect(logoSrcs(cover)).toHaveLength(1);
    expect(logoSrcs(header)).toHaveLength(1);
    const tpl = getOmTemplate(pt, { ...extra, documentNumber: ctx.documentNumber });
    const html = buildOmDocumentHtml({
      ctx,
      cover: emptyCover(),
      revisionRows: defaultRevisionRows(ctx),
      fields: {},
      fixed: tpl.fixed,
      customSections: {},
      mediaMap: {},
      sectionOverrides: emptySectionOverrides(),
    });
    const srcs = logoSrcs(html);
    expect(srcs.length).toBeGreaterThanOrEqual(2);
    for (const src of [...srcs, ...logoSrcs(cover), ...logoSrcs(header)]) expect(src.startsWith(PNG)).toBe(true);
    expect(html).not.toContain('/branding/');
  });
});
