import { describe, expect, it } from 'vitest';
import { OM_PUBLISH_MAX_PDF_BYTES, assertPdfByteCap, attachOverPublishCapNotice } from '@/lib/om-publish-caps';
import { PDF_ATTACH_MAX_BYTES } from '@/lib/om-media';

describe('attaching a PDF Generate PDF could not include', () => {
  it('says nothing up to the publish limit', () => {
    expect(attachOverPublishCapNotice(1_000_000)).toBeNull();
    expect(attachOverPublishCapNotice(OM_PUBLISH_MAX_PDF_BYTES)).toBeNull();
  });

  it('asks first above it, in the same MB the publish error uses', () => {
    const msg = attachOverPublishCapNotice(81_500_000);
    expect(msg).toBe(
      'This PDF is 81.5 MB. Generate PDF takes attached PDFs up to 80 MB each, so it would stop at this one.\n\nAttach it anyway?'
    );
    expect(() => assertPdfByteCap(81_500_000, 'A.pdf')).toThrow(/81\.5 MB \(max 80 MB\)/);
  });

  it('covers every size the upload allows above the publish limit', () => {
    expect(PDF_ATTACH_MAX_BYTES).toBeGreaterThan(OM_PUBLISH_MAX_PDF_BYTES);
    expect(attachOverPublishCapNotice(OM_PUBLISH_MAX_PDF_BYTES + 1)).not.toBeNull();
    expect(attachOverPublishCapNotice(PDF_ATTACH_MAX_BYTES)).not.toBeNull();
  });
});
