// Error visibility with no outside service and no stored history (audit P1-6, P1-8): a crash is one
// structured line in the host's runtime log. The line carries the user id, the error's type, code
// locations, the digest and the route with ids redacted: never an email, message text or a book number.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

let sessionEmail: string | null = 'someone@motorcontrols.com';
vi.mock('next-auth', () => ({
  getServerSession: async () => (sessionEmail ? { user: { email: sessionEmail } } : null),
}));
vi.mock('@/lib/auth', () => ({ authOptions: {} }));
const db = { users: new Map([['someone@motorcontrols.com', 'cuid_user_1']]), lookups: 0, writes: 0 };
vi.mock('@/lib/prisma', () => ({
  isDatabaseConfigured: () => true,
  prisma: new Proxy(
    {
      user: {
        findUnique: async ({ where }: { where: { email: string } }) => {
          db.lookups += 1;
          const id = db.users.get(where.email);
          return id ? { id } : null;
        },
      },
    },
    {
      get(target, key) {
        if (key in target) return target[key as keyof typeof target];
        // Anything else touching the DB is a write path this feature must not have.
        db.writes += 1;
        return new Proxy({}, { get: () => async () => { db.writes += 1; } });
      },
    }
  ),
}));

import {
  CLIENT_ERROR_LIMITS,
  CLIENT_ERROR_PER_MINUTE,
  CLIENT_ERROR_PER_PAGE,
  cleanClientError,
  cleanErrorPath,
  framesFromStack,
  reportClientError,
  reportFor,
  resetClientErrorCount,
} from '@/lib/client-error';
import { allowClientError, resetClientErrorRate, resetClientErrorUsers } from '@/lib/client-error-user';
import { POST } from '@/app/api/client-error/route';
import { onRequestError } from '@/instrumentation';

const EMAIL = 'someone@motorcontrols.com';
const BOOK = 'MCI\u2013PS-9999997\u2013ACME WATER\u2013PUMP STATION\u2013WSP\u2013REV0.2';
const SECRET = 'Lift station 4 wet well, 1200 GPM';
/** A crash whose message and stack quote book content, the way JSON and render errors can. */
const leakyError = () => {
  const e = new TypeError(`Cannot read "${SECRET}" of ${BOOK} for ${EMAIL}`);
  e.stack = [
    `TypeError: Cannot read "${SECRET}" of ${BOOK} for ${EMAIL}`,
    '    at renderField (https://www.mcidocs.xyz/_next/static/chunks/app/om-builder/page-3f2a.js:1:20455)',
    `    at eval (eval at x ("${SECRET}"), <anonymous>:1:1)`,
    '    at Ox (https://www.mcidocs.xyz/_next/static/chunks/4bd1b696-182b.js?dpl=abc:1:86342)',
  ].join('\n');
  return e;
};
const encodedBook = encodeURIComponent(BOOK);
/** Nothing private in a logged line: no email, no quoted content, no book number in any form. */
const expectClean = (line: string) => {
  for (const bad of [EMAIL, 'someone', SECRET, 'Lift station', BOOK, encodedBook, '9999997', 'ACME', 'Cannot read', 'dpl=abc']) {
    expect(line).not.toContain(bad);
  }
};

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
  sessionEmail = EMAIL;
  db.lookups = 0;
  db.writes = 0;
  resetClientErrorRate();
  resetClientErrorUsers();
  logged = [];
  vi.spyOn(console, 'error').mockImplementation((...a: unknown[]) => {
    logged.push(a.map(String).join(' '));
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('what a crash report keeps', () => {
  it('the error type, code locations and digest; never the message or stack text', () => {
    const r = reportFor(Object.assign(leakyError(), { digest: 'd1' }), 'om-builder', '/om-builder');
    expect(r).toEqual({
      where: 'om-builder',
      name: 'TypeError',
      frames: ['/_next/static/chunks/app/om-builder/page-3f2a.js:1:20455', '/_next/static/chunks/4bd1b696-182b.js:1:86342'],
      digest: 'd1',
      path: '/om-builder',
    });
    expectClean(JSON.stringify(r));
  });

  it('the path: no query or hash; any segment that is not a plain route word is ":id"', () => {
    expect(cleanErrorPath('/om-builder?doc=' + encodedBook)).toBe('/om-builder');
    expect(cleanErrorPath('/om-builder/' + encodedBook)).toBe('/om-builder/:id');
    expect(cleanErrorPath('/api/drafts/MCI-PS-9999997-X-OMM-REV0/history')).toBe('/api/drafts/:id/history');
    expect(cleanErrorPath('/reset-password?token=abc#x')).toBe('/reset-password');
    expect(cleanErrorPath('https://evil.example/x')).toBe('');
    expect(cleanErrorPath('//evil.example/x')).toBe('');
  });

  it('a body that sends text anyway: unknown fields dropped, a name or frame that is not code is refused', () => {
    const r = cleanClientError({
      where: 'om-builder',
      name: `Error: ${SECRET}`,
      message: SECRET,
      stack: SECRET,
      frames: [`"${SECRET}"`, '/_next/static/chunks/a.js:1:2', `/x/${SECRET}.js:1:2`],
      digest: SECRET,
      path: '/om-builder/' + encodedBook,
      email: EMAIL,
    })!;
    expect(r).toEqual({ where: 'om-builder', name: 'Error', frames: ['/_next/static/chunks/a.js:1:2'], digest: '', path: '/om-builder/:id' });
    expect(framesFromStack(undefined)).toEqual([]);
  });
});

describe('POST /api/client-error', () => {
  it('signed out: refused, nothing logged', async () => {
    sessionEmail = null;
    expect((await post({ name: 'TypeError' })).status).toBe(401);
    expect(logged).toEqual([]);
  });

  it('logs one JSON line with the user id (never the email); nothing is written to the database', async () => {
    const res = await post(reportFor(leakyError(), 'om-builder', '/om-builder/' + encodedBook));
    expect(res.status).toBe(200);
    expect(logged).toHaveLength(1);
    const line = JSON.parse(logged[0]);
    expect(line).toMatchObject({ event: 'client_error', side: 'client', userId: 'cuid_user_1', where: 'om-builder', name: 'TypeError', path: '/om-builder/:id' });
    expect(Object.keys(line).sort()).toEqual(['at', 'digest', 'event', 'frames', 'name', 'path', 'side', 'userId', 'where']);
    expectClean(logged[0]);
    expect(db.writes).toBe(0);
    // The id is looked up once per person.
    await post({ name: 'Error' });
    expect(db.lookups).toBe(1);
  });

  it('a signed-in person with no User row logs as "unknown", still no email', async () => {
    sessionEmail = 'listed-only@motorcontrols.com';
    await post({ name: 'Error' });
    expect(JSON.parse(logged[0]).userId).toBe('unknown');
    expect(logged[0]).not.toContain('listed-only');
  });

  it('too large or not JSON: refused without logging', async () => {
    expect((await post(null, 'x'.repeat(CLIENT_ERROR_LIMITS.body + 1))).status).toBe(413);
    expect((await post(null, 'not json')).status).toBe(400);
    expect(logged).toEqual([]);
  });

  it(`at most ${CLIENT_ERROR_PER_MINUTE} a minute per person`, async () => {
    for (let i = 0; i < CLIENT_ERROR_PER_MINUTE; i++) expect((await post({ name: 'Error' })).status).toBe(200);
    expect((await post({ name: 'Error' })).status).toBe(429);
    expect(allowClientError('other', CLIENT_ERROR_PER_MINUTE)).toBe(true);
    expect(allowClientError(EMAIL, CLIENT_ERROR_PER_MINUTE, Date.now() + 61_000)).toBe(true);
  });
});

describe('server errors (instrumentation onRequestError)', () => {
  it('one clean JSON line: route pattern with ":id", no query, no message', async () => {
    await onRequestError(Object.assign(leakyError(), { digest: '123456' }), { path: '/api/drafts/' + encodedBook + '?n=' + encodedBook, method: 'POST' }, {
      routePath: '/api/drafts/[documentNumber]',
      routeType: 'route',
    });
    expect(logged).toHaveLength(1);
    expect(JSON.parse(logged[0])).toMatchObject({
      event: 'client_error',
      side: 'server',
      where: 'server-route',
      route: '/api/drafts/:id',
      path: '/api/drafts/:id',
      method: 'POST',
      name: 'TypeError',
      digest: '123456',
    });
    expectClean(logged[0]);
  });
});

describe('reportClientError (browser)', () => {
  it(`sends type and code locations only, at most ${CLIENT_ERROR_PER_PAGE} per page load`, async () => {
    const sent: string[] = [];
    vi.stubGlobal('window', { location: { pathname: '/om-builder', search: '?doc=' + encodedBook } });
    vi.stubGlobal('fetch', async (_url: string, init: { body: string }) => {
      sent.push(init.body);
      return new Response('{}');
    });
    resetClientErrorCount();
    for (let i = 0; i < CLIENT_ERROR_PER_PAGE + 3; i++) reportClientError(leakyError(), 'om-builder');
    expect(sent).toHaveLength(CLIENT_ERROR_PER_PAGE);
    expect(JSON.parse(sent[0])).toMatchObject({ where: 'om-builder', name: 'TypeError', path: '/om-builder' });
    expectClean(sent[0]);
  });
});
