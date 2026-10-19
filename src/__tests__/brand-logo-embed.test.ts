import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { emptyCover, defaultRevisionRows, pageHeaderHtml, renderCoverPageHtml } from '@/lib/om-front-matter';
import { emptySectionOverrides } from '@/lib/om-section-overrides';
import { getOmTemplate } from '@/lib/om-template';
import { normalizeContext } from '@/lib/om-builder-model';
import { brandLogoClass, brandLogoKey } from '@/lib/brand-logos';
import { BLANK_IMG_SRC, embedBrandLogos } from '@/lib/brand-logo-embed';
import { FTX_LOGO_DATA } from '@/lib/ftx-logo-data';
import { WET_LOGO_DATA } from '@/lib/wet-logo-data';
import { MCI_LOGO_PNG_DATA } from '@/lib/mci-logo-png-data';

const PNG = 'data:image/png;base64,';
const logoTags = (html: string) => [...html.matchAll(/<img\b[^>]*alt="Logo"[^>]*>/g)].map((m) => m[0]);
const count = (hay: string, needle: string) => hay.split(needle).length - 1;

const books = [
  ['PS', { psTemplateId: 'ps-go-by' }, 'ftx', FTX_LOGO_DATA],
  ['TRT', { wetTemplateId: 'plh-goby' }, 'wet', WET_LOGO_DATA],
  ['CP', {}, 'mci', MCI_LOGO_PNG_DATA],
] as const;

function exportSource(pt: string, extra: Record<string, string>) {
  const ctx = normalizeContext({ documentNumber: `MCI-${pt}-9999997-E2E-OMM-REV0`, projectType: pt, docType: 'OMM', ...extra })!;
  const tpl = getOmTemplate(pt, { ...extra, documentNumber: ctx.documentNumber });
  return {
    ctx,
    html: buildOmDocumentHtml({
      ctx,
      cover: emptyCover(),
      revisionRows: defaultRevisionRows(ctx),
      fields: {},
      fixed: tpl.fixed,
      customSections: {},
      mediaMap: {},
      sectionOverrides: emptySectionOverrides(),
    }),
  };
}

describe('brand logos', () => {
  it('the embedded modules match public/branding byte for byte', () => {
    const b64 = (f: string) => PNG + readFileSync(join(process.cwd(), 'public/branding', f)).toString('base64');
    expect(FTX_LOGO_DATA).toBe(b64('MCI_FLOWTRONEX_Primary_Logo.png'));
    expect(WET_LOGO_DATA).toBe(b64('WET_Primary_Logo.png'));
    expect(MCI_LOGO_PNG_DATA).toBe(b64('MCI_Primary_Red_Logo.png'));
  });

  it('division → embedded logo key (FB keeps its inline SVG wordmark)', () => {
    expect(brandLogoKey('PS')).toBe('ftx');
    expect(brandLogoKey('TRT')).toBe('wet');
    expect(brandLogoKey('CP')).toBe('mci');
    expect(brandLogoKey('ENG')).toBe('mci');
    expect(brandLogoKey('FB')).toBeNull();
    expect(brandLogoClass('FB')).toBe('om-brand-logo');
  });

  it.each(books)('%s export: cover + every header carry the logo class, the PNG is embedded once, no /branding/', async (pt, extra, key, data) => {
    const { ctx, html } = exportSource(pt, extra);
    const cls = `om-brand-logo om-brand-logo-${key}`;
    expect(logoTags(renderCoverPageHtml(ctx, emptyCover()))[0]).toContain(`class="${cls}"`);
    expect(logoTags(pageHeaderHtml(pt, ctx.documentNumber))[0]).toContain(`class="${cls}"`);

    const out = await embedBrandLogos(html);
    const tags = logoTags(out);
    expect(tags.length).toBe(logoTags(html).length);
    expect(tags.length).toBeGreaterThanOrEqual(3); // cover + front-matter headers at least
    for (const t of tags) {
      expect(t).toContain(`class="${cls}"`);
      expect(t).toContain(`src="${BLANK_IMG_SRC}"`);
    }
    expect(out).toContain(`img.om-brand-logo-${key}{content:url("${data}");}`);
    expect(count(out, data)).toBe(1);
    expect(out).not.toContain('/branding/');
  });

  it('leaves HTML without brand logos unchanged', async () => {
    expect(await embedBrandLogos('<p>x</p>')).toBe('<p>x</p>');
  });
});
