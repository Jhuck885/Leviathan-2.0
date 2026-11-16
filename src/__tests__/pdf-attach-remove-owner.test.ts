import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NextRequest } from 'next/server';

const { headMock, delMock, session } = vi.hoisted(() => ({
  headMock: vi.fn(),
  delMock: vi.fn(),
  session: { email: null as string | null },
}));

vi.mock('next-auth', () => ({
  getServerSession: async () => (session.email ? { user: { email: session.email } } : null),
}));
vi.mock('@/lib/auth', () => ({ authOptions: {} }));
vi.mock('@vercel/blob', () => ({
  BlobNotFoundError: class BlobNotFoundError extends Error {},
  del: (...a: unknown[]) => delMock(...a),
  head: (...a: unknown[]) => headMock(...a),
  issueSignedToken: vi.fn(),
  presignUrl: vi.fn(),
}));

vi.mock('@/lib/prisma', () => ({
  isDatabaseConfigured: () => true,
  prisma: { omManualDraft: { findMany: async () => [] } },
}));

import { DELETE } from '@/app/api/pdf-blobs/file/route';
import { OWNER_EMAIL, PDF_ATTACH_REMOVE_FORBIDDEN_MESSAGE } from '@/lib/owner';

const fileReq = (pathname: string) =>
  ({
    nextUrl: new URL('http://x/api/pdf-blobs/file?pathname=' + encodeURIComponent(pathname)),
  }) as unknown as NextRequest;

beforeEach(() => {
  session.email = null;
  process.env.BLOB_READ_WRITE_TOKEN = 'test-token';
  headMock.mockReset();
  headMock.mockResolvedValue({ uploadedAt: new Date() });
  delMock.mockReset();
  delMock.mockResolvedValue(undefined);
});

describe('DELETE /api/pdf-blobs/file owner gate (PR-B)', () => {
  it('deletes for the owner (200)', async () => {
    session.email = OWNER_EMAIL;
    const res = await DELETE(fileReq('om-pdfs/a.pdf'));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(delMock).toHaveBeenCalledWith('om-pdfs/a.pdf');
  });

  it('refuses any other signed-in user with 403', async () => {
    session.email = 'ship-e2e-local@motorcontrols.com';
    const res = await DELETE(fileReq('om-pdfs/a.pdf'));
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: PDF_ATTACH_REMOVE_FORBIDDEN_MESSAGE });
    expect(delMock).not.toHaveBeenCalled();
    expect(PDF_ATTACH_REMOVE_FORBIDDEN_MESSAGE).toBe(
      'Only the owner can remove an attached PDF. Ask them to remove it.'
    );
  });

  it('refuses a non-owner with 403 even when Blob is not configured', async () => {
    delete process.env.BLOB_READ_WRITE_TOKEN;
    session.email = 'ship-e2e-local@motorcontrols.com';
    const res = await DELETE(fileReq('om-pdfs/a.pdf'));
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: PDF_ATTACH_REMOVE_FORBIDDEN_MESSAGE });
    expect(delMock).not.toHaveBeenCalled();
  });

  it('stays 401 when signed out', async () => {
    const res = await DELETE(fileReq('om-pdfs/a.pdf'));
    expect(res.status).toBe(401);
    expect(delMock).not.toHaveBeenCalled();
  });
});
