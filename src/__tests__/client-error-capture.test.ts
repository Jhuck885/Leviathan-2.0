// Error visibility with no outside service (audit P1-6, P1-8): what a crash report keeps, the route
// that logs it as one JSON line, and the capped store that only writes once its table is set up.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

let sessionEmail: string | null = 'someone@motorcontrols.com';
vi.mock('next-auth', () => ({
  getServerSession: async () => (sessionEmail ? { user: { email: sessionEmail } } : null),
}));
vi.mock('@/lib/auth', () => ({ authOptions: {} }));

const db = {
  tableExists: false,
  rows: [] as Record<string, unknown>[],
  trims: 0,
  readyChecks: 0,
};
vi.mock('@/lib/prisma', () => ({
  isDatabaseConfigured: () => true,
  prisma: {
    $queryRaw: async () => {
      db.readyChecks += 1;
      return [{ ok: db.tableExists }];
    },
    $executeRaw: async (strings: TemplateStringsArray, ...values: unknown[]) => {
      db.trims += 1;
      const keep = Number(values[0]);
      if (/DELETE FROM "ClientErrorLog"/.test(strings.join('?'))) db.rows = db.rows.slice(-keep);
      return 0;
    },
    clientErrorLog: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        db.rows.push(data);
        return data;
      },
      findMany: async () => [...db.rows].reverse(),
    },
  },
}));

import {
  CLIENT_ERROR_KEEP,
  CLIENT_ERROR_LIMITS,
  CLIENT_ERROR_PER_MINUTE,
  CLIENT_ERROR_PER_PAGE,
  cleanClientError,
  cleanErrorPath,
  reportClientError,
  resetClientErrorCount,
} from '@/lib/client-error';
import { allowClientError, listClientErrors, resetClientErrorStore, storeClientError } from '@/lib/client-error-store';
import { POST } from '@/app/api/client-error/route';

const post = (body: unknown, raw?: string) =>
  POST(
    new NextRequest('http://localhost/api/client-error', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: raw ?? JSON.stringify(body),
    })
  );

let logged: string[] = [];
beforeEach(() => {
  sessionEmail = 'someone@motorcontrols.com';
  db.tableExists = false;
  db.rows = [];
  db.trims = 0;
  db.readyChecks = 0;
  resetClientErrorStore();
  logged = [];
  vi.spyOn(console, 'error').mockImplementation((...a: unknown[]) => {
    logged.push(a.map(String).join(' '));
  });
});
afterEach(() => vi.restoreAllMocks());

describe('what a crash report keeps', () => {
  it('known fields only, each cut to its limit; no message means no report', () => {
    const r = cleanClientError({
      where: 'om-builder',
      message: 'x'.repeat(5000),
      stack: 's'.repeat(9000),
      digest: 'd1',
      path: '/om-builder?doc=MCI-PS-1&token=secret',
      userAgent: 'UA',
      cookie: 'nope',
    })!;
    expect(Object.keys(r).sort()).toEqual(['digest', 'message', 'path', 'stack', 'userAgent', 'where']);
    expect(r.message).toHaveLength(CLIENT_ERROR_LIMITS.message);
    expect(r.stack).toHaveLength(CLIENT_ERROR_LIMITS.stack);
    expect(r.path).toBe('/om-builder?doc=MCI-PS-1');
    expect(cleanClientError({ message: '  ' })).toBeNull();
    expect(cleanClientError('boom')).toBeNull();
  });

  it('the address keeps the path and the book number only (no other query, no outside URL)', () => {
    expect(cleanErrorPath('/reset-password?token=abc')).toBe('/reset-password');
    expect(cleanErrorPath('https://evil.example/x')).toBe('');
    expect(cleanErrorPath('/om-builder?doc=MCI%E2%80%93PS-1')).toBe('/om-builder?doc=MCI%E2%80%93PS-1');
  });
});

describe('POST /api/client-error', () => {
  it('signed out: refused, nothing logged', async () => {
    sessionEmail = null;
    expect((await post({ message: 'boom' })).status).toBe(401);
    expect(logged).toEqual([]);
  });

  it('logs one structured JSON line; with no table it is not stored and nothing is queried twice', async () => {
    const res = await post({ where: 'om-builder', message: 'boom', stack: 'at X', path: '/om-builder?doc=A&x=1' });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, stored: false });
    expect(logged).toHaveLength(1);
    const line = JSON.parse(logged[0]);
    expect(line).toMatchObject({ event: 'client_error', email: 'someone@motorcontrols.com', where: 'om-builder', message: 'boom', path: '/om-builder?doc=A' });
    await post({ message: 'again' });
    expect(db.readyChecks).toBe(1);
  });

  it('with the table: stored, and the store stays capped at the newest rows', async () => {
    db.tableExists = true;
    db.rows = Array.from({ length: CLIENT_ERROR_KEEP }, (_, i) => ({ message: 'old ' + i }));
    const res = await post({ message: 'newest' });
    expect(await res.json()).toEqual({ ok: true, stored: true });
    expect(db.rows).toHaveLength(CLIENT_ERROR_KEEP);
    expect(db.rows[db.rows.length - 1]).toMatchObject({ message: 'newest', email: 'someone@motorcontrols.com' });
    expect(db.rows[0]).toMatchObject({ message: 'old 1' });
    expect((await listClientErrors())![0]).toMatchObject({ message: 'newest' });
  });

  it('too large, not JSON, or no message: refused without logging', async () => {
    expect((await post(null, 'x'.repeat(CLIENT_ERROR_LIMITS.body + 1))).status).toBe(413);
    expect((await post(null, 'not json')).status).toBe(400);
    expect((await post({ stack: 'only' })).status).toBe(400);
    expect(logged).toEqual([]);
  });

  it(`at most ${CLIENT_ERROR_PER_MINUTE} a minute per person`, async () => {
    for (let i = 0; i < CLIENT_ERROR_PER_MINUTE; i++) expect((await post({ message: 'n' + i })).status).toBe(200);
    expect((await post({ message: 'one too many' })).status).toBe(429);
    expect(allowClientError('other@motorcontrols.com')).toBe(true);
    expect(allowClientError('someone@motorcontrols.com', Date.now() + 61_000)).toBe(true);
  });

  it('a store failure is not the page\u2019s problem: the line is still logged', async () => {
    db.tableExists = true;
    const { prisma } = await import('@/lib/prisma');
    vi.spyOn(prisma.clientErrorLog, 'create').mockRejectedValueOnce(new Error('db down'));
    const res = await post({ message: 'boom' });
    expect(await res.json()).toEqual({ ok: true, stored: false });
    expect(logged).toHaveLength(1);
    expect(await storeClientError({ where: 'x', message: 'y', stack: '', digest: '', path: '', userAgent: '' }, '')).toBe(true);
  });
});

describe('reportClientError (browser)', () => {
  it(`sends the report once per crash, at most ${CLIENT_ERROR_PER_PAGE} per page load`, async () => {
    const sent: { url: string; body: Record<string, unknown> }[] = [];
    vi.stubGlobal('window', { location: { pathname: '/om-builder', search: '?doc=A' } });
    vi.stubGlobal('navigator', { userAgent: 'UA' });
    vi.stubGlobal('fetch', async (url: string, init: { body: string }) => {
      sent.push({ url, body: JSON.parse(init.body) });
      return new Response('{}');
    });
    resetClientErrorCount();
    const err = Object.assign(new Error('boom'), { digest: 'abc' });
    for (let i = 0; i < CLIENT_ERROR_PER_PAGE + 3; i++) reportClientError(err, 'om-builder');
    expect(sent).toHaveLength(CLIENT_ERROR_PER_PAGE);
    expect(sent[0]).toMatchObject({ url: '/api/client-error', body: { where: 'om-builder', message: 'boom', digest: 'abc', path: '/om-builder?doc=A', userAgent: 'UA' } });
    vi.unstubAllGlobals();
  });
});
