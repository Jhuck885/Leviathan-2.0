// @vitest-environment node
// Cover spacing rev1.1: new/blank covers still default gapBefore* to 5 in JSON (for reopen
// parity if steppers return), but print ignores stored gaps and uses COVER_SPACING tokens.
import { describe, expect, it } from 'vitest';
import { applyDraftToState, type LoadedDraft, type OmBuilderContext } from '@/lib/om-builder-model';
import { emptyCover, newCover, renderCoverPageHtml, type OmCoverData } from '@/lib/om-front-matter';
import { blankBookPayload } from '@/lib/om-start-blank';
import { COVER_SPACING } from '@/lib/om-cover-spacing';

const CTX = {
  documentNumber: 'MCI-TRT-9999997-OMM-REV0', projectType: 'TRT', projectNumber: '9999997', client: 'E2E', description: 'cover',
  docType: 'OMM', docTypeName: 'O&M Manual', revision: '0', revisionLabel: '', wetTemplateId: 'plh-goby',
} as OmBuilderContext;

const gaps = (c: OmCoverData) => [c.gapBeforeBanner, c.gapBeforeImage, c.gapBeforeTitle];
function reopenCover(draft: Partial<LoadedDraft>, ctx: OmBuilderContext = CTX): OmCoverData | undefined {
  let cover: OmCoverData | undefined;
  applyDraftToState(ctx, { fields: { s1_1: 'x' }, ctx: { ...ctx }, ...draft } as unknown as LoadedDraft, {
    setFields: () => {}, setMediaMap: () => {}, setCustomSections: () => {}, setRevisionRows: () => {}, setCtx: () => {}, setSectionOverrides: () => {},
    setCover: (v: OmCoverData) => (cover = v),
  });
  return cover;
}
const printedGaps = (html: string) =>
  [...html.matchAll(/data-pdf-gap="(\d+)"/g)].map((m) => Number(m[1]));

describe('cover spacing', () => {
  it('a new cover still stores 5/5/5 in JSON (stepper reopen), but print uses fixed tokens', () => {
    expect(gaps(newCover())).toEqual([5, 5, 5]);
    expect({ ...newCover(), gapBeforeBanner: 1, gapBeforeImage: 1, gapBeforeTitle: 1 }).toEqual(emptyCover());
    const html = renderCoverPageHtml(CTX, newCover());
    expect(html).not.toContain('om-cover-spacer');
    expect(printedGaps(html).every((n) => n === COVER_SPACING.gapPt || n === COVER_SPACING.titleToSpecsGapPt)).toBe(true);
  });

  it('a new book (its cover never saved) opens at 5/5/5', () => {
    expect(gaps(reopenCover({ cover: {} })!)).toEqual([5, 5, 5]);
    expect(gaps(reopenCover({})!)).toEqual([5, 5, 5]);
  });

  it('Blank Doc resets the cover to 5/5/5 in JSON', () => {
    const ctx = { ...CTX, blankDocument: true, wetTemplateId: 'blank' } as OmBuilderContext;
    const payload = blankBookPayload(CTX.documentNumber, { ...ctx });
    const c = reopenCover(payload as unknown as LoadedDraft, ctx)!;
    expect(gaps(c)).toEqual([5, 5, 5]);
  });

  it('a saved cover that never stored a gap keeps 1 in JSON, but print ignores it', () => {
    const stored = { projectTitle: 'Old job', systemSpecs: '', logoWidthPercent: 48, gapBeforeImage: 3 };
    const c = reopenCover({ cover: stored as Partial<OmCoverData> })!;
    expect(gaps(c)).toEqual([1, 3, 1]);
    const html = renderCoverPageHtml(CTX, c);
    expect(html).not.toContain('om-cover-spacer');
    // title present, specs blank → gaps: banner, image, title, number (all gapPt)
    expect(printedGaps(html)).toEqual([COVER_SPACING.gapPt, COVER_SPACING.gapPt, COVER_SPACING.gapPt, COVER_SPACING.gapPt]);
  });

  it('stored stepper overrides stay in JSON through reopen; print still uses fixed tokens', () => {
    for (const g of [[5, 5, 5], [0, 12, 2], [1, 1, 1], [7, 4, 9]]) {
      const stored = { ...newCover(), projectTitle: 'Saved', gapBeforeBanner: g[0], gapBeforeImage: g[1], gapBeforeTitle: g[2] };
      const c = reopenCover({ cover: JSON.parse(JSON.stringify(stored)) })!;
      expect(gaps(c)).toEqual(g);
      const html = renderCoverPageHtml(CTX, c);
      expect(printedGaps(html)[0]).toBe(COVER_SPACING.gapPt);
    }
  });
});
