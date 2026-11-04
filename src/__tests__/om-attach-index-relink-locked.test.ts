// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { mediaWithReconciledAttachIndex, reconcileAttachmentIndex, syncedRowPdfIds } from '@/lib/om-attach-index';
import { type SectionMedia, type SectionPdfAttachment, type SectionTable, withTableLocked } from '@/lib/om-media';
import { renderSectionTableHtml } from '@/lib/om-preview-media';

let n = 0;
const pdf = (fileName: string): SectionPdfAttachment => ({
  id: `p${++n}`, fileName, dataUrl: 'data:application/pdf;base64,' + 'A'.repeat(40), byteSize: 100, pageCount: 2,
});
const index = (rows: string[][], rowPdfIds?: (string | null)[]): SectionTable => ({
  id: 'idx1', title: '', headers: ['Attachment / Document', 'Page'], colWidths: [88, 12], variant: 'toc', rows,
  ...(rowPdfIds ? { rowPdfIds } : {}),
});

describe('M2: re-link a hand row with the same label', () => {
  it('links the existing hand row (case/space/dash-insensitive) and keeps its page', () => {
    const p = pdf('ACME-123-Pump.pdf');
    const t = reconcileAttachmentIndex(index([['acme -  123 — PUMP', '7']]), [p]);
    expect(t.rows).toEqual([['acme -  123 — PUMP', '7']]);
    expect(syncedRowPdfIds(t)).toEqual([p.id]);
  });
  it('3 remove/attach cycles leave exactly 1 row with the page kept', () => {
    let t = index([['ACME – 123 – Pump', '7']]);
    for (let c = 0; c < 3; c++) {
      const p = pdf('ACME-123-Pump.pdf');
      t = reconcileAttachmentIndex(t, [p]);
      expect(t.rows).toHaveLength(1);
      expect(syncedRowPdfIds(t)).toEqual([p.id]);
      t = reconcileAttachmentIndex(t, []); // remove
      expect(t.rows).toEqual([['ACME – 123 – Pump', '7']]);
      expect(syncedRowPdfIds(t)).toEqual([null]);
    }
  });
  it('3 cycles from a fresh linked row also stay at 1 row', () => {
    let t = index([['HAND', 'X']]);
    for (let c = 0; c < 3; c++) {
      t = reconcileAttachmentIndex(t, [pdf('MCI-VFD-Cutsheet-A.pdf')]);
      t = reconcileAttachmentIndex(t, []);
    }
    expect(t.rows.map((r) => r[0])).toEqual(['HAND', 'MCI – VFD – Cutsheet-A']);
  });
});

describe('M1/M3: never auto-create an Index', () => {
  it('section with no Index: attach creates none', () => {
    const m: SectionMedia = { images: [], tables: [], pdfs: [pdf('A-B-C.pdf')] } as unknown as SectionMedia;
    expect(mediaWithReconciledAttachIndex(m).tables).toHaveLength(0);
  });
  it('locked-only Index + attach => exactly one Index, storage untouched, each PDF prints once', () => {
    const locked = withTableLocked(index([['HAND', 'X']]), true);
    const ps = [pdf('MCI-VFD-Cutsheet-A.pdf'), pdf('MCI-Pump-Manual-B.pdf')];
    const m = { images: [], tables: [locked], pdfs: ps } as unknown as SectionMedia;
    const out = mediaWithReconciledAttachIndex(m);
    expect(out.tables).toHaveLength(1);
    expect(out.tables[0]).toEqual(locked);
    const html = renderSectionTableHtml(out.tables[0], '#1565A3', undefined, undefined, ps);
    for (const p of ps) expect(html.split(`data-pdf-id="${p.id}"`).length - 1).toBe(1);
  });
});
