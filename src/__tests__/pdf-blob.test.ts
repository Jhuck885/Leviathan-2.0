import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { NextRequest } from 'next/server';

const { getMock, handleUploadMock, delMock, headMock, issueMock, presignMock, NotFound, session, savedBooks } = vi.hoisted(() => ({
  headMock: vi.fn(),
  NotFound: class BlobNotFoundError extends Error {},
  getMock: vi.fn(),
  handleUploadMock: vi.fn(),
  delMock: vi.fn(),
  issueMock: vi.fn(),
  presignMock: vi.fn(),
  session: { email: null as string | null },
  savedBooks: { rows: [] as unknown[] },
}));

vi.mock('@/lib/user-rate-limit', () => ({ takeUserLimit: async () => null }));
vi.mock('next-auth', () => ({
  getServerSession: async () => (session.email ? { user: { email: session.email } } : null),
}));
vi.mock('@/lib/auth', () => ({ authOptions: {} }));
vi.mock('@vercel/blob', () => ({
  get: getMock,
  del: delMock,
  head: headMock,
  issueSignedToken: issueMock,
  presignUrl: presignMock,
  BlobNotFoundError: NotFound,
}));
vi.mock('@vercel/blob/client', () => ({ handleUpload: handleUploadMock }));
vi.mock('@/lib/prisma', () => ({
  isDatabaseConfigured: () => true,
  prisma: { omManualDraft: { findMany: async () => savedBooks.rows } },
}));

import { DELETE, GET } from '@/app/api/pdf-blobs/file/route';
import { POST } from '@/app/api/pdf-blobs/upload/route';
import { PDF_BLOB_DELETE_MAX_AGE_MS, hasPdfMagic, isValidPdfBlobPathname } from '@/lib/pdf-blob-config';
import { OWNER_EMAIL, PDF_ATTACH_REMOVE_FORBIDDEN_MESSAGE } from '@/lib/owner';
import {
  _fetchPdfDataUrlForTest,
  _trackUploadedForTest,
  deleteUnsavedPdfBlob,
  hydratePdfBlobs,
  markPdfBlobsSaved,
} from '@/lib/pdf-blob-client';
import { emptyMedia, type MediaMap } from '@/lib/om-media';

const fileReq = (pathname: string) =>
  ({ nextUrl: new URL('http://x/api/pdf-blobs/file?pathname=' + encodeURIComponent(pathname)) }) as unknown as NextRequest;
const uploadReq = (body: unknown) =>
  new Request('http://x/api/pdf-blobs/upload', { method: 'POST', body: JSON.stringify(body) }) as unknown as NextRequest;
const tokenBody = { type: 'blob.generate-client-token', payload: { pathname: 'om-pdfs/a.pdf' } };

beforeEach(() => {
  session.email = 'writer@motorcontrols.com';
  process.env.BLOB_READ_WRITE_TOKEN = 'test-token';
  [getMock, handleUploadMock, delMock, headMock, issueMock, presignMock].forEach((m) => m.mockReset());
  issueMock.mockResolvedValue({ delegationToken: 'd', clientSigningToken: 'c', validUntil: 0 });
  presignMock.mockResolvedValue({ presignedUrl: 'https://store.private.blob.vercel-storage.com/om-pdfs/a.pdf?sig=x' });
});
afterEach(() => {
  delete process.env.BLOB_READ_WRITE_TOKEN;
});

describe('GET /api/pdf-blobs/file', () => {
  it('requires a signed-in user', async () => {
    session.email = null;
    expect((await GET(fileReq('om-pdfs/a.pdf'))).status).toBe(401);
    expect(getMock).not.toHaveBeenCalled();
  });

  it('returns a clear 503 when BLOB_READ_WRITE_TOKEN is missing', async () => {
    delete process.env.BLOB_READ_WRITE_TOKEN;
    const res = await GET(fileReq('om-pdfs/a.pdf'));
    expect(res.status).toBe(503);
    expect((await res.json()).error).toMatch(/BLOB_READ_WRITE_TOKEN/);
  });

  it('rejects pathnames outside the PDF prefix', async () => {
    for (const p of ['other/a.pdf', 'om-pdfs/../x.pdf', 'om-pdfs/a.txt']) {
      expect((await GET(fileReq(p))).status).toBe(400);
    }
    expect(getMock).not.toHaveBeenCalled();
  });

  it('returns 404 when the blob is missing', async () => {
    getMock.mockResolvedValueOnce(null);
    expect((await GET(fileReq('om-pdfs/a.pdf'))).status).toBe(404);
    expect(presignMock).not.toHaveBeenCalled();
  });

  it('returns 404 (generic body) for a just-deleted blob that still answers with an empty body', async () => {
    getMock.mockResolvedValueOnce({ statusCode: 200, stream: new Blob([]).stream(), blob: {} });
    headMock.mockRejectedValueOnce(new NotFound());
    const res = await GET(fileReq('om-pdfs/gone.pdf'));
    expect(res.status).toBe(404);
    const body = await res.json();
    expect(body).toEqual({ error: 'PDF not found' });
    expect(JSON.stringify(body)).not.toContain('om-pdfs');
    expect(presignMock).not.toHaveBeenCalled();
  });

  it('returns 415 (generic body) for a stored file without the %PDF header (b)', async () => {
    getMock.mockResolvedValueOnce({ statusCode: 206, stream: new Blob(['<html>nope</html>']).stream(), blob: {} });
    headMock.mockResolvedValueOnce({ uploadedAt: new Date(), size: 17 });
    const res = await GET(fileReq('om-pdfs/a.pdf'));
    expect(res.status).toBe(415);
    const body = await res.json();
    expect(body.error).toMatch(/not a PDF/);
    expect(JSON.stringify(body)).not.toContain('om-pdfs');
    expect(presignMock).not.toHaveBeenCalled();
  });

  it('refuses library/ and other prefixes before touching the store', async () => {
    session.email = OWNER_EMAIL; // DELETE owner-gates before pathname
    for (const p of ['library/cutsheet.pdf', 'library/om-pdfs/a.pdf']) {
      expect((await GET(fileReq(p))).status).toBe(400);
      expect((await DELETE(fileReq(p))).status).toBe(400);
    }
    expect(getMock).not.toHaveBeenCalled();
    expect(headMock).not.toHaveBeenCalled();
    expect(delMock).not.toHaveBeenCalled();
  });

  it('returns a short-lived GET-only signed URL scoped to the pathname (G1)', async () => {
    getMock.mockResolvedValueOnce({ statusCode: 206, stream: new Blob(['%PDF-1.7\n...']).stream(), blob: {} });
    const before = Date.now();
    const res = await GET(fileReq('om-pdfs/a.pdf'));
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toMatch(/no-store/);
    const json = await res.json();
    expect(json.url).toMatch(/sig=/);
    expect(getMock).toHaveBeenCalledWith('om-pdfs/a.pdf', { access: 'private', headers: { Range: 'bytes=0-1028' } });
    const issued = issueMock.mock.calls[0][0];
    expect(issued.pathname).toBe('om-pdfs/a.pdf');
    expect(issued.operations).toEqual(['get']);
    expect(issued.validUntil - before).toBeLessThanOrEqual(5 * 60 * 1000 + 1000);
    expect(presignMock.mock.calls[0][1]).toMatchObject({ operation: 'get', pathname: 'om-pdfs/a.pdf', access: 'private' });
  });
});

describe('DELETE /api/pdf-blobs/file (G2)', () => {
  const delReq = (p: string) => fileReq(p);

  it('requires a session, owner, the token, and an om-pdfs/ pathname', async () => {
    session.email = null;
    expect((await DELETE(delReq('om-pdfs/a.pdf'))).status).toBe(401);
    session.email = 'writer@motorcontrols.com';
    expect((await DELETE(delReq('other/a.pdf'))).status).toBe(403);
    session.email = OWNER_EMAIL;
    expect((await DELETE(delReq('other/a.pdf'))).status).toBe(400);
    delete process.env.BLOB_READ_WRITE_TOKEN;
    expect((await DELETE(delReq('om-pdfs/a.pdf'))).status).toBe(503);
    expect(delMock).not.toHaveBeenCalled();
  });

  it('deletes a fresh blob', async () => {
    session.email = OWNER_EMAIL;
    headMock.mockResolvedValueOnce({ uploadedAt: new Date(Date.now() - 5 * 60 * 1000) });
    const res = await DELETE(delReq('om-pdfs/a.pdf'));
    expect(res.status).toBe(200);
    expect(headMock).toHaveBeenCalledWith('om-pdfs/a.pdf');
    expect(delMock).toHaveBeenCalledWith('om-pdfs/a.pdf');
  });

  it('keeps a fresh blob that a saved book already names (409)', async () => {
    session.email = OWNER_EMAIL;
    savedBooks.rows = [{ id: 'd1', fields: { s1: '<a href="om-pdfs/a.pdf">spec</a>' } }];
    headMock.mockResolvedValueOnce({ uploadedAt: new Date(Date.now() - 5 * 60 * 1000) });
    const res = await DELETE(delReq('om-pdfs/a.pdf'));
    savedBooks.rows = [];
    expect(res.status).toBe(409);
    expect(delMock).not.toHaveBeenCalled();
  });

  it('deletes a fresh blob when saved books name only other PDFs', async () => {
    session.email = OWNER_EMAIL;
    savedBooks.rows = [{ id: 'd1', mediaMap: { s1: { pdf: 'om-pdfs/b.pdf' } } }];
    headMock.mockResolvedValueOnce({ uploadedAt: new Date(Date.now() - 5 * 60 * 1000) });
    const res = await DELETE(delReq('om-pdfs/a.pdf'));
    savedBooks.rows = [];
    expect(res.status).toBe(200);
    expect(delMock).toHaveBeenCalledWith('om-pdfs/a.pdf');
  });

  it('refuses an old blob with 409 and does not delete it', async () => {
    session.email = OWNER_EMAIL;
    headMock.mockResolvedValueOnce({ uploadedAt: new Date(Date.now() - PDF_BLOB_DELETE_MAX_AGE_MS - 60_000) });
    expect((await DELETE(delReq('om-pdfs/a.pdf'))).status).toBe(409);
    expect(delMock).not.toHaveBeenCalled();
  });

  it('returns 404 for a missing blob', async () => {
    session.email = OWNER_EMAIL;
    headMock.mockRejectedValueOnce(new NotFound('missing'));
    expect((await DELETE(delReq('om-pdfs/a.pdf'))).status).toBe(404);
    expect(delMock).not.toHaveBeenCalled();
  });

  it('refuses a non-owner with 403 and does not delete', async () => {
    session.email = 'writer@motorcontrols.com';
    const res = await DELETE(delReq('om-pdfs/a.pdf'));
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: PDF_ATTACH_REMOVE_FORBIDDEN_MESSAGE });
    expect(delMock).not.toHaveBeenCalled();
    expect(headMock).not.toHaveBeenCalled();
  });
});

describe('POST /api/pdf-blobs/upload', () => {
  it('requires a signed-in user', async () => {
    session.email = null;
    expect((await POST(uploadReq(tokenBody))).status).toBe(401);
    expect(handleUploadMock).not.toHaveBeenCalled();
  });

  it('returns a clear 503 when BLOB_READ_WRITE_TOKEN is missing', async () => {
    delete process.env.BLOB_READ_WRITE_TOKEN;
    const res = await POST(uploadReq(tokenBody));
    expect(res.status).toBe(503);
    expect((await res.json()).error).toMatch(/BLOB_READ_WRITE_TOKEN/);
  });

  it('issues tokens only for PDFs under the prefix, with a random suffix', async () => {
    handleUploadMock.mockImplementation(async ({ onBeforeGenerateToken }) => {
      const opts = await onBeforeGenerateToken('om-pdfs/a.pdf', null, false);
      await expect(onBeforeGenerateToken('elsewhere/a.pdf', null, false)).rejects.toThrow();
      return { type: 'blob.generate-client-token', clientToken: 't', opts };
    });
    const res = await POST(uploadReq(tokenBody));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.opts.allowedContentTypes).toEqual(['application/pdf']);
    expect(json.opts.addRandomSuffix).toBe(true);
    // The store refuses anything over the 45 MB attachment limit (no oversized files kept).
    expect(json.opts.maximumSizeInBytes).toBe(45_000_000);
  });

  it('returns a generic error and logs details server-side (c)', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    handleUploadMock.mockRejectedValueOnce(new Error('internal store detail xyz'));
    const res = await POST(uploadReq(tokenBody));
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toBe('Could not start the PDF upload.');
    expect(JSON.stringify(json)).not.toMatch(/xyz/);
    expect(String(log.mock.calls[0])).toMatch(/xyz/);
    log.mockRestore();
  });
});

describe('pdf blob helpers', () => {
  it('validates pathnames', () => {
    expect(isValidPdfBlobPathname('om-pdfs/pump-cutsheet-x1.pdf')).toBe(true);
    expect(isValidPdfBlobPathname('om-pdfs//a.pdf')).toBe(false);
    expect(isValidPdfBlobPathname(null)).toBe(false);
  });

  it('hydrates blob-only PDFs, keeps local bytes, and reports fetch errors per file', async () => {
    const local = 'data:application/pdf;base64,' + 'A'.repeat(40);
    const map: MediaMap = {
      s6: {
        ...emptyMedia(),
        pdfs: [
          { id: '1', fileName: 'ok.pdf', dataUrl: '', byteSize: 1, blob: { pathname: 'om-pdfs/ok.pdf', size: 1 } },
          { id: '2', fileName: 'gone.pdf', dataUrl: '', byteSize: 1, blob: { pathname: 'om-pdfs/gone.pdf', size: 1 } },
          { id: '3', fileName: 'local.pdf', dataUrl: local, byteSize: 1, blob: { pathname: 'om-pdfs/l.pdf', size: 1 } },
          { id: '4', fileName: 'old.pdf', dataUrl: local, byteSize: 1 },
        ],
      },
    };
    const fetcher = vi.fn(async (p: string) => {
      if (p.includes('gone')) throw new Error('PDF not found');
      return 'data:application/pdf;base64,FETCHED' + 'B'.repeat(40);
    });
    const { mediaMap, errors } = await hydratePdfBlobs(map, fetcher);
    const pdfs = mediaMap.s6.pdfs!;
    expect(pdfs[0].dataUrl).toMatch(/FETCHED/);
    expect(pdfs[1].dataUrl).toBe('');
    expect(pdfs[2].dataUrl).toBe(local);
    expect(pdfs[3].dataUrl).toBe(local);
    expect(errors).toEqual(['gone.pdf: PDF not found']);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('checks the %PDF magic bytes', () => {
    const enc = (t: string) => new TextEncoder().encode(t);
    expect(hasPdfMagic(enc('%PDF-1.7 rest'))).toBe(true);
    expect(hasPdfMagic(enc('\n\n%PDF-1.4'))).toBe(true);
    expect(hasPdfMagic(enc('<html>'))).toBe(false);
    expect(hasPdfMagic(new Uint8Array())).toBe(false);
  });

  it('downloads via the signed URL and rejects non-PDF bytes (G1, b)', async () => {
    const pdf = new TextEncoder().encode('%PDF-1.7 body');
    const fetcher = vi.fn(async (url: string) =>
      url.startsWith('/api/')
        ? new Response(JSON.stringify({ url: 'https://signed.example/x' }), { status: 200 })
        : new Response(pdf, { status: 200 })
    ) as unknown as typeof fetch;
    const dataUrl = await _fetchPdfDataUrlForTest('om-pdfs/a.pdf', fetcher);
    expect(dataUrl).toBe('data:application/pdf;base64,' + Buffer.from(pdf).toString('base64'));
    expect((fetcher as unknown as ReturnType<typeof vi.fn>).mock.calls[1][0]).toBe('https://signed.example/x');

    const bad = vi.fn(async (url: string) =>
      url.startsWith('/api/')
        ? new Response(JSON.stringify({ url: 'https://signed.example/x' }), { status: 200 })
        : new Response('<html>', { status: 200 })
    ) as unknown as typeof fetch;
    await expect(_fetchPdfDataUrlForTest('om-pdfs/a.pdf', bad)).rejects.toThrow(/not a PDF/);
  });

  it('deletes only unsaved session uploads, best-effort (G2)', async () => {
    const ok = vi.fn(async () => new Response('{}', { status: 200 })) as unknown as typeof fetch;
    expect(await deleteUnsavedPdfBlob('om-pdfs/never-uploaded.pdf', ok)).toBe(false);
    expect(ok).not.toHaveBeenCalled();

    _trackUploadedForTest('om-pdfs/fresh.pdf');
    expect(await deleteUnsavedPdfBlob('om-pdfs/fresh.pdf', ok)).toBe(true);

    _trackUploadedForTest('om-pdfs/saved.pdf');
    markPdfBlobsSaved();
    expect(await deleteUnsavedPdfBlob('om-pdfs/saved.pdf', ok)).toBe(false);

    _trackUploadedForTest('om-pdfs/net.pdf');
    const boom = vi.fn(async () => { throw new Error('offline'); }) as unknown as typeof fetch;
    await expect(deleteUnsavedPdfBlob('om-pdfs/net.pdf', boom)).resolves.toBe(false);
  });
});
