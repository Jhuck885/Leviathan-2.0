// @vitest-environment node
// Cover spacing: a new or blank cover starts at 5 blank lines above the banner, the system image and
// the project block. A saved cover prints its stored spacing as before, and one that never stored a
// gap keeps printing 1 there.
import { describe, expect, it } from 'vitest';
import { applyDraftToState, type LoadedDraft, type OmBuilderContext } from '@/lib/om-builder-model';
import { emptyCover, newCover, renderCoverPageHtml, type OmCoverData } from '@/lib/om-front-matter';
import { blankBookPayload } from '@/lib/om-start-blank';

const CTX = {
  documentNumber: 'MCI-TRT-9999997-OMM-REV0', projectType: 'TRT', projectNumber: '9999997', client: 'E2E', description: 'cover',
  docType: 'OMM', docTypeName: 'O&M Manual', revision: '0', revisionLabel: '', wetTemplateId: 'plh-goby',
} as OmBuilderContext;

// Blank lines between the logo and banner, banner and image, image and project block.
function gapsPrinted(html: string): number[] {
  const at = (cls: string) => html.indexOf(`class="${cls}"`);
  const cuts = [at('om-cover-logo'), at('om-cover-top'), at('om-cover-art'), at('om-cover-foot')];
  return [0, 1, 2].map((k) => (html.slice(cuts[k], cuts[k + 1]).match(/class="om-cover-spacer"/g) || []).length);
}
const gaps = (c: OmCoverData) => [c.gapBeforeBanner, c.gapBeforeImage, c.gapBeforeTitle];
function reopenCover(draft: Partial<LoadedDraft>, ctx: OmBuilderContext = CTX): OmCoverData | undefined {
  let cover: OmCoverData | undefined;
  applyDraftToState(ctx, { fields: { s1_1: 'x' }, ctx: { ...ctx }, ...draft } as unknown as LoadedDraft, {
    setFields: () => {}, setMediaMap: () => {}, setCustomSections: () => {}, setRevisionRows: () => {}, setCtx: () => {}, setSectionOverrides: () => {},
    setCover: (v: OmCoverData) => (cover = v),
  });
  return cover;
}
const cover = (c: OmCoverData) => renderCoverPageHtml(CTX, c);

describe('cover spacing', () => {
  it('a new cover starts at 5/5/5 and prints 5 blank lines in each place', () => {
    expect(gaps(newCover())).toEqual([5, 5, 5]);
    expect(gapsPrinted(cover(newCover()))).toEqual([5, 5, 5]);
    expect({ ...newCover(), gapBeforeBanner: 1, gapBeforeImage: 1, gapBeforeTitle: 1 }).toEqual(emptyCover());
  });

  it('a new book (its cover never saved) opens at 5/5/5', () => {
    expect(gaps(reopenCover({ cover: {} })!)).toEqual([5, 5, 5]);
    expect(gaps(reopenCover({})!)).toEqual([5, 5, 5]);
    let c: OmCoverData | undefined;
    applyDraftToState(CTX, null, {
      setFields: () => {}, setMediaMap: () => {}, setCustomSections: () => {}, setRevisionRows: () => {}, setCtx: () => {}, setSectionOverrides: () => {},
      setCover: (v: OmCoverData) => (c = v),
    });
    expect(gaps(c!)).toEqual([5, 5, 5]);
  });

  it('Blank Doc resets the cover to 5/5/5', () => {
    const ctx = { ...CTX, blankDocument: true, wetTemplateId: 'blank' } as OmBuilderContext;
    const payload = blankBookPayload(CTX.documentNumber, { ...ctx });
    const c = reopenCover(payload as unknown as LoadedDraft, ctx)!;
    expect(gaps(c)).toEqual([5, 5, 5]);
    expect(gapsPrinted(cover(c))).toEqual([5, 5, 5]);
  });

  it('a saved cover that never stored a gap keeps printing 1 there, byte for byte', () => {
    const stored = { projectTitle: 'Old job', systemSpecs: '', logoWidthPercent: 48, gapBeforeImage: 3 };
    const c = reopenCover({ cover: stored as Partial<OmCoverData> })!;
    expect(gaps(c)).toEqual([1, 3, 1]);
    expect(cover(c)).toBe(cover({ ...emptyCover(), ...stored }));
    expect(gapsPrinted(cover(c))).toEqual([1, 3, 1]);
  });

  it('stored spacing, including the +/- overrides, is kept through reopen and prints as stored', () => {
    for (const g of [[5, 5, 5], [0, 12, 2], [1, 1, 1], [7, 4, 9]]) {
      const stored = { ...newCover(), projectTitle: 'Saved', gapBeforeBanner: g[0], gapBeforeImage: g[1], gapBeforeTitle: g[2] };
      const c = reopenCover({ cover: JSON.parse(JSON.stringify(stored)) })!;
      expect(gaps(c)).toEqual(g);
      expect(gapsPrinted(cover(c))).toEqual(g);
      expect(cover(c)).toBe(cover(stored));
    }
  });
});
