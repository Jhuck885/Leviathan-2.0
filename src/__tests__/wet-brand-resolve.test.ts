// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { OmCoverPanel } from '@/components/OmCoverPanel';
import {
  brandHeaderLogoDataUrl,
  brandLogoDataUrl,
  FTX_BRAND_BLUE,
  PAGE_RULE,
  WET_BRAND_BLUE,
  WET_DEEP_BLUE,
  WET_HEADING_TEAL,
  WET_PAGE_RULE,
} from '@/lib/brand-logos';
import { brandProjectType, isWetBrandedMaster, WET_BRANDED_MASTER_DOC_NUMBERS } from '@/lib/om-brand-resolve';
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { normalizeContext } from '@/lib/om-builder-model';
import { lockSession } from '@/lib/om-division-lock';
import { defaultRevisionRows, emptyCover, pageHeaderHtml, renderCoverPageHtml } from '@/lib/om-front-matter';
import { emptySectionOverrides } from '@/lib/om-section-overrides';
import { getOmTemplate } from '@/lib/om-template';
import { initialOmFields, initialOmMedia } from '@/lib/om-defaults';
import { savedTemplateDivision, unnumberedStartChoice } from '@/lib/om-unnumbered-start';
import { atRevisionDate } from './fixtures/revision-date';
import { WET_MASTER_KEY, wetMasterCtx } from './fixtures/wet-master-ctx';

const WET_COVER = brandLogoDataUrl('TRT');
const WET_HEADER = brandHeaderLogoDataUrl('TRT');
const FTX_COVER = brandLogoDataUrl('PS');
const FTX_HEADER = brandHeaderLogoDataUrl('PS');
const OTHER_UNNUMBERED = 'UNNUMBERED-zz9999997zzzzzzzzzzz';

type Ctx = NonNullable<ReturnType<typeof normalizeContext>>;

function printHtml(ctx: Ctx): string {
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

const count = (html: string, s: string) => html.split(`src="${s}"`).length - 1;

describe('brandProjectType', () => {
  it('lists the WET master by key', () => {
    expect(WET_BRANDED_MASTER_DOC_NUMBERS).toContain(WET_MASTER_KEY);
    expect(isWetBrandedMaster(` ${WET_MASTER_KEY} `)).toBe(true);
    expect(isWetBrandedMaster(OTHER_UNNUMBERED)).toBe(false);
  });

  it('brands WET when the template is a WET outline and there is no saved type, or for the listed master', () => {
    expect(brandProjectType({ projectType: '', documentNumber: OTHER_UNNUMBERED, wetTemplateId: 'plh-goby' })).toBe('TRT');
    expect(brandProjectType({ projectType: undefined, documentNumber: 'X', wetTemplateId: 'mmf-filter-maint' })).toBe('TRT');
    expect(brandProjectType({ projectType: 'PS', documentNumber: WET_MASTER_KEY })).toBe('TRT');
  });

  it('never moves genuine PS, CP, FB, WSP or numbered books', () => {
    expect(brandProjectType({ projectType: 'PS', documentNumber: OTHER_UNNUMBERED })).toBe('PS');
    expect(brandProjectType({ projectType: '', documentNumber: OTHER_UNNUMBERED })).toBe('PS');
    expect(brandProjectType({ projectType: 'PS', documentNumber: OTHER_UNNUMBERED, wetTemplateId: 'blank' })).toBe('PS');
    // A WET id left over from a division switch does not rebrand a saved PS book.
    expect(brandProjectType({ projectType: 'PS', documentNumber: OTHER_UNNUMBERED, wetTemplateId: 'plh-goby' })).toBe('PS');
    expect(brandProjectType({ projectType: 'PS', documentNumber: 'PCN-9999997', wetTemplateId: 'plh-goby' })).toBe('PS');
    expect(brandProjectType({ projectType: 'PS', documentNumber: 'MCI-PS-9999997-OMM-REV0', wetTemplateId: 'plh-goby' })).toBe('PS');
    expect(brandProjectType({ projectType: 'TRT', documentNumber: 'MCI-PS-9999997-WSP-REV0' })).toBe('PS');
    expect(brandProjectType({ projectType: 'CP', documentNumber: OTHER_UNNUMBERED })).toBe('CP');
    expect(brandProjectType({ projectType: 'fb', documentNumber: OTHER_UNNUMBERED })).toBe('FB');
    expect(brandProjectType({ projectType: 'TRT', documentNumber: OTHER_UNNUMBERED })).toBe('TRT');
  });
});

describe('the WET master (real ctx shape: PS, ps-go-by, Master, unnumbered)', () => {
  const ctx = normalizeContext(wetMasterCtx())!;

  it('keeps its saved outline: PS go-by, no WET template', () => {
    expect(ctx.projectType).toBe('PS');
    expect(ctx.psTemplateId).toBe('ps-go-by');
    expect(ctx.wetTemplateId).toBeUndefined();
    expect(ctx.manualStatus).toBe('Master');
  });

  it('prints the WET logo on the cover and every running header, never the Flowtronex one', () => {
    expect(renderCoverPageHtml(ctx, emptyCover())).toContain(`src="${WET_COVER}"`);
    expect(pageHeaderHtml(ctx.projectType, ctx.documentNumber)).toContain(`src="${WET_HEADER}"`);
    const html = printHtml(ctx);
    expect(count(html, WET_COVER)).toBe(1);
    expect(count(html, WET_HEADER)).toBeGreaterThan(0);
    expect(count(html, FTX_COVER)).toBe(0);
    expect(count(html, FTX_HEADER)).toBe(0);
  });

  // Brand = logos, colours and rules (VERT 2026-11-12: "ship has the standard color for wet wrong").
  // Outline, numbering and content stay the saved PS go-by book's.
  it('differs from the same book under another key only in the brand: logos, colours and rules', () => {
    const other = normalizeContext({ ...wetMasterCtx(), documentNumber: OTHER_UNNUMBERED })!;
    const ps = printHtml(other);
    expect(count(ps, FTX_COVER)).toBeGreaterThan(0);
    const raw = printHtml(ctx);
    expect(raw).toContain(WET_DEEP_BLUE);
    expect(raw.toUpperCase()).not.toContain(FTX_BRAND_BLUE);
    const master = raw
      .split(`src="${WET_HEADER}"`).join(`src="${FTX_HEADER}"`)
      .split(`src="${WET_COVER}"`).join(`src="${FTX_COVER}"`)
      .split(WET_MASTER_KEY).join(OTHER_UNNUMBERED)
      .split(WET_DEEP_BLUE).join(FTX_BRAND_BLUE)
      .split(WET_HEADING_TEAL).join(FTX_BRAND_BLUE)
      .split(WET_BRAND_BLUE).join(FTX_BRAND_BLUE)
      .split(WET_PAGE_RULE).join(PAGE_RULE);
    expect(master).toBe(ps);
  });
});

describe('a book with no saved type and a WET template is a WET book', () => {
  it('locks to TRT with its WET template (it used to fall back to PS and drop the template)', () => {
    const s = lockSession({ projectType: '', documentNumber: OTHER_UNNUMBERED, wetTemplateId: 'plh-goby' });
    expect(s.division).toBe('TRT');
    expect(s.wetTemplateId).toBe('plh-goby');
    const ctx = normalizeContext({ documentNumber: OTHER_UNNUMBERED, wetTemplateId: 'plh-goby', docType: 'OMM' })!;
    expect(ctx.projectType).toBe('TRT');
    expect(count(printHtml(ctx), WET_COVER)).toBe(1);
  });

  it('leaves every other lock alone', () => {
    expect(lockSession({ projectType: '', documentNumber: OTHER_UNNUMBERED }).division).toBe('PS');
    expect(lockSession({ projectType: 'PS', documentNumber: OTHER_UNNUMBERED, wetTemplateId: 'plh-goby' }).division).toBe('PS');
    expect(lockSession({ projectType: '', documentNumber: OTHER_UNNUMBERED, wetTemplateId: 'blank' }).division).toBe('PS');
    expect(lockSession({ projectType: '', documentNumber: 'MCI-PS-9999997-OMM-REV0', wetTemplateId: 'plh-goby' }).division).toBe('PS');
    expect(lockSession({ projectType: 'CP', documentNumber: OTHER_UNNUMBERED, wetTemplateId: 'plh-goby' }).division).toBe('CP');
  });
});

describe('No number yet card: nothing starts as PS unless PS is picked', () => {
  it('needs a division and one of its templates', () => {
    expect(unnumberedStartChoice('', '', '')).toBeNull();
    expect(unnumberedStartChoice('', 'plh-goby', 'ps-go-by')).toBeNull();
    expect(unnumberedStartChoice('TRT', '', '')).toBeNull();
    expect(unnumberedStartChoice('PS', '', '')).toBeNull();
    expect(unnumberedStartChoice('TRT', 'user:abc', '')).toBeNull();
  });

  it('opens what was picked', () => {
    expect(unnumberedStartChoice('TRT', 'plh-goby', '')).toEqual({ projectType: 'TRT', wetTemplateId: 'plh-goby' });
    expect(unnumberedStartChoice('PS', '', 'ps-go-by')).toEqual({ projectType: 'PS', psTemplateId: 'ps-go-by' });
    expect(unnumberedStartChoice('CP', '', '')).toEqual({ projectType: 'CP', psTemplateId: 'cp-vms-omm' });
  });

  it('a WET start brands WET', () => {
    const c = unnumberedStartChoice('TRT', 'plh-goby', '')!;
    const ctx = normalizeContext({ documentNumber: OTHER_UNNUMBERED, docType: 'OMM', ...c })!;
    expect(brandProjectType(ctx)).toBe('TRT');
    expect(renderCoverPageHtml(ctx, emptyCover())).toContain(`src="${WET_COVER}"`);
  });
});

describe('saved user templates read their division from the row', () => {
  it('uses the base template before falling back to PS', () => {
    expect(savedTemplateDivision({ division: 'cp' })).toBe('CP');
    expect(savedTemplateDivision({ baseTemplateId: 'plh-goby' })).toBe('TRT');
    expect(savedTemplateDivision({ baseTemplateId: 'cp-vms-omm' })).toBe('CP');
    expect(savedTemplateDivision({ baseTemplateId: 'ps-go-by' })).toBe('PS');
    expect(savedTemplateDivision({ baseTemplateId: 'blank', projectType: 'TRT' })).toBe('TRT');
    expect(savedTemplateDivision({})).toBe('PS');
  });
});

describe('builder cover panel, print cover and running header agree', () => {
  const panelLogo = (projectType: string, documentNumber: string, wetTemplateId?: string) => {
    const html = renderToStaticMarkup(
      createElement(OmCoverPanel, {
        cover: emptyCover(),
        onCoverChange: () => {},
        revisionRows: [],
        onRevisionChange: () => {},
        documentNumber,
        projectType,
        wetTemplateId,
      })
    );
    const srcs = [...html.matchAll(/<img[^>]*src="([^"]+)"/g)].map((m) => m[1]);
    return srcs.find((s) => s === WET_COVER || s === FTX_COVER) || null;
  };
  const surfaces = (projectType: string, documentNumber: string, wetTemplateId?: string) => ({
    builder: panelLogo(projectType, documentNumber, wetTemplateId),
    cover: renderCoverPageHtml({ projectType, documentNumber, wetTemplateId } as never, emptyCover()).includes(`src="${WET_COVER}"`)
      ? WET_COVER
      : FTX_COVER,
    header: pageHeaderHtml(projectType, documentNumber, wetTemplateId).includes(`src="${WET_HEADER}"`) ? WET_HEADER : FTX_HEADER,
  });

  it('all three show WET for a WET-template book with no saved type', () => {
    expect(surfaces('', OTHER_UNNUMBERED, 'plh-goby')).toEqual({ builder: WET_COVER, cover: WET_COVER, header: WET_HEADER });
  });

  it('all three stay PS for a saved PS book with a leftover WET template id', () => {
    expect(surfaces('PS', OTHER_UNNUMBERED, 'plh-goby')).toEqual({ builder: FTX_COVER, cover: FTX_COVER, header: FTX_HEADER });
    expect(surfaces('PS', 'MCI-PS-9999997-OMM-REV0', 'plh-goby')).toEqual({ builder: FTX_COVER, cover: FTX_COVER, header: FTX_HEADER });
  });

  it('the running header ignores the WET template id for every saved division', () => {
    for (const [pt, num] of [['PS', 'MCI-PS-9999997-OMM-REV0'], ['CP', 'MCI-CP-9999997-OMM-REV0'], ['FB', 'MCI-FB-9999997-OMM-REV0'], ['TRT', 'MCI-TRT-9999997-OMM-REV0'], ['PS', OTHER_UNNUMBERED], ['CP', OTHER_UNNUMBERED]]) {
      expect(pageHeaderHtml(pt, num, 'plh-goby')).toBe(pageHeaderHtml(pt, num));
    }
  });
});
