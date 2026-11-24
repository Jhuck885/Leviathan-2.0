// @vitest-environment node
// VERT: cover numberLineAbove/Below stay in stored JSON but must not print.
// Design spec rev1.1: fixed COVER_SPACING; blank title omits the line; number is last.
import { describe, expect, it } from 'vitest';
import { emptyCover, renderCoverPageHtml } from '@/lib/om-front-matter';
import { COVER_SPACING } from '@/lib/om-cover-spacing';

const CTX = {
  documentNumber: 'MCI-PS-9999997-OMM-REV0.1',
  projectType: 'PS',
  projectNumber: '9999997',
  client: 'E2E',
  description: 'cover numberline drop',
  docType: 'OMM',
};

describe('cover numberLine print path dropped', () => {
  it('fields set → no extra lines on the cover HTML', () => {
    const html = renderCoverPageHtml(CTX, {
      ...emptyCover(),
      projectTitle: 'Site',
      systemSpecs: '1000 GPM',
      numberLineAbove: 'INFORMATION ABOVE',
      numberLineBelow: 'INFORMATION BELOW',
    });
    expect(html).toContain('Site');
    expect(html).toContain('1000 GPM');
    expect(html).toContain('MCI-PS-9999997-OMM-REV0.1');
    expect(html).not.toContain('INFORMATION ABOVE');
    expect(html).not.toContain('INFORMATION BELOW');
  });

  it('blank title omits the empty title <p> (no title-touching-number overlap)', () => {
    const html = renderCoverPageHtml(CTX, {
      ...emptyCover(),
      projectTitle: null,
      systemSpecs: '',
    });
    const foot = html.slice(html.indexOf('om-cover-foot'));
    expect(foot).not.toContain('om-cover-title');
    expect(foot).toContain('om-cover-number');
    expect(foot).toContain('MCI-PS-9999997-OMM-REV0.1');
  });

  it('stored gapBefore* values are ignored — every cover uses spec gapPt', () => {
    const html = renderCoverPageHtml(CTX, {
      ...emptyCover(),
      projectTitle: 'T',
      systemSpecs: 'S',
      gapBeforeBanner: 12,
      gapBeforeImage: 0,
      gapBeforeTitle: 12,
    });
    // No legacy spacer paragraphs; fixed om-cover-gap / data-pdf-gap only.
    expect(html).not.toContain('om-cover-spacer');
    const gaps = [...html.matchAll(/data-pdf-gap="(\d+)"/g)].map((m) => Number(m[1]));
    // banner, image, title, title→specs(8), number → five gaps
    expect(gaps).toEqual([
      COVER_SPACING.gapPt,
      COVER_SPACING.gapPt,
      COVER_SPACING.gapPt,
      COVER_SPACING.titleToSpecsGapPt,
      COVER_SPACING.gapPt,
    ]);
  });

  it('shared COVER_SPACING drives banner/title/number sizes (Designer one-line change)', () => {
    const html = renderCoverPageHtml(CTX, { ...emptyCover(), projectTitle: 'T', systemSpecs: 'S' });
    expect(html).toContain(`font-size:${COVER_SPACING.bannerPt}pt`);
    expect(html).toContain(`font-size:${COVER_SPACING.titlePt}pt`);
    expect(html).toContain(`font-size:${COVER_SPACING.numberPt}pt`);
  });

  it('no revision table or footer on the cover', () => {
    const html = renderCoverPageHtml(CTX, { ...emptyCover(), projectTitle: 'T' });
    expect(html).not.toContain('Revision History');
    expect(html).not.toContain('revision-history');
    expect(html).not.toContain('om-page-footer');
    expect(html).not.toContain('pageFooter');
  });
});
