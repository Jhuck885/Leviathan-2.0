// @vitest-environment jsdom
// VERT 2026-11-12: "ship has the standard color for wet wrong." The WET master (saved PS) printed the
// WET logo (#116) but Flowtronex navy table headers, headings and links. Brand (logo, colours, rules,
// WET print CSS) now follows brandProjectType everywhere; the outline stays on the saved division.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { OmCoverPanel } from '@/components/OmCoverPanel';
import { OmFieldBlock } from '@/components/OmFieldBlock';
import { FTX_BRAND_BLUE, PAGE_RULE, WET_DEEP_BLUE, WET_HEADING_TEAL, WET_PAGE_RULE, brandLogoDataUrl, brandTableBlue } from '@/lib/brand-logos';
import { brandProjectType } from '@/lib/om-brand-resolve';
import { normalizeContext } from '@/lib/om-builder-model';
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { defaultRevisionRows, emptyCover, pageHeaderHtml, renderCoverPageHtml } from '@/lib/om-front-matter';
import { coverLogoSrc } from '@/lib/om-cover-logo';
import { emptySectionOverrides } from '@/lib/om-section-overrides';
import { getOmTemplate } from '@/lib/om-template';
import { initialOmFields, initialOmMedia } from '@/lib/om-defaults';
import { atRevisionDate } from './fixtures/revision-date';
import { PRINT_CASES } from './fixtures/builder-print-cases';
import { WET_MASTER_KEY, wetMasterCtx } from './fixtures/wet-master-ctx';

const WORKING = 'UNNUMBERED-wc9999997brandcolr01';
const OTHER_MASTER = 'UNNUMBERED-zz9999997othermstr01';

type Ctx = NonNullable<ReturnType<typeof normalizeContext>>;
const master = () => normalizeContext(wetMasterCtx())!;
/** A Working copy as makeWorkingCopy stores it: master ctx, new key, Working, workingOf = master, projectType PS. */
const workingCopy = (of = WET_MASTER_KEY) =>
  normalizeContext({ ...wetMasterCtx(), documentNumber: WORKING, manualStatus: 'Working', workingOf: of })!;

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

const thFills = (html: string) => [...new Set([...html.matchAll(/<th[^>]*background:(#[0-9A-Fa-f]{6})/g)].map((m) => m[1].toUpperCase()))];
const l1Colors = (html: string) =>
  [...new Set([...html.matchAll(/<strong style="color:(#[0-9A-Fa-f]{6});">Section \d+(?:\.0)? /g)].map((m) => m[1].toUpperCase()))];

describe('brand resolver: the WET master and its Working copies are WET', () => {
  it('the master and a Working copy of it brand WET; their outline stays the saved PS go-by', () => {
    for (const ctx of [master(), workingCopy()]) {
      expect(brandProjectType(ctx)).toBe('TRT');
      expect(ctx.projectType).toBe('PS');
      expect(ctx.psTemplateId).toBe('ps-go-by');
      expect(ctx.wetTemplateId).toBeUndefined();
    }
  });

  it('a Working copy of any other master keeps its saved brand', () => {
    expect(brandProjectType(workingCopy(OTHER_MASTER))).toBe('PS');
    expect(brandProjectType({ projectType: 'PS', documentNumber: WORKING })).toBe('PS');
  });

  it('carrying workingOf never reaches what a save persists', () => {
    const ctx = workingCopy();
    expect(ctx.workingOf).toBe(WET_MASTER_KEY);
    const src = readFileSync(join(process.cwd(), 'src/lib/om-builder-model.ts'), 'utf8');
    const persist = src.slice(src.indexOf('ctxPersist: {'), src.indexOf('},', src.indexOf('ctxPersist: {')));
    expect(persist).not.toMatch(/workingOf/);
  });
});

describe('print: WET colours for the master and its Working copy', () => {
  for (const [name, make] of [['master', master], ['working copy', () => workingCopy()]] as const) {
    it(`${name}: table headers WET deep blue, level 1 headings WET teal, gray rules, no Flowtronex navy`, () => {
      const ctx = make();
      const html = printHtml(ctx);
      expect(thFills(html)).toEqual([WET_DEEP_BLUE]);
      expect(l1Colors(html)).toEqual([WET_HEADING_TEAL]);
      expect(html).toContain(WET_PAGE_RULE);
      expect(html.toUpperCase()).not.toContain(FTX_BRAND_BLUE);
      expect(pageHeaderHtml(ctx.projectType, ctx.documentNumber, ctx.wetTemplateId, ctx.workingOf)).toContain(WET_PAGE_RULE);
      // Default cover logo (om-cover-logo.ts coverLogoSrc, no upload): the WET mark.
      expect(renderCoverPageHtml(ctx, emptyCover())).toContain(`src="${brandLogoDataUrl('TRT')}"`);
      expect(coverLogoSrc(emptyCover(), brandProjectType(ctx)).src).toBe(brandLogoDataUrl('TRT'));
    });
  }

  it('the Working copy prints the same book as the master, key aside', () => {
    expect(printHtml(workingCopy()).split(WORKING).join(WET_MASTER_KEY)).toBe(printHtml(master()));
  });
});

describe('builder screen: WET colours for the master and its Working copy', () => {
  const table = { id: 't1', headers: ['Description', 'System Parameters'], rows: [['Pump Type', 'XXX']] };
  const fieldHeaderFills = (projectType: string, brandType?: string) => {
    const html = renderToStaticMarkup(
      createElement(OmFieldBlock, {
        id: 's2_1', label: '2.1 Spec', value: '', onChange: () => {}, major: 2, sectionNum: '2.1', fixedNums: [], existingCustoms: [], onAddSection: () => {},
        mediaMap: { s2_1: { images: [], tables: [table], alerts: [] } },
        onMediaChange: () => {},
        projectType,
        brandType,
      } as never)
    );
    return [...new Set([...html.matchAll(/background-color:(#[0-9A-Fa-f]{6}|rgb\([^)]*\))/g)].map((m) => m[1].toUpperCase()))];
  };

  it('a table header on the canvas takes the brand colour, not the division', () => {
    expect(fieldHeaderFills('PS', brandProjectType(master()))).toContain(WET_DEEP_BLUE);
    expect(fieldHeaderFills('PS', brandProjectType(master()))).not.toContain(FTX_BRAND_BLUE);
    expect(fieldHeaderFills('PS', brandProjectType(workingCopy()))).toContain(WET_DEEP_BLUE);
    expect(fieldHeaderFills('PS')).toContain(FTX_BRAND_BLUE);
  });

  it('the cover panel of a Working copy shows the WET logo', () => {
    const ctx = workingCopy();
    const html = renderToStaticMarkup(
      createElement(OmCoverPanel, {
        cover: emptyCover(), onCoverChange: () => {}, revisionRows: [], onRevisionChange: () => {},
        documentNumber: ctx.documentNumber, projectType: ctx.projectType, wetTemplateId: ctx.wetTemplateId, workingOf: ctx.workingOf,
      })
    );
    expect(html).toMatch(/WET_Primary_Logo_2026/);
    expect(html).not.toMatch(/FLOWTRONEX/);
  });

  it('the canvas resolves the brand once and hands it to every table owner', () => {
    const src = readFileSync(join(process.cwd(), 'src/components/OmBuilderCanvas.tsx'), 'utf8');
    expect(src).toMatch(/const brandType = brandProjectType\(ctx\);/);
    for (const tag of ['SoloPageCard', 'CustomSectionsBlock', 'OmFieldBlock', 'OmNavPane']) {
      const opens = src.split(`<${tag}`).slice(1).map((s) => s.slice(0, s.indexOf('/>')));
      expect(opens.length).toBeGreaterThan(0);
      for (const o of opens) expect(o).toContain('brandType={brandType}');
    }
  });
});

describe('every other book type is unchanged', () => {
  const touched = new Set(['wet-master-stock', 'wet-master-ro-preset', 'unnumbered-wet-outline']);
  it('for every other print case the brand is the saved division, so colours, CSS and rules stay byte-identical', () => {
    for (const [key, c] of Object.entries(PRINT_CASES)) {
      if (touched.has(key)) continue;
      const ctx = normalizeContext(c.ctx)!;
      expect([key, brandProjectType(ctx)]).toEqual([key, ctx.projectType]);
      expect([key, brandTableBlue(brandProjectType(c.ctx as never))]).toEqual([key, brandTableBlue(String(c.ctx.projectType))]);
    }
  });

  it('TRT stays WET deep blue; PS and FB Flowtronex navy; CP MCI red', () => {
    expect(thFills(printHtml(normalizeContext(PRINT_CASES['trt-plh-goby'].ctx)!))).toEqual([WET_DEEP_BLUE]);
    expect(thFills(printHtml(normalizeContext(PRINT_CASES['ps-go-by'].ctx)!))).toEqual([FTX_BRAND_BLUE]);
    expect(thFills(printHtml(normalizeContext(PRINT_CASES['fb-omm'].ctx)!))).toEqual([FTX_BRAND_BLUE]);
    expect(pageHeaderHtml('PS', 'MCI-PS-9999997-OMM-REV0')).toContain(PAGE_RULE);
  });
});

describe('one shared path, no per-builder branches', () => {
  const files = (dir: string): string[] =>
    readdirSync(dir).flatMap((f) => {
      const p = join(dir, f);
      return statSync(p).isDirectory() ? files(p) : /\.tsx?$/.test(f) ? [p] : [];
    });
  it('no colour or rule helper reads the division (ctx.projectType) directly', () => {
    const bad: string[] = [];
    for (const f of [...files(join(process.cwd(), 'src/lib')), ...files(join(process.cwd(), 'src/components'))]) {
      const src = readFileSync(f, 'utf8');
      const m = src.match(/(tableHeaderBlue|brandTableBlue|brandHeadingColor|brandAccentColor|brandPageRule)\(\s*ctx\.projectType/g);
      if (m) bad.push(`${f}: ${m.join(', ')}`);
    }
    expect(bad).toEqual([]);
  });
  it('the canvas link colour keys off the brand, not isTrt', () => {
    const src = readFileSync(join(process.cwd(), 'src/components/OmBuilderCanvas.tsx'), 'utf8');
    expect(src).not.toMatch(/isTrt \? \{ '--om-link-color'/);
  });
});
