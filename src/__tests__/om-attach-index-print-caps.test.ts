// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import {
  attachmentIndexPrintTitle,
} from '@/lib/om-attach-index';
import type { SectionPdfAttachment, SectionTable } from '@/lib/om-media';
import { renderSectionTableHtml } from '@/lib/om-preview-media';

const ok = (id: string, fileName: string): SectionPdfAttachment => ({
  id, fileName, dataUrl: 'data:application/pdf;base64,' + 'A'.repeat(40), byteSize: 100, pageCount: 2,
});
const index = (rows: string[][], rowPdfIds?: (string | null)[]): SectionTable => ({
  id: 'idx1', title: '', headers: ['Attachment / Document', 'Page'], colWidths: [88, 12], variant: 'toc', rows,
  ...(rowPdfIds ? { rowPdfIds } : {}),
});

describe('print uppercases linked Index labels (display only)', () => {
  it('uppercases linked labels, leaves hand rows and stored rows as typed', () => {
    const tbl = index([['Hand mixed Case', 'X'], ['MCI – VFD – Cutsheet-A', 'X']], [null, 'p1']);
    const before = JSON.stringify(tbl);
    const html = renderSectionTableHtml(tbl, '#1565A3', undefined, undefined, [ok('p1', 'MCI-VFD-Cutsheet-A.pdf')]);
    expect(html).toContain('MCI – VFD – CUTSHEET-A');
    expect(html).not.toContain('Cutsheet-A');
    expect(html).toContain('Hand mixed Case');
    expect(JSON.stringify(tbl)).toBe(before);
  });
  it('keeps the [missing] flag lowercase after an uppercased label', () => {
    const gone: SectionPdfAttachment = { id: 'g', fileName: 'A-B-c.pdf', dataUrl: '', byteSize: 0, pageCount: null };
    expect(attachmentIndexPrintTitle('A – B – c', gone)).toBe('A – B – C [missing]');
  });
});
