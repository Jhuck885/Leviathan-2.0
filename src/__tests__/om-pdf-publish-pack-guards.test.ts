// Server-side pack guards in assemblePublishedPdf (moved from the removed client merge tests):
// an encrypted, truncated or corrupt attachment stops the publish with a per-file error.
import { describe, expect, it } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { assemblePublishedPdf, type PackInsert } from '@/lib/om-pdf-publish';
import type { SectionPdfAttachment } from '@/lib/om-media';

async function pdfBytes(pages: number): Promise<Uint8Array> {
  const d = await PDFDocument.create();
  for (let i = 0; i < pages; i++) d.addPage([200, 200]);
  return d.save({ useObjectStreams: false });
}
/** Valid PDF with an /Encrypt dictionary added to the trailer (pdf-lib cannot encrypt). */
async function encryptedPdf(): Promise<Uint8Array> {
  const s = Buffer.from(await pdfBytes(2)).toString('latin1').replace(
    '/Root',
    '/Encrypt << /Filter /Standard /V 1 /R 2 /O (x) /U (y) /P -4 >> /Root'
  );
  return new Uint8Array(Buffer.from(s, 'latin1'));
}
/** Stored-file pack: no session bytes, only a storage key (bytes come in via bytesByPdfId). */
function stored(id: string): SectionPdfAttachment {
  return { id, fileName: id + '.pdf', dataUrl: '', byteSize: 1, blob: { pathname: `om-pdfs/${id}.pdf`, size: 1 } };
}
async function publish(packs: Record<string, Uint8Array>) {
  const body = await pdfBytes(2);
  const inserts: PackInsert[] = [{ afterPageIndex: 0, sectionKey: 's6', pdfs: Object.keys(packs).map(stored) }];
  return assemblePublishedPdf(body, inserts, packs);
}

describe('assemblePublishedPdf pack guards (fail loud, no bytes)', () => {
  it('sanity: two good stored packs splice in order', async () => {
    const r = await publish({ a: await pdfBytes(2), b: await pdfBytes(3) });
    expect(r.ok).toBe(true);
    expect(r.errors).toEqual([]);
    expect(r.pageCount).toBe(2 + 2 + 3);
  });

  it('stops on an encrypted pack with a per-file error', async () => {
    const r = await publish({ good: await pdfBytes(1), enc: await encryptedPdf() });
    expect(r.ok).toBe(false);
    expect(r.bytes).toBeUndefined();
    expect(r.errors).toEqual([expect.stringMatching(/^enc\.pdf: PDF is encrypted/)]);
  });

  it('stops on a truncated pack (fewer pages readable than /Count)', async () => {
    const good = await pdfBytes(2);
    const r = await publish({ good: await pdfBytes(1), trunc: good.slice(0, Math.floor(good.length * 0.7)) });
    expect(r.ok).toBe(false);
    expect(r.bytes).toBeUndefined();
    expect(r.errors).toHaveLength(1);
    expect(r.errors[0]).toMatch(/^trunc\.pdf: PDF looks truncated or damaged: 1 of 2 pages/);
  });

  it('stops on a corrupt pack with exactly one error for that file', async () => {
    const corrupt = new Uint8Array(Buffer.from('not a pdf at all, just junk bytes here'));
    const r = await publish({ good: await pdfBytes(2), bad: corrupt });
    expect(r.ok).toBe(false);
    expect(r.bytes).toBeUndefined();
    expect(r.errors).toHaveLength(1);
    expect(r.errors[0]).toMatch(/^bad\.pdf: /);
  });
});
