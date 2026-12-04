// @vitest-environment jsdom
// 2026-12-04: the FloBoy Cortex book printed WET teal level 1 headings. Its saved projectType was
// TRT while its number (FLOBOY-CORTEX-OMM-REV0.2) and register row say FloBoy, and the brand read
// only the MCI-style division in a number. Brand colours now come from one resolver; FloBoy prints in
// the Flowtronex colours; no WET colour prints outside a WET book, in the builder, print or PDF.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  FTX_BRAND_BLUE,
  brandAccentColor,
  brandEditorLinkColor,
  brandHeadingColor,
  brandPageRule,
  brandPdfTextColors,
  brandTableBlue,
} from '@/lib/brand-logos';
import { brandProjectType, resolvePrintBrand } from '@/lib/om-brand-resolve';
import { normalizeContext } from '@/lib/om-builder-model';
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { buildPrintCss } from '@/lib/om-pdf-export';
import { pruneMntResiduals } from '@/lib/om-mnt-prune';
import { defaultRevisionRows, emptyCover } from '@/lib/om-front-matter';
import { emptySectionOverrides } from '@/lib/om-section-overrides';
import { getOmTemplate } from '@/lib/om-template';
import { initialOmFields, initialOmMedia } from '@/lib/om-defaults';
import { atRevisionDate } from './fixtures/revision-date';

/** Every WET colour: heading teal, deep blue (links, table headers), old WET blue, rule gray. */
const WET_COLOUR = /#14B1E7|#17B0E6|#1F58A5|#B1B3B3|rgb\(\s*20\s*,\s*177\s*,\s*231\s*\)/i;

const n = (pt: string) => `MCI\u2013${pt}-9999997\u2013E2E BRAND\u2013PLANT\u2013OMM\u2013REV0.1`;

type Raw = Record<string, unknown>;
const BOOKS: { name: string; wet: boolean; ctx: Raw }[] = [
  { name: 'PS (Flowtronex)', wet: false, ctx: { documentNumber: n('PS'), projectType: 'PS', psTemplateId: 'ps-go-by', docType: 'OMM' } },
  { name: 'FB (FloBoy)', wet: false, ctx: { documentNumber: n('FB'), projectType: 'FB', psTemplateId: 'ps-go-by', docType: 'OMM' } },
  { name: 'CP (MCI)', wet: false, ctx: { documentNumber: n('CP'), projectType: 'CP', docType: 'OMM' } },
  { name: 'ENG', wet: false, ctx: { documentNumber: n('ENG'), projectType: 'ENG', docType: 'OMM', blankDocument: true } },
  { name: 'TRT (WET)', wet: true, ctx: { documentNumber: n('TRT'), projectType: 'TRT', wetTemplateId: 'plh-goby', docType: 'OMM' } },
  {
    // The Cortex shape: a FloBoy packaged number (no MCI division), saved under WET's projectType and template. Unit render only.
    name: 'FloBoy number saved as TRT (Cortex shape)',
    wet: false,
    ctx: { documentNumber: 'FLOBOY-CORTEX-OMM-REV0.1', projectType: 'TRT', wetTemplateId: 'plh-goby', docType: 'OMM' },
  },
  {
    name: 'FloBoy short number saved as PS',
    wet: false,
    ctx: { documentNumber: 'FB-CTX-OMM-REV0.1', projectType: 'PS', psTemplateId: 'ps-go-by', docType: 'OMM' },
  },
];

type Ctx = NonNullable<ReturnType<typeof normalizeContext>>;

function builderHtml(raw: Raw): string {
  const ctx = normalizeContext(raw) as Ctx;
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

/** Every colour a brand prints with: builder HTML, print CSS, the text PDF and the editor link. */
function brandOutput(raw: Raw) {
  const ctx = normalizeContext(raw) as Ctx;
  const brand = brandProjectType(ctx);
  const html = builderHtml(raw);
  const printBrand = resolvePrintBrand(brand, 'x.pdf', html);
  return {
    brand,
    html,
    css: buildPrintCss(brandTableBlue(printBrand), printBrand, 13),
    pdf: JSON.stringify(brandPdfTextColors(printBrand)),
    editorLink: String(brandEditorLinkColor(brand) ?? ''),
    tokens: [brandTableBlue(brand), brandHeadingColor(brand), brandAccentColor(brand), brandPageRule(brand)].join(' '),
  };
}

const hexes = (s: string) => [...new Set((s.match(/#[0-9A-Fa-f]{6}\b/g) || []).map((h) => h.toUpperCase()))].sort();
const l1Colours = (html: string) =>
  [...new Set([...html.matchAll(/class="om-major-heading" style="color:(#[0-9A-Fa-f]{6});/g)].map((m) => m[1].toUpperCase()))];

describe('brand colours: no WET colour outside a WET book', () => {
  for (const book of BOOKS) {
    it(`${book.name}: builder HTML, print CSS, text PDF and editor link`, () => {
      const out = brandOutput(book.ctx);
      const all = [out.html, out.css, out.pdf, out.editorLink, out.tokens].join('\n');
      if (book.wet) {
        expect(out.brand).toBe('TRT');
        expect(all).toMatch(WET_COLOUR);
        return;
      }
      expect(out.brand).not.toBe('TRT');
      expect(out.html).not.toMatch(WET_COLOUR);
      expect(out.css).not.toMatch(WET_COLOUR);
      expect(out.pdf).not.toMatch(WET_COLOUR);
      expect(out.editorLink).not.toMatch(WET_COLOUR);
      expect(out.tokens).not.toMatch(WET_COLOUR);
    });
  }

  it('the Cortex-shaped book brands FloBoy and its level 1 headings print Flowtronex blue', () => {
    const cortex = BOOKS.find((b) => b.name.startsWith('FloBoy number saved as TRT'))!;
    const out = brandOutput(cortex.ctx);
    expect(out.brand).toBe('FB');
    expect(l1Colours(out.html)).toEqual([FTX_BRAND_BLUE]);
    // The brand changes; the outline the saved identity gives does not (still the WET outline).
    expect(normalizeContext(cortex.ctx)?.projectType).toBe('TRT');
  });

  it('FloBoy prints exactly the Flowtronex colours (only the logo differs)', () => {
    const ps = brandOutput(BOOKS[0].ctx);
    const fb = brandOutput(BOOKS[1].ctx);
    expect(fb.css).toBe(ps.css);
    expect(fb.pdf).toBe(ps.pdf);
    expect(fb.editorLink).toBe(ps.editorLink);
    expect(fb.tokens).toBe(ps.tokens);
    expect(hexes(fb.html)).toEqual(hexes(ps.html));
    expect(l1Colours(fb.html)).toEqual([FTX_BRAND_BLUE]);
    expect(l1Colours(ps.html)).toEqual([FTX_BRAND_BLUE]);
  });

  it('the MNT prune adds its headings in the colour it is given, not WET deep blue', () => {
    const doc = document.implementation.createHTMLDocument('x');
    doc.body.innerHTML = '<div id="om-root"><h2 class="om-major-heading"><strong>Section 2 System Description</strong></h2></div>';
    pruneMntResiduals(doc, brandTableBlue('FB'));
    expect(doc.body.innerHTML).not.toMatch(WET_COLOUR);
    expect(doc.body.innerHTML).toContain(FTX_BRAND_BLUE);
  });
});

describe('brand colours come only from brand-logos.ts', () => {
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const p = join(dir, name);
      if (statSync(p).isDirectory()) {
        if (name !== '__tests__') walk(p);
      } else if (/\.(ts|tsx|css)$/.test(name)) files.push(p);
    }
  };
  walk(join(process.cwd(), 'src'));
  const rel = (p: string) => p.slice(process.cwd().length + 1);

  it('no file but brand-logos.ts imports a WET colour constant', () => {
    const offenders = files
      .filter((p) => rel(p) !== 'src/lib/brand-logos.ts')
      .filter((p) => /\bWET_(HEADING_TEAL|DEEP_BLUE|BRAND_BLUE|RULE_GRAY|PAGE_RULE)\b/.test(readFileSync(p, 'utf8')))
      .map(rel);
    expect(offenders).toEqual([]);
  });

  it('no file but brand-logos.ts writes a WET colour value', () => {
    // WspTemplateSelect names the WET deep blue in its help text; it is a label, not a colour.
    const allowed = new Set(['src/lib/brand-logos.ts', 'src/components/WspTemplateSelect.tsx']);
    const offenders = files.filter((p) => !allowed.has(rel(p)) && WET_COLOUR.test(readFileSync(p, 'utf8'))).map(rel);
    expect(offenders).toEqual([]);
  });

  it('print and PDF use the one print brand resolver', () => {
    for (const f of ['src/lib/om-pdf-export.ts', 'src/lib/om-page-layout.ts']) {
      const src = readFileSync(join(process.cwd(), f), 'utf8');
      expect(src).not.toMatch(/function resolve(Print)?ProjectType\(/);
      expect(src).toMatch(/resolvePrintBrand\(/);
    }
  });
});
