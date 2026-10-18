import { describe, expect, it } from 'vitest';
import { collectOrderedPdfAttachments, emptyMedia, type MediaMap, type SectionPdfAttachment } from '@/lib/om-media';
import { withoutHiddenSections } from '@/lib/om-toc-paginate';
import { emptySectionOverrides } from '@/lib/om-section-overrides';

const pdf = (id: string): SectionPdfAttachment => ({
  id,
  fileName: id + '.pdf',
  dataUrl: 'data:application/pdf;base64,' + 'A'.repeat(64),
  byteSize: 48,
  pageCount: 1,
});
const map = (): MediaMap => ({
  s6: { ...emptyMedia(), pdfs: [pdf('visible')] },
  s7: { ...emptyMedia(), pdfs: [pdf('hidden-pack')] },
  s8_1: { ...emptyMedia(), pdfs: [pdf('hidden-major')] },
});

describe('SECTION-PACKS.pdf contents', () => {
  it('leaves out packs of hidden sections and keeps visible ones', () => {
    const ids = collectOrderedPdfAttachments(withoutHiddenSections(map(), { ...emptySectionOverrides(), hidden: ['s7', 's8'] })).map((p) => p.id);
    expect(ids).toEqual(['visible']);
  });
  it('keeps every pack when nothing is hidden', () => {
    const ids = collectOrderedPdfAttachments(withoutHiddenSections(map(), null)).map((p) => p.id).sort();
    expect(ids).toEqual(['hidden-major', 'hidden-pack', 'visible']);
  });
});
