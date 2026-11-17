// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { loadLocalMediaMirror, saveLocalMediaMirror, withoutStoredPdfBytes } from '@/lib/om-local-media';
import type { MediaMap, SectionPdfAttachment } from '@/lib/om-media';

const bytes = 'data:application/pdf;base64,' + 'A'.repeat(4000);
const stored: SectionPdfAttachment = {
  id: 'p1',
  fileName: 'Stored.pdf',
  dataUrl: bytes,
  byteSize: 3000,
  pageCount: 2,
  blob: { pathname: 'om-pdfs/stored-x.pdf', size: 3000 },
};
const sessionOnly: SectionPdfAttachment = { id: 'p2', fileName: 'Session.pdf', dataUrl: bytes, byteSize: 3000, pageCount: 1 };

afterEach(() => localStorage.clear());

describe('local media backup keeps no PDF bytes for stored PDFs', () => {
  it('drops the bytes of a stored PDF and keeps its reference and details', () => {
    const map: MediaMap = { s6: { images: [], tables: [], alerts: [], pdfs: [stored] } };
    saveLocalMediaMirror('DOC-1', map);
    const raw = localStorage.getItem('mci_om_media_DOC-1')!;
    expect(raw).not.toContain('AAAA');
    expect(loadLocalMediaMirror('DOC-1')!.s6.pdfs![0]).toEqual({ ...stored, dataUrl: '' });
    expect(map.s6.pdfs![0].dataUrl).toBe(bytes); // the live map is not changed
  });

  it('keeps the bytes of a PDF whose upload failed (only copy until it is stored)', () => {
    saveLocalMediaMirror('DOC-2', { s6: { images: [], tables: [], alerts: [], pdfs: [sessionOnly] } });
    expect(loadLocalMediaMirror('DOC-2')!.s6.pdfs![0].dataUrl).toBe(bytes);
  });

  it('returns the same map when there is nothing to drop', () => {
    const map: MediaMap = { s6: { images: [], tables: [], alerts: [], pdfs: [{ ...stored, dataUrl: '' }] } };
    expect(withoutStoredPdfBytes(map)).toBe(map);
  });
});

describe('draft merge with an older local copy', () => {
  it('does not put base64 back for a stored PDF; a session-only PDF still gets its bytes', async () => {
    const { mergeMediaMaps } = await import('@/lib/om-draft-merge');
    const { emptyMedia } = await import('@/lib/om-media');
    const bytes = 'data:application/pdf;base64,' + 'A'.repeat(200);
    const storedRef = { id: 's', fileName: 'S.pdf', dataUrl: '', byteSize: 9, pageCount: 1, blob: { pathname: 'om-pdfs/s.pdf', size: 9 } };
    const sessionOnly = { id: 'l', fileName: 'L.pdf', dataUrl: '', byteSize: 9, pageCount: 1 };
    const server = { s6: { ...emptyMedia(), pdfs: [storedRef, sessionOnly] } };
    const oldMirror = { s6: { ...emptyMedia(), pdfs: [{ ...storedRef, dataUrl: bytes }, { ...sessionOnly, dataUrl: bytes }] } };
    const merged = mergeMediaMaps(server as never, oldMirror as never).s6.pdfs!;
    expect(merged.find((p) => p.id === 's')!.dataUrl).toBe('');
    expect(merged.find((p) => p.id === 's')!.blob?.pathname).toBe('om-pdfs/s.pdf');
    expect(merged.find((p) => p.id === 'l')!.dataUrl).toBe(bytes);
  });
});
