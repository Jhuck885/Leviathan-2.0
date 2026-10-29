// Working books are the owner's and Masters are read-only for anyone else, on every server path that
// reads or writes a book by its number. The WET master key is never written by any of these paths.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NextRequest } from 'next/server';

type Row = Record<string, unknown> & { id: string; documentNumber: string };

const db = vi.hoisted(() => ({
  rows: new Map<string, Row>(),
  seq: 0,
  blindFind: '',
}));
const drive = vi.hoisted(() => ({ save: vi.fn(), del: vi.fn(), load: vi.fn(), findId: vi.fn() }));
// Fake Drive folder mirroring drive-drafts' lookup: exact name first, then a loose key (dashes/case).
const files = vi.hoisted(() => ({ list: [] as { id: string; name: string }[], seq: 0, configured: true }));
const looseKey = (s: string) => s.replace(/[\u2013\u2014]/g, '-').replace(/[^A-Za-z0-9]+/g, '').toUpperCase();
const fakeFind = (n: string) =>
  (files.list.find((f) => f.name === n) || files.list.find((f) => looseKey(f.name) === looseKey(n)))?.id ?? null;

const { omManualDraft } = vi.hoisted(() => {
function p2002() {
  return Object.assign(new Error('Unique constraint failed on the fields: (`documentNumber`)'), { code: 'P2002' });
}

// Only the two shapes listSummaries sends: templates are OR, books are AND.
function matchesKind(r: Record<string, unknown>, where: unknown) {
  if (!where) return true;
  const template = r.status === 'template' || String(r.documentNumber).startsWith('TEMPLATE::');
  return 'OR' in (where as object) ? template : !template;
}

  const omManualDraft = {
  findUnique: async ({ where }: { where: { documentNumber: string } }) =>
    db.blindFind === where.documentNumber ? null : db.rows.get(where.documentNumber) ?? null,
  create: async ({ data }: { data: Record<string, unknown> }) => {
    const n = String(data.documentNumber);
    if (db.rows.has(n)) throw p2002();
    const now = new Date();
    const row = { id: 'r' + ++db.seq, createdAt: now, updatedAt: now, ...data, documentNumber: n } as Row;
    db.rows.set(n, row);
    return row;
  },
  upsert: async ({ where, create, update }: { where: { documentNumber: string }; create: Record<string, unknown>; update: Record<string, unknown> }) => {
    const prev = db.rows.get(where.documentNumber);
    if (!prev) return omManualDraft.create({ data: create });
    const row = { ...prev, ...update, updatedAt: new Date() } as Row;
    db.rows.set(where.documentNumber, row);
    return row;
  },
  // Renumber in place by id, like Prisma's update: id and createdAt stay.
  update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
    const prev = [...db.rows.values()].find((r) => r.id === where.id);
    if (!prev) throw new Error('Record to update not found.');
    const n = String(data.documentNumber ?? prev.documentNumber);
    if (n !== prev.documentNumber && db.rows.has(n)) throw p2002();
    const row = { ...prev, ...data, documentNumber: n, updatedAt: new Date() } as Row;
    db.rows.delete(prev.documentNumber);
    db.rows.set(n, row);
    return row;
  },
  // Honours the books/templates filter, newest-first order and take, like the real query.
  findMany: async (args: { where?: unknown; take?: number } = {}) => {
    const all = [...db.rows.values()].filter((r) => matchesKind(r, args.where));
    all.sort((a, b) => +new Date(String(b.updatedAt)) - +new Date(String(a.updatedAt)));
    return args.take == null ? all : all.slice(0, args.take);
  },
  count: async ({ where }: { where?: unknown } = {}) => [...db.rows.values()].filter((r) => matchesKind(r, where)).length,
  deleteMany: async ({ where }: { where: { documentNumber: string } }) => {
    const had = db.rows.delete(where.documentNumber);
    return { count: had ? 1 : 0 };
  },
};
  return { omManualDraft };
});

// Unnumbered books are the owner's: these run as the owner unless a test says otherwise.
const who = vi.hoisted(() => ({ email: '' }));
vi.mock('next-auth', () => ({ getServerSession: async () => ({ user: { email: who.email } }) }));
vi.mock('@/lib/auth', () => ({ authOptions: {} }));
vi.mock('@/lib/auth-users', () => ({ canRegisterOrSignIn: () => ({ ok: true }) }));
vi.mock('@/lib/prisma', () => ({
  isDatabaseConfigured: () => true,
  prisma: {
    omManualDraft,
    // Stand-in for the loose book-number query: upper(translate(dashes -> '-')) = key.
    $queryRaw: async (...args: unknown[]) => {
            const values = args.slice(1);
      const fold = (x: string) => x.replace(/[\u2010-\u2015\u2212]/g, '-').toUpperCase();
      const hit = [...db.rows.keys()].find((n) => fold(n) === String(values[2]));
      return hit ? [{ documentNumber: hit }] : [];
    },
    // Interactive transaction with rollback: restore the snapshot if the callback throws.
    // Master writes also take an advisory lock + FOR UPDATE (PLAN §2).
    $transaction: async (fn: (tx: {
      omManualDraft: typeof omManualDraft;
      $executeRaw: (...a: unknown[]) => Promise<unknown>;
      $queryRaw: (...a: unknown[]) => Promise<unknown>;
    }) => Promise<unknown>) => {
      const snapshot = new Map(db.rows);
      try {
        return await fn({
          omManualDraft,
          $executeRaw: async () => undefined,
          $queryRaw: async (...args: unknown[]) => {
            const values = args.slice(1);
            const n = String(values[0] ?? '');
            const row = db.rows.get(n);
            return row ? [{ id: row.id, updatedAt: row.updatedAt, ctx: row.ctx }] : [];
          },
        });
      } catch (err) {
        db.rows = snapshot;
        throw err;
      }
    },
  },
}));
vi.mock('@/lib/drive-drafts', () => ({
  driveDraftsConfigured: () => files.configured,
  saveDraftToDrive: (...a: unknown[]) => drive.save(...a),
  deleteDraftFromDrive: (...a: unknown[]) => drive.del(...a),
  findDraftFileId: (...a: unknown[]) => drive.findId(...a),
  loadDraftFromDrive: (...a: unknown[]) => drive.load(...a),
  listDraftsFromDrive: async () => [],
}));
const register = vi.hoisted(() => ({ calls: [] as string[], args: [] as [string, unknown[]][], current: new Set<string>(), failOn: '' }));
vi.mock('@/repositories/implementations/prisma-document-register-repository', () => ({
  // Records every register call; only the read used by the Current check is expected.
  getPrismaDocumentRegisterRepository: () =>
    new Proxy({}, {
      get: (_t, name) => async (...args: unknown[]) => {
        register.calls.push(String(name));
        register.args.push([String(name), args]);
        // Exact lookup, like findUnique on documentNumber.
        if (name === 'getByDocumentNumber' && register.failOn && args[0] === register.failOn) throw new Error('register down');
        // Exact first, then ignoring case and dashes, like the repository.
        const fold = (x: string) => x.replace(/[\u2010-\u2015\u2212]/g, '-').toUpperCase();
        if (name === 'getByDocumentNumber' && [...register.current].some((n) => fold(n) === fold(String(args[0])))) {
          return { status: 'Current' };
        }
        // A move to a new number adds its Current row.
        if (name === 'add') return { id: 'reg-' + String((args[0] as { documentNumber: string }).documentNumber), ...(args[0] as object) };
        return null;
      },
    }),
}));

import { GET as LIST, POST as SAVE } from '@/app/api/drafts/route';
import { GET as GET_BOOK } from '@/app/api/drafts/[documentNumber]/route';
import { POST as DRIVE_SAVE } from '@/app/api/drafts/drive/route';
import { POST as RENAME } from '@/app/api/drafts/rename/route';
import { POST as COPY } from '@/app/api/drafts/copy/route';
import { POST as REVISE } from '@/app/api/drafts/revise/route';
import { POST as OPEN_NEW } from '@/app/api/drafts/open-new/route';
import { GET as CHECK } from '@/app/api/drafts/check/route';
import { OWNER_EMAIL } from '@/lib/owner';
import {
  MASTER_KEEPS_KEY_CODE,
  MASTER_READ_ONLY_CODE,
  MASTER_READ_ONLY_MESSAGE,
  MISSING_BOOK_BODY,
  OWNER_ONLY_START_CODE,
  OWNER_ONLY_START_MESSAGE,
  bookAccess,
} from '@/lib/book-access';
import { bookRole, looksPlaceholder } from '@/lib/om-book-role';
import { missingManualMessage, UNNUMBERED_NOT_AVAILABLE_MESSAGE } from '@/lib/om-open-context';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { NewUnnumberedManual } from '@/components/NewUnnumberedManual';
import { SessionEmailContext } from '@/lib/session-email-context';

const WRITER = 'writer@motorcontrols.com';
const WORKING = 'UNNUMBERED-wwwwwwwwwwwwwwwwwwww';
const MASTER = 'UNNUMBERED-mmmmmmmmmmmmmmmmmmmm';
// The WET master's key, as a Master in the fake cabinet: nothing on these paths may write it.
const WET = 'UNNUMBERED-cnztfb3wvftg6ete7ccg';
const NUMBERED = 'MCI-PS-9999997-E2E-OMM-REV0';
const NEW_KEY = 'UNNUMBERED-nnnnnnnnnnnnnnnnnnnn';

function seed(n: string, manualStatus?: 'Working' | 'Master') {
  const now = new Date('2026-01-01T00:00:00Z');
  db.rows.set(n, {
    id: 'seed-' + n,
    documentNumber: n,
    templateId: 'ps-go-by',
    ctx: { documentNumber: n, projectType: 'PS', docType: 'OMM', ...(manualStatus ? { manualStatus } : {}) },
    fields: { marker: 'seed' },
    customSections: {},
    mediaMap: {},
    cover: {},
    revisionRows: [],
    status: 'draft',
    createdBy: OWNER_EMAIL,
    updatedBy: OWNER_EMAIL,
    createdAt: now,
    updatedAt: now,
  });
}

const req = (url: string, body?: unknown) =>
  new Request('http://localhost' + url, body === undefined ? {} : {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }) as unknown as NextRequest;
const getBook = (n: string) => GET_BOOK(req('/api/drafts/' + encodeURIComponent(n)), { params: Promise.resolve({ documentNumber: encodeURIComponent(n) }) });
/** Drive's loose name match: any spelling of a stored key finds its copy. */
function driveLooseCopies() {
  drive.load.mockImplementation(async (n: unknown) => {
    const key = typeof n === 'string' ? n : String((n as { documentNumber?: string })?.documentNumber ?? '');
    for (const row of db.rows.values()) if (looseKey(row.documentNumber) === looseKey(key)) return { ...row, savedAt: '2026-02-01T00:00:00Z' };
    return null;
  });
}
const save = (n: string, ctx: Record<string, unknown> = {}, marker = 'edit', baseUpdatedAt?: string) =>
  SAVE(req('/api/drafts', {
    documentNumber: n,
    ctx: { documentNumber: n, projectType: 'PS', ...ctx },
    fields: { marker },
    ...(baseUpdatedAt ? { baseUpdatedAt } : {}),
  }));
const driveSave = (n: string) => DRIVE_SAVE(req('/api/drafts/drive', { documentNumber: n, ctx: { documentNumber: n }, fields: { marker: 'edit' } }));
const rename = (from: string, to: string, ctx?: Record<string, unknown>) => RENAME(req('/api/drafts/rename', { from, to, ctx }));
const copy = (from: string, to: string) => COPY(req('/api/drafts/copy', { from, to }));
const listNumbers = async () => {
  const body = await (await LIST()).json();
  return (body.drafts as { documentNumber: string }[]).map((d) => d.documentNumber);
};

const snapshot = () => JSON.stringify([...db.rows.entries()]);
/** Nothing touched the WET master: its row is as seeded and no Drive write named it. */
function expectWetUntouched(before: string) {
  expect(JSON.stringify(db.rows.get(WET))).toBe(before);
  const named = (calls: unknown[][]) => calls.some((c) => JSON.stringify(c).toUpperCase().includes('CNZTFB3WVFTG6ETE7CCG'));
  expect(named(drive.save.mock.calls)).toBe(false);
  expect(named(drive.del.mock.calls)).toBe(false);
}

beforeEach(() => {
  who.email = WRITER;
  register.calls = [];
  register.args = [];
  register.current = new Set();
  register.failOn = '';
  db.rows = new Map();
  db.seq = 0;
  db.blindFind = '';
  files.list = [];
  files.seq = 0;
  files.configured = true;
  drive.findId.mockReset().mockImplementation(async (n: string) => fakeFind(n));
  drive.save.mockReset().mockImplementation(async ({ documentNumber }: { documentNumber: string }) => ({ fileId: 'f', name: documentNumber, folderId: 'd' }));
  drive.del.mockReset().mockResolvedValue(false);
  drive.load.mockReset().mockResolvedValue(null);
  seed(WORKING, 'Working');
  seed(MASTER, 'Master');
  seed(WET, 'Master');
  seed(NUMBERED);
});

describe('book roles', () => {
  it('a placeholder key labelled Master is a Master; any other placeholder is Working; numbers are documents', () => {
    expect(bookRole(MASTER, db.rows.get(MASTER))).toBe('master');
    expect(bookRole(WORKING, db.rows.get(WORKING))).toBe('working');
    expect(bookRole(NUMBERED, { ctx: { manualStatus: 'Master' } })).toBe('document');
    expect(bookRole(MASTER.toLowerCase(), db.rows.get(MASTER))).toBe('master');
  });

  it('loose spellings of a placeholder key count as placeholders', () => {
    for (const n of [WORKING, WORKING.toLowerCase(), 'unnumbered\u2013wwww', ' UnNumbered wwww']) expect(looksPlaceholder(n)).toBe(true);
    for (const n of [NUMBERED, 'TEMPLATE::user:x', '']) expect(looksPlaceholder(n)).toBe(false);
  });

  it('the owner may do everything', () => {
    for (const n of [WORKING, MASTER, NEW_KEY]) {
      for (const mode of ['read', 'write'] as const) expect(bookAccess(OWNER_EMAIL, n, db.rows.get(n), mode).ok).toBe(true);
    }
  });
});

describe('list (dashboard, search, register)', () => {
  it('the owner sees Working books and Masters', async () => {
    who.email = OWNER_EMAIL;
    expect(await listNumbers()).toEqual(expect.arrayContaining([WORKING, MASTER, WET, NUMBERED]));
  });

  it('anyone else sees named Masters and numbered books, not Working or unnamed Masters', async () => {
    const list = await listNumbers();
    expect(list).toEqual(expect.arrayContaining([NUMBERED]));
    expect(list).not.toContain(WORKING);
    // Unnamed Masters stay out of drafts View/Create for non-owners (spec-rev3 / #132).
    expect(list).not.toContain(MASTER);
    expect(list).not.toContain(WET);
    const named = db.rows.get(MASTER)!;
    named.ctx = { ...(named.ctx as object), masterName: 'Gate Named Master' };
    db.rows.set(MASTER, named);
    const list2 = await listNumbers();
    expect(list2).toEqual(expect.arrayContaining([MASTER, NUMBERED]));
    expect(list2).not.toContain(WORKING);
  });
});

describe('open by number (direct URL, print, PDF)', () => {
  it('anyone else gets a Working book exactly as a missing one: 404 with the same body', async () => {
    const working = await getBook(WORKING);
    const missing = await getBook('UNNUMBERED-xxxxxxxxxxxxxxxxxxxx');
    expect(working.status).toBe(404);
    expect(missing.status).toBe(404);
    expect(await working.json()).toEqual(await missing.json());
    expect(MISSING_BOOK_BODY).toEqual({ draft: null, database: true });
  });

  it('a loose spelling found by Drive is still a Working book to anyone else', async () => {
    drive.load.mockImplementation(async () => ({ ...db.rows.get(WORKING), savedAt: '2026-02-01T00:00:00Z' }));
    const res = await getBook(WORKING.toLowerCase());
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual(MISSING_BOOK_BODY);
  });

  it('anyone else reads a Master and numbered books; the owner reads everything', async () => {
    for (const n of [MASTER, NUMBERED]) expect((await getBook(n)).status).toBe(200);
    who.email = OWNER_EMAIL;
    for (const n of [WORKING, MASTER, NUMBERED]) expect((await getBook(n)).status).toBe(200);
  });

  it('a placeholder key that is not available says nothing about the book', () => {
    expect(missingManualMessage(WORKING)).toBe(UNNUMBERED_NOT_AVAILABLE_MESSAGE);
    expect(missingManualMessage(NUMBERED)).toContain(NUMBERED);
  });
});

describe('Save Draft', () => {
  it('anyone else: a Working book and a key with no book get one answer (403, same body); a Master 403 read-only; nothing written', async () => {
    const before = snapshot();
    const w = await save(WORKING);
    const n = await save(NEW_KEY);
    const answer = { status: n.status, body: await n.json() };
    expect({ status: w.status, body: await w.json() }).toEqual(answer);
    expect(answer).toEqual({ status: 403, body: { error: OWNER_ONLY_START_MESSAGE, code: OWNER_ONLY_START_CODE } });
    const m = await save(MASTER);
    expect(m.status).toBe(403);
    expect(await m.json()).toEqual({ error: MASTER_READ_ONLY_MESSAGE, code: MASTER_READ_ONLY_CODE });
    expect(snapshot()).toBe(before);
  });

  it('a loose spelling: a Working book with a Drive copy and a key with no book get one answer, before any register check', async () => {
    // Drive finds a book by a loose name match, as the real cabinet does.
    driveLooseCopies();
    const before = snapshot();
    const w = await save(WORKING.toLowerCase());
    const n = await save('UNNUMBERED-xxxxxxxxxxxxxxxxxxxx'.toLowerCase());
    const answer = { status: n.status, body: await n.json() };
    expect({ status: w.status, body: await w.json() }).toEqual(answer);
    expect(answer).toEqual({ status: 403, body: { error: OWNER_ONLY_START_MESSAGE, code: OWNER_ONLY_START_CODE } });
    const m = await save(MASTER.toLowerCase());
    expect(m.status).toBe(403);
    expect((await m.json()).code).toBe(MASTER_READ_ONLY_CODE);
    expect(drive.load).toHaveBeenCalled();
    expect(snapshot()).toBe(before);
  });

  it("the owner's loose spelling of an existing Working book saves under the stored number (200), no twin", async () => {
    who.email = OWNER_EMAIL;
    const before = db.rows.size;
    const res = await save(WORKING.toLowerCase());
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.documentNumber).toBe(WORKING);
    expect(db.rows.has(WORKING)).toBe(true);
    expect(db.rows.has(WORKING.toLowerCase())).toBe(false);
    expect(db.rows.size).toBe(before);
  });

  it('the owner saves Working books, Masters and new unnumbered keys', async () => {
    who.email = OWNER_EMAIL;
    expect((await save(WORKING)).status).toBe(200);
    const masterAt = (db.rows.get(MASTER)?.updatedAt as Date).toISOString();
    expect((await save(MASTER, {}, 'edit', masterAt)).status).toBe(200);
    expect((await save(NEW_KEY)).status).toBe(200);
    expect((db.rows.get(MASTER)?.fields as { marker?: string }).marker).toBe('edit');
    expect(db.rows.has(NEW_KEY)).toBe(true);
  });

  it('numbered books save for anyone, as before', async () => {
    expect((await save(NUMBERED)).status).toBe(200);
  });
});

describe('Drive save', () => {
  it('anyone else: a Working book and a key with no book get one answer (403, same body); a Master 403; Drive untouched', async () => {
    const w = await driveSave(WORKING);
    const n = await driveSave(NEW_KEY);
    const answer = { status: n.status, body: await n.json() };
    expect({ status: w.status, body: await w.json() }).toEqual(answer);
    expect(answer).toEqual({ status: 403, body: { error: OWNER_ONLY_START_MESSAGE, code: OWNER_ONLY_START_CODE } });
    const m = await driveSave(MASTER);
    expect(m.status).toBe(403);
    expect((await m.json()).code).toBe(MASTER_READ_ONLY_CODE);
    expect(drive.save).not.toHaveBeenCalled();
  });

  it('a loose spelling with a Drive copy answers as a key with no book', async () => {
    driveLooseCopies();
    const w = await driveSave(WORKING.toLowerCase());
    const n = await driveSave('UNNUMBERED-xxxxxxxxxxxxxxxxxxxx'.toLowerCase());
    expect({ status: w.status, body: await w.json() }).toEqual({ status: n.status, body: await n.json() });
    expect(w.status).toBe(403);
    expect(drive.save).not.toHaveBeenCalled();
  });

  it('the owner saves to Drive as before', async () => {
    who.email = OWNER_EMAIL;
    expect((await driveSave(WORKING)).status).toBe(200);
    expect(drive.save).toHaveBeenCalledTimes(1);
  });

  it('owner Drive POST preserves link keys from the stored book (preserveLinkCtx)', async () => {
    who.email = OWNER_EMAIL;
    const M = 'UNNUMBERED-linkmasterxxxxxxxxxxxx';
    const W = 'UNNUMBERED-linkworkingxxxxxxxxxxx';
    seed(M, 'Master');
    const row = db.rows.get(M)!;
    row.ctx = { ...(row.ctx as object), masterName: 'Link Master', masterOf: W, publishedAt: '2026-01-01T00:00:00.000Z' };
    seed(W, 'Working');
    const wrow = db.rows.get(W)!;
    wrow.ctx = { ...(wrow.ctx as object), workingOf: M };

    drive.save.mockClear();
    // Client omits workingOf and tries to clear the link.
    const res = await DRIVE_SAVE(
      req('/api/drafts/drive', {
        documentNumber: W,
        ctx: { documentNumber: W, projectType: 'PS', client: 'Forged' },
        fields: { marker: 'drive-edit' },
      })
    );
    expect(res.status).toBe(200);
    expect(drive.save).toHaveBeenCalled();
    const arg = drive.save.mock.calls[0][0] as { body: { ctx: Record<string, unknown> } };
    expect(arg.body.ctx.workingOf).toBe(M);
    expect(arg.body.ctx.client).toBe('Forged');

    drive.save.mockClear();
    // Client tries to demote a Master / inject workingOf — link keys stay server-owned.
    const mres = await DRIVE_SAVE(
      req('/api/drafts/drive', {
        documentNumber: M,
        ctx: { documentNumber: M, projectType: 'PS', manualStatus: 'Working', workingOf: W },
        fields: { marker: 'drive-master' },
      })
    );
    expect(mres.status).toBe(200);
    const marg = drive.save.mock.calls[0][0] as { body: { ctx: Record<string, unknown> } };
    expect(marg.body.ctx.manualStatus).toBe('Master');
    expect(marg.body.ctx.workingOf).toBeUndefined();
    expect(marg.body.ctx.masterOf).toBe(W);
    expect(marg.body.ctx.masterName).toBe('Link Master');
  });
});

describe('Rename and Assign number', () => {
  it('anyone else: a Working book is missing (404); a Master is read-only (403); nothing moves', async () => {
    const before = snapshot();
    expect((await rename(WORKING, WORKING, { client: 'X' })).status).toBe(404);
    expect((await rename(WORKING, 'MCI-PS-9999997-E2E2-OMM-REV0')).status).toBe(404);
    const m = await rename(MASTER, MASTER, { client: 'X' });
    expect(m.status).toBe(403);
    expect((await m.json()).code).toBe(MASTER_READ_ONLY_CODE);
    const moved = await rename(MASTER, 'MCI-PS-9999997-E2E2-OMM-REV0');
    expect(moved.status).toBe(403);
    expect((await moved.json()).code).toBe(MASTER_READ_ONLY_CODE);
    expect(snapshot()).toBe(before);
  });

  it('a Master with a Drive copy, any spelling: the owner gets 409 keeps-its-key, anyone else 403; nothing moves', async () => {
    driveLooseCopies();
    const before = snapshot();
    for (const from of [MASTER, MASTER.toLowerCase()]) {
      who.email = OWNER_EMAIL;
      const o = await rename(from, 'MCI-PS-9999997-E2E2-OMM-REV0');
      expect(o.status).toBe(409);
      expect((await o.json()).code).toBe(MASTER_KEEPS_KEY_CODE);
      who.email = WRITER;
      const w = await rename(from, 'MCI-PS-9999997-E2E2-OMM-REV0');
      expect(w.status).toBe(403);
      expect((await w.json()).code).toBe(MASTER_READ_ONLY_CODE);
    }
    expect(snapshot()).toBe(before);
    expect(drive.save).not.toHaveBeenCalled();
    expect(drive.del).not.toHaveBeenCalled();
  });

  it('a Master keeps its key, for the owner too (409); its same-key save still works for the owner', async () => {
    who.email = OWNER_EMAIL;
    const res = await rename(MASTER, 'MCI-PS-9999997-E2E2-OMM-REV0');
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe(MASTER_KEEPS_KEY_CODE);
    expect(db.rows.has(MASTER)).toBe(true);
    expect((await rename(MASTER, MASTER, { client: 'X' })).status).toBe(200);
  });
});

describe('Copy', () => {
  it('anyone else cannot copy a Working book (answered as missing)', async () => {
    const w = await copy(WORKING, 'MCI-PS-9999997-E2E-COPYW-OMM-REV0');
    expect(w.status).not.toBe(200);
    expect(JSON.stringify(await w.json())).toMatch(/No saved book/);
    expect(db.rows.has('MCI-PS-9999997-E2E-COPYW-OMM-REV0')).toBe(false);
  });
});

describe('Check, Revise and Register & Open on placeholder keys', () => {
  it('Check refuses any spelling of a placeholder key (400), as before', async () => {
    for (const n of [WORKING, WORKING.toLowerCase()]) {
      expect((await CHECK(req('/api/drafts/check?n=' + encodeURIComponent(n)))).status).toBe(400);
    }
  });

  it('Revise from a Working book answers as for a missing one', async () => {
    const w = await REVISE(req('/api/drafts/revise', { from: WORKING, revision: '1' }));
    const missing = await REVISE(req('/api/drafts/revise', { from: 'UNNUMBERED-xxxxxxxxxxxxxxxxxxxx', revision: '1' }));
    expect(w.status).toBe(missing.status);
    expect(await w.json()).toEqual(await missing.json());
  });

  it('Register & Open never stores a placeholder key', async () => {
    const res = await OPEN_NEW(req('/api/drafts/open-new', { documentNumber: WORKING.toLowerCase(), ctx: {} }));
    expect(res.status).not.toBe(200);
    expect(db.rows.has(WORKING.toLowerCase())).toBe(false);
  });
});

describe('every write path answers a Working book as a key with no book', () => {
  const NONE = 'UNNUMBERED-xxxxxxxxxxxxxxxxxxxx';
  const answer = async (res: Response, key: string) => ({ status: res.status, body: JSON.stringify(await res.json()).split(key).join('<key>') });
  const paths: [string, (k: string) => Promise<Response>][] = [
    ['Save Draft', (k) => save(k)],
    ['Drive save', (k) => driveSave(k)],
    ['same-key rename', (k) => rename(k, k, { client: 'X' })],
    ['Assign number', (k) => rename(k, 'MCI-PS-9999997-E2E3-OMM-REV0')],
    ['Copy', (k) => copy(k, 'MCI-PS-9999997-E2E-COPYX-OMM-REV0')],
    ['Revise', (k) => REVISE(req('/api/drafts/revise', { from: k, revision: '1' }))],
    ['Check', (k) => CHECK(req('/api/drafts/check?n=' + encodeURIComponent(k)))],
    ['Register & Open', (k) => OPEN_NEW(req('/api/drafts/open-new', { documentNumber: k, ctx: {} }))],
  ];
  for (const [name, call] of paths) {
    for (const loose of [false, true]) {
      it(`${name}${loose ? ' (loose spelling, Drive copy present)' : ''}: same status and body`, async () => {
        if (loose) driveLooseCopies();
        const before = snapshot();
        const k = (key: string) => (loose ? key.toLowerCase() : key);
        const w = await answer(await call(k(WORKING)), k(WORKING));
        const n = await answer(await call(k(NONE)), k(NONE));
        expect(w).toEqual(n);
        expect(w.status).not.toBe(200);
        expect(snapshot()).toBe(before);
        expect(drive.save).not.toHaveBeenCalled();
      });
    }
  }
});

describe('the WET master is never written by these paths', () => {
  it('anyone else: save, Drive save, rename, Assign number, loose spellings: refused and untouched', async () => {
    const before = JSON.stringify(db.rows.get(WET));
    for (const n of [WET, WET.toLowerCase(), WET.replace('-', '\u2013')]) {
      expect((await save(n, { manualStatus: 'Working' })).status).not.toBe(200);
      expect((await driveSave(n)).status).not.toBe(200);
      expect((await rename(n, n, { manualStatus: 'Working' })).status).not.toBe(200);
      expect((await rename(n, 'MCI-PS-9999997-E2E-WET-OMM-REV0')).status).not.toBe(200);
    }
    expectWetUntouched(before);
  });

  it('the owner cannot move it to another key either', async () => {
    who.email = OWNER_EMAIL;
    const before = JSON.stringify(db.rows.get(WET));
    expect((await rename(WET, 'MCI-PS-9999997-E2E-WET-OMM-REV0')).status).toBe(409);
    expect((await rename(WET, 'MCI-PS-9999997-E2E-WET2-OMM-REV0')).status).toBe(409);
    expectWetUntouched(before);
  });
});

describe('dashboard: the start card for a manual without a number', () => {
  const render = (email: string) =>
    renderToStaticMarkup(createElement(SessionEmailContext.Provider, { value: email }, createElement(NewUnnumberedManual)));

  it('is shown to the owner only', () => {
    expect(render(OWNER_EMAIL)).not.toBe('');
    expect(render(WRITER)).toBe('');
  });
});
