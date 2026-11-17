/**
 * /api/om/publish-attach must return the fail-loud deadline message (422), not a bare 500.
 * @vitest-environment node
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { publishDeadlineError } from '@/lib/om-publish-caps';

let sessionEmail: string | null = 'user@motorcontrols.com';
const publishAttachBook = vi.fn();

let limitMessage: string | null = null;
const takeUserLimit = vi.fn(async () => limitMessage);
vi.mock('@/lib/user-rate-limit', () => ({ takeUserLimit: (...a: unknown[]) => takeUserLimit(...(a as [])) }));
vi.mock('next-auth', () => ({
  getServerSession: async () => (sessionEmail ? { user: { email: sessionEmail } } : null),
}));
vi.mock('@/lib/auth', () => ({ authOptions: {} }));
vi.mock('@/lib/om-publish-attach-server', () => ({
  publishAttachBook: (...args: unknown[]) => publishAttachBook(...args),
}));
vi.mock('@/lib/pdf-blob-config', async () => {
  const actual = await vi.importActual<typeof import('@/lib/pdf-blob-config')>('@/lib/pdf-blob-config');
  return { ...actual, pdfBlobConfigured: () => false };
});

import { POST } from '@/app/api/om/publish-attach/route';
import type { NextRequest } from 'next/server';

function req(body: unknown): NextRequest {
  const r = new Request('http://localhost/api/om/publish-attach', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return r as unknown as NextRequest;
}

const baseBody = {
  title: 'MCI-FB-9999997-OMM-REV0',
  printCss: '@page{size:letter}',
  htmlBody: '<p>hi</p>',
  packs: [
    {
      id: 'a',
      fileName: 'A.pdf',
      sectionKey: 's8',
      sectionNum: '8',
      pathname: 'om-pdfs/a.pdf',
      pageCount: 1,
    },
  ],
};

beforeEach(() => {
  sessionEmail = 'user@motorcontrols.com';
  publishAttachBook.mockReset();
  limitMessage = null;
  takeUserLimit.mockClear();
});

describe('POST /api/om/publish-attach per-user limit', () => {
  it('answers 429 with the wait message and does not render', async () => {
    limitMessage = 'Too many PDF generations in the last hour. Try again in 15 minutes.';
    const res = await POST(req(baseBody));
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({ ok: false, error: limitMessage, errors: [limitMessage] });
    expect(publishAttachBook).not.toHaveBeenCalled();
    expect(takeUserLimit).toHaveBeenCalledWith('publish', 'user@motorcontrols.com');
  });

  it('counts the render under the signed-in user', async () => {
    publishAttachBook.mockResolvedValue({ ok: false, errors: ['x'] });
    await POST(req(baseBody));
    expect(takeUserLimit).toHaveBeenCalledWith('publish', 'user@motorcontrols.com');
    expect(publishAttachBook).toHaveBeenCalledTimes(1);
    // The stored output goes under the signed-in user's own folder.
    expect(publishAttachBook.mock.calls[0][0]).toMatchObject({ ownerEmail: 'user@motorcontrols.com' });
  });
});

describe('POST /api/om/publish-attach deadline', () => {
  it('returns 422 with fail-loud deadline when publishAttachBook returns ok:false', async () => {
    const msg = publishDeadlineError(270_000).message;
    publishAttachBook.mockResolvedValue({ ok: false, errors: [msg] });
    const res = await POST(req(baseBody));
    expect(res.status).toBe(422);
    const json = await res.json();
    expect(json.ok).toBe(false);
    expect(json.deadline).toBe(true);
    expect(String(json.error)).toMatch(/exceeded the 270s deadline/i);
  });

  it('returns 422 with fail-loud deadline when publishAttachBook throws', async () => {
    publishAttachBook.mockRejectedValue(publishDeadlineError(270_000));
    const res = await POST(req(baseBody));
    expect(res.status).toBe(422);
    const json = await res.json();
    expect(json.ok).toBe(false);
    expect(json.deadline).toBe(true);
    expect(String(json.error)).toMatch(/Publish stopped.*deadline/i);
  });
});
