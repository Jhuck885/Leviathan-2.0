import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { NextRequest } from 'next/server';

const { getMock, headMock, delMock, uploadMock, limitMock, NotFound, session } = vi.hoisted(() => ({
  limitMock: vi.fn(),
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
vi.mock('@/lib/user-rate-limit', () => ({ takeUserLimit: limitMock }));

import { PDFDocument } from 'pdf-lib';
import { POST } from '@/app/api/pdf-blobs/verify/route';
import { PdfInvalidError, uploadPdfAndScheduleSave, uploadPdfToBlob, verifyUploadedPdf } from '@/lib/pdf-blob-client';

const req = (body: unknown) =>
  new Request('http://x/api/pdf-blobs/verify', { method: 'POST', body: JSON.stringify(body) }) as unknown as NextRequest;
const stream = (text: string) => new Blob([text]).stream();

beforeEach(() => {
  session.email = 'writer@motorcontrols.com';
  process.env.BLOB_READ_WRITE_TOKEN = 'test-token';
  [getMock, headMock, delMock, uploadMock, limitMock].forEach((m) => m.mockReset());
  limitMock.mockResolvedValue(null);
});
afterEach(() => {
  delete process.env.BLOB_READ_WRITE_TOKEN;
  vi.unstubAllGlobals();
});

describe('POST /api/pdf-blobs/verify', () => {
  it('is limited per user like the upload token, before reading the file', async () => {
    limitMock.mockResolvedValue('Too many uploads in the last hour. Try again in 15 minutes.');
    const res = await POST(req({ pathname: 'om-pdfs/a-x.pdf' }));
    expect(res.status).toBe(429);
    expect(limitMock).toHaveBeenCalledWith('upload', 'writer@motorcontrols.com');
    expect(getMock).not.toHaveBeenCalled();
    expect(headMock).not.toHaveBeenCalled();
  });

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

  it('returns the page count read on the server', async () => {
    const doc = await PDFDocument.create();
    doc.addPage();
    doc.addPage([792, 612]);
    doc.addPage();
    const bytes = await doc.save();
    getMock
      .mockResolvedValueOnce({ statusCode: 206, stream: new Blob([bytes.slice(0, 16) as BlobPart]).stream() })
      .mockResolvedValueOnce({ statusCode: 200, stream: new Blob([bytes as BlobPart]).stream() });
    const res = await POST(req({ pathname: 'om-pdfs/three.pdf' }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, pageCount: 3 });
    expect(getMock.mock.calls[1][0]).toBe('om-pdfs/three.pdf');
  });

  it('a PDF whose pages cannot be counted still passes, with no count', async () => {
    getMock
      .mockResolvedValueOnce({ statusCode: 206, stream: stream('%PDF-1.7\n...') })
      .mockResolvedValueOnce({ statusCode: 200, stream: stream('%PDF-1.7\nbroken') });
    const res = await POST(req({ pathname: 'om-pdfs/broken.pdf' }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, pageCount: null });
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
    const fetchMock = vi.fn(async () => new Response('{"ok":true,"pageCount":7}', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const onPageCount = vi.fn();
    expect(await uploadPdfToBlob(file, { onPageCount })).toEqual({ pathname: 'om-pdfs/a-x.pdf', size: 10 });
    expect(fetchMock).toHaveBeenCalledWith('/api/pdf-blobs/verify', expect.objectContaining({ method: 'POST' }));
    expect(onPageCount).toHaveBeenCalledWith(7);
  });

  it('the scheduled save path hands the server page count back', async () => {
    const onPageCount = vi.fn();
    uploadMock.mockResolvedValueOnce({ pathname: 'om-pdfs/a-c.pdf' });
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{"ok":true,"pageCount":2}', { status: 200 })));
    const ref = await uploadPdfAndScheduleSave(file, { schedule: (fn) => fn(), requestSave: vi.fn(), onPageCount });
    expect(ref).toEqual({ pathname: 'om-pdfs/a-c.pdf', size: 10 });
    expect(onPageCount).toHaveBeenCalledWith(2);
  });

  it('verify gives the count only when it is a positive whole number', async () => {
    const f = (body: string) => vi.fn(async () => new Response(body, { status: 200 })) as unknown as typeof fetch;
    await expect(verifyUploadedPdf('om-pdfs/a.pdf', f('{"ok":true,"pageCount":12}'), noWait)).resolves.toBe(12);
    await expect(verifyUploadedPdf('om-pdfs/a.pdf', f('{"ok":true,"pageCount":null}'), noWait)).resolves.toBeNull();
    await expect(verifyUploadedPdf('om-pdfs/a.pdf', f('{"ok":true}'), noWait)).resolves.toBeNull();
    await expect(verifyUploadedPdf('om-pdfs/a.pdf', f('{"ok":true,"pageCount":0}'), noWait)).resolves.toBeNull();
    await expect(verifyUploadedPdf('om-pdfs/a.pdf', f('not json'), noWait)).resolves.toBeNull();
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

  const seq = (...outcomes: (number | 'net')[]) => {
    const calls = { n: 0 };
    const f = vi.fn(async () => {
      const o = outcomes[Math.min(calls.n++, outcomes.length - 1)];
      if (o === 'net') throw new TypeError('Failed to fetch');
      return new Response('{}', { status: o });
    }) as unknown as typeof fetch;
    return f;
  };
  const noWait = vi.fn(async () => {});

  it('404 then 200 passes after a retry', async () => {
    const f = seq(404, 200);
    await expect(verifyUploadedPdf('om-pdfs/a.pdf', f, noWait)).resolves.toBeNull();
    expect(f).toHaveBeenCalledTimes(2);
  });

  it('a persistent 404 still passes after two retries (500 ms, 1 s)', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const wait = vi.fn(async (ms: number) => void ms);
    const f = seq(404);
    await expect(verifyUploadedPdf('om-pdfs/a.pdf', f, wait)).resolves.toBeNull();
    expect(f).toHaveBeenCalledTimes(3);
    expect(wait.mock.calls.map((c) => c[0])).toEqual([500, 1000]);
    expect(warn.mock.calls[0][0]).not.toContain('om-pdfs');
    warn.mockRestore();
  });

  it('a 502 or a network error still passes', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    await expect(verifyUploadedPdf('om-pdfs/a.pdf', seq(502), noWait)).resolves.toBeNull();
    await expect(verifyUploadedPdf('om-pdfs/a.pdf', seq('net'), noWait)).resolves.toBeNull();
    warn.mockRestore();
  });

  it('a 415 rejects with PdfInvalidError', async () => {
    await expect(verifyUploadedPdf('om-pdfs/a.pdf', seq(415), noWait)).rejects.toBeInstanceOf(PdfInvalidError);
  });

  it('uploadPdfToBlob keeps the reference when verify is unavailable', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    uploadMock.mockResolvedValueOnce({ pathname: 'om-pdfs/a-y.pdf' });
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 502 })));
    expect(await uploadPdfToBlob(file)).toEqual({ pathname: 'om-pdfs/a-y.pdf', size: 10 });
    warn.mockRestore();
  });

  it('forwards onUploadProgress into @vercel/blob/client upload', async () => {
    const onUploadProgress = vi.fn();
    uploadMock.mockImplementationOnce(async (_path, _body, opts) => {
      opts?.onUploadProgress?.({ loaded: 5, total: 10, percentage: 50 });
      return { pathname: 'om-pdfs/a-z.pdf' };
    });
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{"ok":true}', { status: 200 })));
    expect(await uploadPdfToBlob(file, { onUploadProgress })).toEqual({
      pathname: 'om-pdfs/a-z.pdf',
      size: 10,
    });
    expect(onUploadProgress).toHaveBeenCalledWith({ loaded: 5, total: 10, percentage: 50 });
    expect(uploadMock.mock.calls[0][2]).toEqual(
      expect.objectContaining({
        access: 'private',
        handleUploadUrl: '/api/pdf-blobs/upload',
        contentType: 'application/pdf',
        onUploadProgress,
      })
    );
  });
});
