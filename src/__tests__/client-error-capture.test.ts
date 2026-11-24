// Error visibility with no outside service and no stored history (audit P1-6, P1-8): a crash is one
// structured line in the host's runtime log. The line carries the user id, the error's type, code
// locations, the digest and the route with ids redacted: never an email, message text or a book number.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';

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
  APP_ROUTE_SEGMENTS,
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
    expect(cleanErrorPath('/api/drafts/MCI-PS-9999997-X-OMM-REV0/check')).toBe('/api/drafts/:id/check');
    // A lower-case name or number that is not one of the app's route folders is data too.
    expect(cleanErrorPath('/om-builder/unnumbered-wwwwwwwwwwwwwwwwwwww')).toBe('/om-builder/:id');
    expect(cleanErrorPath('/om-builder/mci-ps-000001')).toBe('/om-builder/:id');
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

describe('review probes: what can never become a logged field', () => {
  it('M1: a message line that looks like a code location is not a frame (one line or several)', () => {
    const stack = (msg: string) => [`Error: ${msg}`, '    at a (https://www.mcidocs.xyz/_next/static/chunks/a.js:1:2)'].join('\n');
    expect(framesFromStack(stack('/om-builder/MCI-PS-000001.js:10:20'))).toEqual(['/_next/static/chunks/a.js:1:2']);
    expect(framesFromStack(stack('/x/someone@motorcontrols.com.js:1:2'))).toEqual(['/_next/static/chunks/a.js:1:2']);
    // The first line is skipped even when it is itself only a location.
    expect(framesFromStack('/om-builder/MCI-PS-000001.js:10:20')).toEqual([]);
    // A message over several lines: its later lines are not "at" frames, so they are not read either.
    expect(framesFromStack(['Error: bad', '/om-builder/MCI-PS-000001.js:10:20', 'x@/a/b.js:1:2', '    at f (/_next/static/chunks/b.js:3:4)'].join('\n'))).toEqual([
      '/_next/static/chunks/b.js:3:4',
    ]);
  });

  it('M1: a frame whose path has "@" (an email) is refused, in a stack and in a sent body', () => {
    const at = (loc: string) => `Error: x\n    at f (${loc})\n    at ${loc}`;
    expect(framesFromStack(at('/x/someone@motorcontrols.com.js:1:2'))).toEqual([]);
    expect(framesFromStack(at('https://www.mcidocs.xyz/a/someone@motorcontrols.com/b.js:1:2'))).toEqual([]);
    expect(cleanClientError({ frames: ['/x/someone@motorcontrols.com.js:1:2', '/a/b@c/d.js:1:2', 'see /a.js:1:2'] })!.frames).toEqual([]);
  });

  it('M2: a thrown value with throwing getters still gives a clean report; reportFor never throws', () => {
    const evil = {
      get name(): string {
        throw new Error(EMAIL);
      },
      get stack(): string {
        throw new Error(BOOK);
      },
      get digest(): string {
        throw new Error(SECRET);
      },
    };
    const r = reportFor(evil, 'page', '/om-builder');
    expect(r).toEqual({ where: 'page', name: 'Error', frames: [], digest: '', path: '/om-builder' });
    const trap = new Proxy({}, { get: () => { throw new Error(EMAIL); }, has: () => { throw new Error(EMAIL); } });
    expect(() => reportFor(trap, 'page', '/')).not.toThrow();
    expectClean(JSON.stringify(reportFor(trap, 'page', '/')));
  });

  it('M2: onRequestError resolves and logs only a clean line when the error, request or context throws', async () => {
    const boom = () => {
      throw new Error(EMAIL);
    };
    const evil = Object.defineProperty({}, 'stack', { get: boom });
    const request = Object.defineProperty({}, 'path', { get: boom }) as { path?: string };
    const context = Object.defineProperty({}, 'routePath', { get: boom }) as { routePath?: string };
    await expect(onRequestError(evil, request, context)).resolves.toBeUndefined();
    expect(logged).toHaveLength(1);
    expectClean(logged[0]);
    expect(JSON.parse(logged[0])).toMatchObject({ side: 'server', name: 'Error', frames: [], path: '', route: '' });
  });

  it('S1: a digest is Next\'s number or hex hash; a book number or text is dropped', () => {
    expect(cleanClientError({ digest: '2453618793' })!.digest).toBe('2453618793');
    expect(cleanClientError({ digest: '3f2a9c' })!.digest).toBe('3f2a9c');
    for (const bad of ['MCI-PS-000001', 'PS-9999997', 'someone_motorcontrols', 'NEXT_HTTP_ERROR']) {
      expect(cleanClientError({ digest: bad })!.digest).toBe('');
    }
  });

  it('S2: "where" that is an email or a book number is not squeezed into text; it becomes "page"', () => {
    for (const bad of [EMAIL, 'MCI-PS-000001', BOOK, 'om builder', 'OM-BUILDER']) {
      expect(cleanClientError({ where: bad })!.where).toBe('page');
    }
    expect(cleanClientError({ where: 'om-builder' })!.where).toBe('om-builder');
    expect(cleanClientError({ where: 'server-route' })!.where).toBe('server-route');
  });

  it('S3: an oversize body with no Content-Length is refused without being read in full', async () => {
    let pulled = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(c) {
        pulled += 1;
        if (pulled > 1000) return c.close();
        c.enqueue(new TextEncoder().encode('x'.repeat(1024)));
      },
    });
    const init = { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: stream, duplex: 'half' };
    const req = new NextRequest('http://localhost/api/client-error', init as ConstructorParameters<typeof NextRequest>[1]);
    expect(req.headers.get('content-length')).toBeNull();
    expect((await POST(req)).status).toBe(413);
    expect(pulled).toBeLessThan(20);
    expect(logged).toEqual([]);
  });
});

describe('frames are allowlisted: only Next bundle files are kept', () => {
  const DOCPATH = '/om-builder/MCI-PS-000001.js:10:20';
  it('(a) a message carrying "\\n    at /om-builder/MCI-PS-000001.js:10:20" logs no path', async () => {
    const e = new Error('x');
    e.stack = `Error: bad\n    at ${DOCPATH}`;
    expect(framesFromStack(e.stack)).toEqual([]);
    await onRequestError(e, { path: '/om-builder', method: 'GET' }, { routePath: '/om-builder', routeType: 'render' });
    expect(logged).toHaveLength(1);
    expect(JSON.parse(logged[0]).frames).toEqual([]);
    expect(logged[0]).not.toContain('MCI-PS');
  });

  it('(b) "    at fn (https://www.mcidocs.xyz/om-builder/MCI-PS-000001.js:10:20)" logs no path', () => {
    const r = reportFor({ name: 'Error', stack: 'Error: x\n    at fn (https://www.mcidocs.xyz' + DOCPATH + ')' }, 'page', '/om-builder');
    expect(r.frames).toEqual([]);
    expect(JSON.stringify(r)).not.toContain('MCI-PS');
  });

  it('(c) a posted { frames: ["/om-builder/MCI-PS-000001.js:10:20"] } logs no path', async () => {
    expect((await post({ name: 'Error', frames: [DOCPATH] })).status).toBe(200);
    expect(JSON.parse(logged[0]).frames).toEqual([]);
    expect(logged[0]).not.toContain('MCI-PS');
  });

  it('other paths outside the bundles are dropped too: source files, look-alikes, ".." and upper-case names', () => {
    for (const f of [
      '/src/components/OmBuilder.tsx:1:2',
      '/_next/static/chunks/MCI-PS-000001.js:1:2',
      '/_next/static/chunks/../../om-builder/x.js:1:2',
      '/x/_next/static/chunks/a.js:1:2',
      '/_next/static/chunks/a.css:1:2',
      'webpack-internal:///./src/a.js:1:2',
      '/var/task/src/app/page.js:1:2',
    ]) {
      expect(cleanClientError({ frames: [f] })!.frames).toEqual([]);
    }
  });

  it('a real Next chunk frame is kept (browser and server bundles), origin and ?dpl= dropped', () => {
    const stack = [
      'TypeError: x',
      '    at a (https://www.mcidocs.xyz/_next/static/chunks/app/om-builder/page-3f2a9c.js?dpl=dpl_x:1:20455)',
      '    at https://www.mcidocs.xyz/_next/static/chunks/4bd1b696-182b.js:1:86342',
      '    at b (/var/task/.next/server/app/om-builder/page.js:2:30)',
      '    at c (/var/task/.next/server/chunks/5348.js:3:40)',
    ].join('\n');
    expect(framesFromStack(stack)).toEqual([
      '/_next/static/chunks/app/om-builder/page-3f2a9c.js:1:20455',
      '/_next/static/chunks/4bd1b696-182b.js:1:86342',
      '.next/server/app/om-builder/page.js:2:30',
      '.next/server/chunks/5348.js:3:40',
    ]);
    expect(cleanClientError({ frames: ['/_next/static/chunks/a.js:1:2'] })!.frames).toEqual(['/_next/static/chunks/a.js:1:2']);
  });

  it('a lower-case book number or name in a folder or file name is dropped (the review\'s three posted frames)', async () => {
    const frames = [
      '/_next/static/chunks/app/om-builder/mci-ps-000001/page-3f2a9c.js:10:20',
      '/_next/static/chunks/app/om-builder/[id]/mci-ps-000001.js:10:20',
      '/_next/static/chunks/app/om-builder/unnumbered-wwwwwwwwwwwwwwwwwwww/page.js:1:1',
    ];
    expect((await post({ name: 'Error', frames })).status).toBe(200);
    expect(JSON.parse(logged[0]).frames).toEqual([]);
    for (const bad of ['mci-ps', 'unnumbered', '000001']) expect(logged[0]).not.toContain(bad);
    for (const f of frames) expect(framesFromStack(`Error: x\n    at fn (https://www.mcidocs.xyz${f})`)).toEqual([]);
    // Other names that are not Next's: a word chunk, a hash that is not hex, a route group.
    for (const f of [
      '/_next/static/chunks/acme-lift-station.js:1:2',
      '/_next/static/chunks/app/om-builder/page-zz9.js:1:2',
      '/_next/static/chunks/app/(main)/page.js:1:2',
      '/var/task/.next/server/vendor-chunks/someone.js:1:2',
    ]) {
      expect(cleanClientError({ frames: [f] })!.frames).toEqual([]);
    }
  });

  it('Next route files, runtime chunks, [params] and _not-found / _error / _app are kept', () => {
    const keep = [
      '/_next/static/chunks/app/om-builder/layout-0a1b2c3d4e5f6789.js:1:2',
      '/_next/static/chunks/app/api/drafts/[documentNumber]/route.js:1:2',
      '/_next/static/chunks/app/api/register/%5Bid%5D/route-ab12.js:1:2',
      '/_next/static/chunks/app/_not-found/page-ab12.js:1:2',
      '/_next/static/chunks/pages/_app-ab12.js:1:2',
      '/_next/static/chunks/pages/_error-ab12.js:1:2',
      '/_next/static/chunks/main-app-ab12.js:1:2',
      '/_next/static/chunks/framework-ab12.js:1:2',
      '/_next/static/chunks/webpack-ab12.js:1:2',
    ];
    for (const f of keep) expect(cleanClientError({ frames: [f] })!.frames).toEqual([f]);
    for (const f of ['app/_not-found/page.js', 'webpack-runtime.js', 'chunks/ssr/4bd1b696.js']) {
      expect(cleanClientError({ frames: [`/var/task/.next/server/${f}:1:2`] })!.frames).toEqual([`.next/server/${f}:1:2`]);
    }
  });

  it('the route folder list is every folder under src/app (a new route folder must be added to it)', () => {
    const found = new Set<string>();
    const walk = (dir: string) => {
      for (const d of readdirSync(dir, { withFileTypes: true })) {
        if (!d.isDirectory()) continue;
        // [params] are matched by shape; (groups) are not in URLs or kept frames.
        if (!/^[[(]/.test(d.name)) found.add(d.name);
        walk(join(dir, d.name));
      }
    };
    walk(join(process.cwd(), 'src/app'));
    expect([...found].sort()).toEqual([...APP_ROUTE_SEGMENTS].sort());
  });
});
