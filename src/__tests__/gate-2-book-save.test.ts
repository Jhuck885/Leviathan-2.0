// Save Draft needs the number on the register first (new numbered books only), and Master is the
// owner's label: anyone else's save or same-number rename keeps the stored label.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NextRequest } from 'next/server';

type Row = Record<string, unknown> & { id: string; documentNumber: string };
type Entry = {
  id: string;
  documentNumber: string;
  baseKey: string;
  revision: string;
  status: 'Current' | 'Superseded';
  supersededBy: string | null;
};

const db = vi.hoisted(() => ({ rows: new Map<string, Row>(), seq: 0 }));
const reg = vi.hoisted(() => ({ entries: [] as Entry[], seq: 0, down: false }));

const who = vi.hoisted(() => ({ email: 'writer@motorcontrols.com' }));
vi.mock('next-auth', () => ({ getServerSession: async () => ({ user: { email: who.email } }) }));
vi.mock('@/lib/auth', () => ({ authOptions: {} }));
vi.mock('@/lib/drive-drafts', () => ({
  driveDraftsConfigured: () => false,
  saveDraftToDrive: vi.fn(),
  deleteDraftFromDrive: vi.fn(),
  findDraftFileId: vi.fn(),
  loadDraftFromDrive: vi.fn(),
  listDraftsFromDrive: async () => [],
}));
vi.mock('@/lib/prisma', () => {
  const omManualDraft = {
    findUnique: async ({ where }: { where: { documentNumber: string } }) => db.rows.get(where.documentNumber) ?? null,
    upsert: async ({ where, create, update }: { where: { documentNumber: string }; create: Record<string, unknown>; update: Record<string, unknown> }) => {
      const prev = db.rows.get(where.documentNumber);
      const now = new Date();
      const row = (prev
        ? { ...prev, ...update, updatedAt: now }
        : { id: 'r' + ++db.seq, createdAt: now, updatedAt: now, ...create }) as Row;
      db.rows.set(where.documentNumber, row);
      return row;
    },
    create: async ({ data }: { data: Record<string, unknown> }) => {
      const now = new Date();
      const n = String(data.documentNumber);
      const row = { id: 'r' + ++db.seq, createdAt: now, updatedAt: now, ...data, documentNumber: n } as Row;
      db.rows.set(n, row);
      return row;
    },
    update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
      const prev = [...db.rows.values()].find((r) => r.id === where.id);
      if (!prev) throw new Error('Record to update not found.');
      const row = { ...prev, ...data, updatedAt: new Date() } as Row;
      db.rows.set(prev.documentNumber, row);
      return row;
    },
    deleteMany: async ({ where }: { where: { documentNumber: string } }) => ({ count: db.rows.delete(where.documentNumber) ? 1 : 0 }),
  };
    return {
    isDatabaseConfigured: () => true,
    prisma: {
      omManualDraft,
      $queryRaw: async () => [],
      $executeRaw: async () => undefined,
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
              return row ? [{ id: row.id, updatedAt: row.updatedAt as Date, ctx: (row as { ctx?: unknown }).ctx }] : [];
            },
          });
        } catch (err) {
          db.rows = snapshot;
          throw err;
        }
      },
    },
  };
});
vi.mock('@/repositories/implementations/prisma-document-register-repository', () => ({
  getPrismaDocumentRegisterRepository: () => ({
    getByDocumentNumber: async (n: string) => {
      if (reg.down) throw new Error('register down');
      return reg.entries.find((e) => e.documentNumber === n) ?? null;
    },
    getCurrentByBaseKey: async (k: string) => reg.entries.find((e) => e.baseKey === k && e.status === 'Current') ?? null,
    // Like the repository: every Current row of the document is superseded by the new one.
    issueNextRevision: async (i: { fromNumber: string; documentNumber: string; baseKey: string; revision: string }) => {
      for (const e of reg.entries) {
        if (e.baseKey === i.baseKey && e.status === 'Current') Object.assign(e, { status: 'Superseded', supersededBy: i.documentNumber });
      }
      const entry: Entry = { id: 'e' + ++reg.seq, documentNumber: i.documentNumber, baseKey: i.baseKey, revision: i.revision, status: 'Current', supersededBy: null };
      reg.entries.push(entry);
      return entry;
    },
  }),
}));

import { POST as SAVE } from '@/app/api/drafts/route';
import { POST as REVISE } from '@/app/api/drafts/revise/route';
import { POST as RENAME } from '@/app/api/drafts/rename/route';
import { OWNER_EMAIL } from '@/lib/owner';
import { MASTER_READ_ONLY_CODE, MASTER_READ_ONLY_MESSAGE, OWNER_ONLY_START_CODE, OWNER_ONLY_START_MESSAGE } from '@/lib/book-access';

const num = (rev: string) => `MCI\u2013TRT-9999997\u2013E2E GATE2\u2013PLANT\u2013OMM\u2013REV${rev}`;
const BASE = 'TRT|9999997|OMM';
const U = 'UNNUMBERED-abcdefghij0123456789';
const WRITER = 'writer@motorcontrols.com';

const post = (handler: (r: NextRequest) => Promise<Response>, url: string, body: unknown) =>
  handler(new Request('http://localhost' + url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }) as unknown as NextRequest);
const save = (documentNumber: string, ctx: Record<string, unknown> = {}, marker = 'm') =>
  post(SAVE, '/api/drafts', { documentNumber, ctx: { documentNumber, projectType: 'TRT', ...ctx }, fields: { marker } });
const stored = (n: string) => db.rows.get(n) as (Row & { ctx?: Record<string, unknown>; fields?: { marker?: string } }) | undefined;
const register = (n: string, revision = '0.1') =>
  reg.entries.push({ id: 'e' + ++reg.seq, documentNumber: n, baseKey: BASE, revision, status: 'Current', supersededBy: null });

beforeEach(() => {
  db.rows = new Map();
  db.seq = 0;
  reg.entries = [];
  reg.seq = 0;
  reg.down = false;
  who.email = WRITER;
});

describe('Save Draft needs a register row for a new numbered book', () => {
  it('a new numbered book with no register row is refused (409) and nothing is stored', async () => {
    const res = await save(num('0.1'));
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.code).toBe('NOT_REGISTERED');
    expect(body.error).toContain(num('0.1'));
    expect(body.error).toMatch(/Register & Open/);
    expect(stored(num('0.1'))).toBeUndefined();
  });

  it('a registered number saves as before', async () => {
    register(num('0.1'));
    expect((await save(num('0.1'), {}, 'v1')).status).toBe(200);
    expect(stored(num('0.1'))?.fields?.marker).toBe('v1');
  });

  it('a book already stored with no register row keeps saving', async () => {
    // Stored before Save Draft needed a register row.
    const t = new Date('2026-01-01T00:00:00Z');
    db.rows.set(num('0.1'), { id: 'old', documentNumber: num('0.1'), ctx: { documentNumber: num('0.1') }, fields: { marker: 'old' }, createdAt: t, updatedAt: t });
    const res = await save(num('0.1'), {}, 'new');
    expect(res.status).toBe(200);
    expect(stored(num('0.1'))?.fields?.marker).toBe('new');
  });

  it('unnumbered manuals (the owner) need no row; a template key is not a Save Draft target', async () => {
    who.email = OWNER_EMAIL;
    expect((await save(U)).status).toBe(200);
    expect((await save('TEMPLATE::user:x')).status).toBe(400);
    expect(stored('TEMPLATE::user:x')).toBeUndefined();
  });

  it('Revise still stores the next revision before its row exists', async () => {
    register(num('0.1'));
    expect((await save(num('0.1'))).status).toBe(200);
    expect((await post(REVISE, '/api/drafts/revise', { from: num('0.1'), revision: '0.2', ctx: {} })).status).toBe(200);
    expect(stored(num('0.2'))).toBeDefined();
  });
});

describe('Master is the owner\'s label', () => {
  it('anyone else cannot start an unnumbered manual, as Master or not: 403 and nothing stored', async () => {
    for (const status of ['Master', 'Working', undefined]) {
      const res = await save(U, { manualStatus: status });
      expect(res.status).toBe(403);
      expect(await res.json()).toEqual({ error: OWNER_ONLY_START_MESSAGE, code: OWNER_ONLY_START_CODE });
    }
    expect(stored(U)).toBeUndefined();
  });

  it('anyone else\'s new numbered book cannot start as a Master', async () => {
    register(num('0.1'));
    expect((await save(num('0.1'), { manualStatus: 'Master', masterNumber: num('0.1') })).status).toBe(200);
    expect(stored(num('0.1'))?.ctx).not.toHaveProperty('manualStatus');
    expect(stored(num('0.1'))?.ctx).not.toHaveProperty('masterNumber');
  });

  it('anyone else\'s save keeps the owner\'s Master, and cannot turn Working into Master', async () => {
    who.email = OWNER_EMAIL;
    expect((await save(U, { manualStatus: 'Master' }, 'owner')).status).toBe(200);
    expect(stored(U)?.ctx?.manualStatus).toBe('Master');
    const U2 = 'UNNUMBERED-zzzzzzzzzz0123456789';
    expect((await save(U2, { manualStatus: 'Working' }, 'owner')).status).toBe(200);
    who.email = WRITER;
    // The Master is read-only for anyone else.
    const master = await save(U, { manualStatus: 'Working' }, 'writer');
    expect(master.status).toBe(403);
    expect(await master.json()).toEqual({ error: MASTER_READ_ONLY_MESSAGE, code: MASTER_READ_ONLY_CODE });
    expect(stored(U)?.ctx?.manualStatus).toBe('Master');
    expect(stored(U)?.fields?.marker).toBe('owner');
    // A Working book answers as a key with no book does (cannot start).
    const working = await save(U2, { manualStatus: 'Master' }, 'writer');
    expect(working.status).toBe(403);
    expect(await working.json()).toEqual({ error: OWNER_ONLY_START_MESSAGE, code: OWNER_ONLY_START_CODE });
    expect(stored(U2)?.ctx?.manualStatus).toBe('Working');
    expect(stored(U2)?.fields?.marker).toBe('owner');
  });

  it('the owner sets Master; the server keeps Master on later saves (cannot clear)', async () => {
    who.email = OWNER_EMAIL;
    expect((await save(U, { manualStatus: 'Master' })).status).toBe(200);
    expect(stored(U)?.ctx?.manualStatus).toBe('Master');
    const base = (stored(U)?.updatedAt as Date).toISOString();
    const res = await post(SAVE, '/api/drafts', {
      documentNumber: U,
      ctx: { documentNumber: U, projectType: 'TRT', manualStatus: 'Working' },
      fields: { marker: 'm' },
      baseUpdatedAt: base,
    });
    expect(res.status).toBe(200);
    expect(stored(U)?.ctx?.manualStatus).toBe('Master');
  });

  it('anyone else\'s same-number rename cannot set Master or change the book', async () => {
    who.email = OWNER_EMAIL;
    expect((await save(U, { manualStatus: 'Working' })).status).toBe(200);
    who.email = WRITER;
    const res = await post(RENAME, '/api/drafts/rename', { from: U, to: U, ctx: { manualStatus: 'Master', client: 'NEW CLIENT' } });
    expect(res.status).toBe(404);
    expect(stored(U)?.ctx?.manualStatus).toBe('Working');
    expect(stored(U)?.ctx?.client).toBeUndefined();
    who.email = OWNER_EMAIL;
    expect((await save(U, { manualStatus: 'Master' })).status).toBe(200);
    who.email = WRITER;
    const onMaster = await post(RENAME, '/api/drafts/rename', { from: U, to: U, ctx: { client: 'NEW CLIENT' } });
    expect(onMaster.status).toBe(403);
    expect((await onMaster.json()).code).toBe(MASTER_READ_ONLY_CODE);
    expect(stored(U)?.ctx?.client).toBeUndefined();
  });
});
