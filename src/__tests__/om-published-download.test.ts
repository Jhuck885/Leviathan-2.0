// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { NextRequest } from 'next/server';

const { getMock, headMock, NotFound, session } = vi.hoisted(() => ({
  getMock: vi.fn(),
  headMock: vi.fn(),
  NotFound: class BlobNotFoundError extends Error {},
  session: { email: null as string | null },
}));

vi.mock('next-auth', () => ({
  getServerSession: async () => (session.email ? { user: { email: session.email } } : null),
}));
vi.mock('@/lib/auth', () => ({ authOptions: {} }));
vi.mock('@vercel/blob', () => ({ get: getMock, head: headMock, BlobNotFoundError: NotFound }));

import { GET, HEAD } from '@/app/api/om/published-pdf/route';
import {
  publishedPdfContentDisposition,
  publishedPdfDownloadHref,
} from '@/lib/om-published-download';
import { requestAttachPublish } from '@/lib/om-publish-attach-client';

const TITLE = 'MCI–TRT-9999997P01–E2E PHASE0–OMM–REV0.1';
const OUT = 'om-published/MCI_TRT-9999997P01_E2E_PHASE0_OMM_REV0.1-1-abc.pdf';

const req = (qs: string) =>
  ({ nextUrl: new URL('http://x/api/om/published-pdf?' + qs) }) as unknown as NextRequest;

beforeEach(() => {
  session.email = 'tester@example.com';
  process.env.BLOB_READ_WRITE_TOKEN = 'test-token';
  getMock.mockReset();
  headMock.mockReset();
});
afterEach(() => {
  delete process.env.BLOB_READ_WRITE_TOKEN;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('published PDF download route', () => {
  it('streams the stored PDF with the book file name, without buffering it', async () => {
    const stream = new ReadableStream<Uint8Array>({
      start(c) {
        c.enqueue(new TextEncoder().encode('%PDF-1.7 body'));
        c.close();
      },
    });
    getMock.mockResolvedValue({ statusCode: 200, stream, blob: { size: 13 } });
    const href = publishedPdfDownloadHref(OUT, TITLE);
    const res = await GET(req(href.split('?')[1]));
    expect(res.status).toBe(200);
    expect(getMock).toHaveBeenCalledWith(OUT, { access: 'private', useCache: false });
    expect(res.headers.get('content-type')).toBe('application/pdf');
    expect(res.headers.get('content-length')).toBe('13');
    const cd = res.headers.get('content-disposition') || '';
    expect(cd.startsWith('attachment;')).toBe(true);
    expect(cd).toContain("filename*=UTF-8''" + encodeURIComponent(TITLE + '.pdf'));
    expect(res.body).toBe(stream);
  });

  it('refuses signed-out users, other prefixes and path tricks', async () => {
    session.email = null;
    expect((await GET(req('pathname=' + encodeURIComponent(OUT)))).status).toBe(401);
    session.email = 'tester@example.com';
    expect((await GET(req('pathname=om-pdfs%2Fpack.pdf'))).status).toBe(400);
    expect((await GET(req('pathname=om-published%2F..%2Fom-pdfs%2Fx.pdf'))).status).toBe(400);
    delete process.env.BLOB_READ_WRITE_TOKEN;
    expect((await GET(req('pathname=' + encodeURIComponent(OUT)))).status).toBe(503);
    expect(getMock).not.toHaveBeenCalled();
  });

  it('HEAD reports a missing output as 404', async () => {
    headMock.mockRejectedValue(new NotFound('gone'));
    expect((await HEAD(req('pathname=' + encodeURIComponent(OUT)))).status).toBe(404);
    headMock.mockResolvedValue({ size: 99 });
    const ok = await HEAD(req('pathname=' + encodeURIComponent(OUT)));
    expect(ok.status).toBe(200);
    expect(ok.headers.get('content-length')).toBe('99');
  });

  it('keeps an ASCII fallback name and strips header-breaking characters', () => {
    const cd = publishedPdfContentDisposition('A–B "x"\r\nC');
    expect(cd).toMatch(/^attachment; filename="A_B _x_C\.pdf"; filename\*=UTF-8''/);
    expect(cd).not.toMatch(/[\r\n]/);
  });
});

describe('requestAttachPublish download', () => {
  it('hands the stored PDF to a native download and never reads its bytes', async () => {
    const calls: Array<{ url: string; method: string }> = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        calls.push({ url, method: init?.method || 'GET' });
        if (url === '/api/om/publish-attach') {
          return new Response(
            JSON.stringify({ ok: true, pageCount: 7, fileCount: 1, url: 'https://signed.example/out', pathname: OUT }),
            { status: 200 }
          );
        }
        return new Response(null, { status: 200 });
      })
    );
    const clicks: Array<{ href: string; download: string }> = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      clicks.push({ href: this.getAttribute('href') || '', download: this.download });
    });
    const r = await requestAttachPublish({ title: TITLE, printCss: '', htmlBody: '<p>x</p>', packs: [] });
    expect(r.pageCount).toBe(7);
    expect(calls.map((c) => `${c.method} ${c.url}`)).toEqual([
      'POST /api/om/publish-attach',
      `HEAD ${publishedPdfDownloadHref(OUT, TITLE)}`,
    ]);
    expect(calls.some((c) => c.url.startsWith('https://signed.example'))).toBe(false);
    expect(clicks).toEqual([{ href: publishedPdfDownloadHref(OUT, TITLE), download: `${TITLE}.pdf` }]);
  });

  it('stops loud when the stored output is not there', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) =>
        url === '/api/om/publish-attach'
          ? new Response(JSON.stringify({ ok: true, url: 'https://signed.example/out', pathname: OUT }), { status: 200 })
          : new Response(null, { status: 404 })
      )
    );
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    await expect(
      requestAttachPublish({ title: TITLE, printCss: '', htmlBody: '<p>x</p>', packs: [] })
    ).rejects.toThrow('Publish stopped. Signed download failed (HTTP 404).');
    expect(click).not.toHaveBeenCalled();
  });
});
