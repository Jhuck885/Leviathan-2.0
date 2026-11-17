import { describe, expect, it } from 'vitest';
import {
  OM_PUBLISH_MAX_BYTES_TOTAL,
  OM_PUBLISH_MAX_PDF_BYTES,
  assertPdfByteCap,
} from '@/lib/om-publish-caps';
import { PDF_ATTACH_MAX_BYTES, PDF_ATTACH_MAX_TOTAL_BYTES, totalAttachedPdfBytes } from '@/lib/om-media';

describe('attach-screen limits match Generate PDF', () => {
  it('uses the publish limits: 80 MB per PDF, 100 MB in total', () => {
    expect(PDF_ATTACH_MAX_BYTES).toBe(OM_PUBLISH_MAX_PDF_BYTES);
    expect(PDF_ATTACH_MAX_BYTES).toBe(80_000_000);
    expect(PDF_ATTACH_MAX_TOTAL_BYTES).toBe(OM_PUBLISH_MAX_BYTES_TOTAL);
    expect(PDF_ATTACH_MAX_TOTAL_BYTES).toBe(100_000_000);
  });

  it('so anything the attach screen takes fits the publish per-PDF check', () => {
    expect(() => assertPdfByteCap(PDF_ATTACH_MAX_BYTES, 'A.pdf')).not.toThrow();
    expect(() => assertPdfByteCap(PDF_ATTACH_MAX_BYTES + 1, 'A.pdf')).toThrow(/max 80 MB/);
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
