import { describe, expect, it } from 'vitest';
import {
  OM_ATTACH_MAX_TOTAL_BYTES,
  OM_PUBLISH_MAX_BYTES_TOTAL,
  OM_PUBLISH_MAX_PDF_BYTES,
  assertPdfByteCap,
} from '@/lib/om-publish-caps';
import { PDF_ATTACH_MAX_BYTES, PDF_ATTACH_MAX_TOTAL_BYTES, totalAttachedPdfBytes } from '@/lib/om-media';

describe('attach-screen limits match Generate PDF', () => {
  it('one shared limit: 45 MB (decimal) per book, and per PDF', () => {
    expect(OM_ATTACH_MAX_TOTAL_BYTES).toBe(45_000_000);
    expect(PDF_ATTACH_MAX_BYTES).toBe(OM_ATTACH_MAX_TOTAL_BYTES);
    expect(PDF_ATTACH_MAX_TOTAL_BYTES).toBe(OM_ATTACH_MAX_TOTAL_BYTES);
  });

  it("so a full book's attachments fit Generate's budget (packs + output about the packs again)", () => {
    expect(() => assertPdfByteCap(PDF_ATTACH_MAX_BYTES, 'A.pdf')).not.toThrow();
    expect(2 * PDF_ATTACH_MAX_TOTAL_BYTES).toBeLessThan(OM_PUBLISH_MAX_BYTES_TOTAL);
    expect(PDF_ATTACH_MAX_BYTES).toBeLessThan(OM_PUBLISH_MAX_PDF_BYTES);
  });

  it('totals every attached PDF in the book', () => {
    const pdf = (byteSize: number) => ({ id: String(byteSize), fileName: 'a.pdf', dataUrl: '', byteSize, pageCount: 1 });
    expect(totalAttachedPdfBytes(undefined)).toBe(0);
    expect(
      totalAttachedPdfBytes({
        s6: { images: [], tables: [], pdfs: [pdf(10), pdf(20)] },
        s7: { images: [], tables: [], pdfs: [pdf(5)] },
        s8: { images: [], tables: [] },
      } as never)
    ).toBe(35);
  });
});
