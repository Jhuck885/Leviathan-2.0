/**
 * /api/om/publish-attach must return the fail-loud deadline message (422), not a bare 500.
 * @vitest-environment node
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { publishDeadlineError } from '@/lib/om-publish-caps';

let sessionEmail: string | null = 'user@motorcontrols.com';
const publishAttachBook = vi.fn();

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
