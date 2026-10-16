import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { NextRequest } from 'next/server';

const { getMock, handleUploadMock, session } = vi.hoisted(() => ({
  getMock: vi.fn(),
  handleUploadMock: vi.fn(),
  session: { email: null as string | null },
}));

vi.mock('next-auth', () => ({
  getServerSession: async () => (session.email ? { user: { email: session.email } } : null),
}));
vi.mock('@/lib/auth', () => ({ authOptions: {} }));
vi.mock('@vercel/blob', () => ({ get: getMock }));
vi.mock('@vercel/blob/client', () => ({ handleUpload: handleUploadMock }));

import { GET } from '@/app/api/pdf-blobs/file/route';
import { POST } from '@/app/api/pdf-blobs/upload/route';
import { isValidPdfBlobPathname } from '@/lib/pdf-blob-config';
import { hydratePdfBlobs } from '@/lib/pdf-blob-client';
import { emptyMedia, type MediaMap } from '@/lib/om-media';

const fileReq = (pathname: string) =>
  ({ nextUrl: new URL('http://x/api/pdf-blobs/file?pathname=' + encodeURIComponent(pathname)) }) as unknown as NextRequest;
const uploadReq = (body: unknown) =>
  new Request('http://x/api/pdf-blobs/upload', { method: 'POST', body: JSON.stringify(body) }) as unknown as NextRequest;
const tokenBody = { type: 'blob.generate-client-token', payload: { pathname: 'om-pdfs/a.pdf' } };

beforeEach(() => {
  session.email = 'writer@motorcontrols.com';
  process.env.BLOB_READ_WRITE_TOKEN = 'test-token';
  getMock.mockReset();
  handleUploadMock.mockReset();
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

  it('returns 404 when the blob is missing and streams it privately when found', async () => {
    getMock.mockResolvedValueOnce(null);
    expect((await GET(fileReq('om-pdfs/a.pdf'))).status).toBe(404);

    getMock.mockResolvedValueOnce({ statusCode: 200, stream: new Blob(['%PDF-1.7']).stream(), blob: {} });
    const res = await GET(fileReq('om-pdfs/a.pdf'));
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('application/pdf');
    expect(res.headers.get('cache-control')).toMatch(/private/);
    expect(await res.text()).toBe('%PDF-1.7');
    expect(getMock).toHaveBeenLastCalledWith('om-pdfs/a.pdf', { access: 'private' });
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
});
