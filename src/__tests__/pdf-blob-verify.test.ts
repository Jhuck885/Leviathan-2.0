import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { NextRequest } from 'next/server';

const { getMock, headMock, delMock, uploadMock, NotFound, session } = vi.hoisted(() => ({
  getMock: vi.fn(),
  headMock: vi.fn(),
  delMock: vi.fn(),
  uploadMock: vi.fn(),
  NotFound: class BlobNotFoundError extends Error {},
  session: { email: null as string | null },
}));

vi.mock('next-auth', () => ({
  getServerSession: async () => (session.email ? { user: { email: session.email } } : null),
}));
vi.mock('@/lib/auth', () => ({ authOptions: {} }));
vi.mock('@vercel/blob', () => ({ get: getMock, head: headMock, del: delMock, BlobNotFoundError: NotFound }));
vi.mock('@vercel/blob/client', () => ({ upload: uploadMock }));

import { POST } from '@/app/api/pdf-blobs/verify/route';
import { PdfInvalidError, uploadPdfAndScheduleSave, uploadPdfToBlob, verifyUploadedPdf } from '@/lib/pdf-blob-client';

const req = (body: unknown) =>
  new Request('http://x/api/pdf-blobs/verify', { method: 'POST', body: JSON.stringify(body) }) as unknown as NextRequest;
const stream = (text: string) => new Blob([text]).stream();

beforeEach(() => {
  session.email = 'writer@motorcontrols.com';
  process.env.BLOB_READ_WRITE_TOKEN = 'test-token';
  [getMock, headMock, delMock, uploadMock].forEach((m) => m.mockReset());
});
afterEach(() => {
  delete process.env.BLOB_READ_WRITE_TOKEN;
  vi.unstubAllGlobals();
});

describe('POST /api/pdf-blobs/verify', () => {
  it('requires a signed-in user', async () => {
    session.email = null;
    expect((await POST(req({ pathname: 'om-pdfs/a.pdf' }))).status).toBe(401);
    expect(getMock).not.toHaveBeenCalled();
  });

  it('passes a real PDF and keeps it', async () => {
    getMock.mockResolvedValueOnce({ statusCode: 206, stream: stream('%PDF-1.7\n...') });
    const res = await POST(req({ pathname: 'om-pdfs/a.pdf' }));
    expect(res.status).toBe(200);
    expect(delMock).not.toHaveBeenCalled();
  });

  it('deletes a non-PDF and returns 415 with a generic body', async () => {
    getMock.mockResolvedValueOnce({ statusCode: 206, stream: stream('not a pdf') });
    headMock.mockResolvedValueOnce({ uploadedAt: new Date(), size: 9 });
    const res = await POST(req({ pathname: 'om-pdfs/fake.pdf' }));
    expect(res.status).toBe(415);
    expect(JSON.stringify(await res.json())).not.toContain('om-pdfs');
    expect(delMock).toHaveBeenCalledWith('om-pdfs/fake.pdf');
  });

  it('refuses library/ and other paths without touching the store', async () => {
    for (const p of ['library/cutsheet.pdf', 'other/a.pdf', 'om-pdfs/../library/a.pdf', 42]) {
      expect((await POST(req({ pathname: p }))).status).toBe(400);
    }
    expect(getMock).not.toHaveBeenCalled();
    expect(delMock).not.toHaveBeenCalled();
  });
});

describe('client upload + verify', () => {
  const file = { name: 'a.pdf', size: 10 } as File;

  it('a valid PDF returns the blob reference', async () => {
    uploadMock.mockResolvedValueOnce({ pathname: 'om-pdfs/a-x.pdf' });
    const fetchMock = vi.fn(async () => new Response('{"ok":true}', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    expect(await uploadPdfToBlob(file)).toEqual({ pathname: 'om-pdfs/a-x.pdf', size: 10 });
    expect(fetchMock).toHaveBeenCalledWith('/api/pdf-blobs/verify', expect.objectContaining({ method: 'POST' }));
  });

  it('a non-PDF throws PdfInvalidError (no reference)', async () => {
    uploadMock.mockResolvedValueOnce({ pathname: 'om-pdfs/fake-x.pdf' });
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 415 })));
    await expect(uploadPdfToBlob(file)).rejects.toBeInstanceOf(PdfInvalidError);
  });

  it('no draft save is requested when verify fails', async () => {
    const requestSave = vi.fn();
    await expect(
      uploadPdfAndScheduleSave(file, {
        upload: async () => {
          throw new PdfInvalidError();
        },
        schedule: (fn) => fn(),
        requestSave,
      })
    ).rejects.toBeInstanceOf(PdfInvalidError);
    expect(requestSave).not.toHaveBeenCalled();
  });

  it('other verify failures are ordinary errors', async () => {
    const f = vi.fn(async () => new Response('{}', { status: 502 })) as unknown as typeof fetch;
    await expect(verifyUploadedPdf('om-pdfs/a.pdf', f)).rejects.not.toBeInstanceOf(PdfInvalidError);
  });
});
