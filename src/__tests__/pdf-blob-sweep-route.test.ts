import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

let sessionEmail: string | null = null;
const del = vi.fn(async () => {});
type AuditArgs = { where?: { id: string }; data: Record<string, unknown> };
const auditCreate = vi.fn<(args: AuditArgs) => Promise<{ id: string }>>(async () => ({ id: 'audit-1' }));
const auditUpdate = vi.fn<(args: AuditArgs) => Promise<object>>(async () => ({}));
const OLD = new Date(Date.now() - 30 * 24 * 3600 * 1000);
const keep = Array.from({ length: 8 }, (_, i) => ({ pathname: `om-pdfs/k${i}.pdf`, size: 1, uploadedAt: OLD }));

vi.mock('next-auth', () => ({
  getServerSession: async () => (sessionEmail ? { user: { email: sessionEmail } } : null),
}));
vi.mock('@/lib/auth', () => ({ authOptions: {} }));
vi.mock('@vercel/blob', () => ({
  list: async () => ({ blobs: [...keep, { pathname: 'om-pdfs/orphan.pdf', size: 1, uploadedAt: OLD }], hasMore: false }),
  del: (...a: unknown[]) => del(...(a as [])),
}));
vi.mock('@/lib/prisma', () => ({
  isDatabaseConfigured: () => true,
  prisma: {
    omManualDraft: {
      findMany: async () =>
        keep.map((b, i) => ({ id: String(i), mediaMap: { s: { pdfs: [{ blob: { pathname: b.pathname } }] } } })),
    },
    sweepAudit: {
      create: (args: AuditArgs) => auditCreate(args),
      update: (args: AuditArgs) => auditUpdate(args),
    },
  },
}));

import { GET, POST } from '@/app/api/pdf-blobs/sweep/route';
import type { NextRequest } from 'next/server';

const ADMIN = 'admin@motorcontrols.com';
const req = (method: string, headers: Record<string, string> = {}, body?: unknown) => {
  const r = new Request('http://localhost/api/pdf-blobs/sweep', {
    method,
    headers: { 'Content-Type': 'application/json', ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return Object.assign(r, { nextUrl: new URL(r.url) }) as unknown as NextRequest;
};

beforeEach(() => {
  process.env.LEVIATHAN_ADMIN_EMAILS = ADMIN;
  process.env.CRON_SECRET = 'test-secret';
  process.env.BLOB_READ_WRITE_TOKEN = 'x';
  del.mockClear();
  auditCreate.mockClear();
  auditUpdate.mockClear();
});
afterEach(() => {
  sessionEmail = null;
  delete process.env.CRON_SECRET;
  delete process.env.BLOB_READ_WRITE_TOKEN;
  delete process.env.LEVIATHAN_ADMIN_EMAILS;
});

describe('sweep route', () => {
  it('401 without auth, 401 with a wrong Bearer, 403 for a non-admin', async () => {
    expect((await GET(req('GET'))).status).toBe(401);
    expect((await GET(req('GET', { authorization: 'Bearer nope' }))).status).toBe(401);
    sessionEmail = 'someone@motorcontrols.com';
    expect((await GET(req('GET'))).status).toBe(403);
    expect(del).not.toHaveBeenCalled();
  });

  it('fails closed when CRON_SECRET is unset', async () => {
    delete process.env.CRON_SECRET;
    expect((await GET(req('GET', { authorization: 'Bearer ' }))).status).toBe(401);
  });

  it('admin GET is a dry run', async () => {
    sessionEmail = ADMIN;
    const res = await GET(req('GET'));
    const body = await res.json();
    expect(body.dryRun).toBe(true);
    expect(body.orphans).toHaveLength(1);
    expect(del).not.toHaveBeenCalled();
  });

  it('admin POST deletes only with dry:false and confirm SWEEP', async () => {
    sessionEmail = ADMIN;
    expect((await (await POST(req('POST', {}, { dry: false }))).json()).dryRun).toBe(true);
    expect(del).not.toHaveBeenCalled();
    const body = await (await POST(req('POST', {}, { dry: false, confirm: 'SWEEP' }))).json();
    expect(body.deleted).toEqual(['om-pdfs/orphan.pdf']);
  });

  it('cron with ?dry=1 reports without deleting', async () => {
    const r = req('GET', { authorization: 'Bearer test-secret' });
    (r as unknown as { nextUrl: URL }).nextUrl = new URL('http://localhost/api/pdf-blobs/sweep?dry=1');
    const body = await (await GET(r)).json();
    expect(body.dryRun).toBe(true);
    expect(body.orphans).toHaveLength(1);
    expect(del).not.toHaveBeenCalled();
  });

  it('cron with the right Bearer runs the sweep', async () => {
    const body = await (await GET(req('GET', { authorization: 'Bearer test-secret' }))).json();
    expect(body.dryRun).toBe(false);
    expect(body.deleted).toEqual(['om-pdfs/orphan.pdf']);
  });

  it('cron dry run writes an audit row', async () => {
    const r = req('GET', { authorization: 'Bearer test-secret' });
    (r as unknown as { nextUrl: URL }).nextUrl = new URL('http://localhost/api/pdf-blobs/sweep?dry=1');
    const res = await GET(r);
    expect(res.status).toBe(200);
    expect((await res.json()).audit).toBe('saved');
    expect(auditCreate).toHaveBeenCalledTimes(1);
    expect(auditCreate.mock.calls[0][0].data).toMatchObject({ mode: 'dry', orphanCount: 1, orphanSample: ['om-pdfs/orphan.pdf'] });
    expect(JSON.stringify(auditCreate.mock.calls[0][0].data)).not.toContain('test-secret');
  });

  it('dry run still answers 200 when the audit table is missing', async () => {
    auditCreate.mockRejectedValueOnce(new Error('The table `public.SweepAudit` does not exist in the current database.'));
    sessionEmail = ADMIN;
    const res = await GET(req('GET'));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.orphans).toHaveLength(1);
    expect(body.audit).toBe('failed');
  });

  it('real run refuses (409) and deletes nothing when the audit write fails', async () => {
    auditCreate.mockRejectedValueOnce(new Error('The table `public.SweepAudit` does not exist in the current database.'));
    sessionEmail = ADMIN;
    const res = await POST(req('POST', {}, { dry: false, confirm: 'SWEEP' }));
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.deleted).toEqual([]);
    expect(body.audit).toBe('failed');
    expect(del).not.toHaveBeenCalled();
  });

  it('real run finishes its audit row with the deleted count', async () => {
    sessionEmail = ADMIN;
    expect((await (await POST(req('POST', {}, { dry: false, confirm: 'SWEEP' }))).json()).audit).toBe('saved');
    expect(auditUpdate).toHaveBeenCalledTimes(1);
    expect(auditUpdate.mock.calls[0][0]).toMatchObject({ where: { id: 'audit-1' }, data: { mode: 'real', deletedCount: 1 } });
  });
});
