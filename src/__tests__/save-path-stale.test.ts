// One save path for every book: a draft save carries the stored version it was based on
// (baseVersion), and the server refuses it (409 BOOK_STALE, nothing written) when another tab or
// computer saved since. Saves without a version, and the Master stamp check, work as before.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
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
import { GET as LOAD } from '@/app/api/drafts/[documentNumber]/route';
import { OWNER_EMAIL } from '@/lib/owner';
import { BOOK_DELETED_CODE, BOOK_DELETED_MESSAGE, BOOK_STALE_CODE, BOOK_STALE_MESSAGE, MASTER_STALE_CODE } from '@/lib/book-access';

const num = `MCI\u2013TRT-9999997\u2013E2E STALE\u2013PLANT\u2013OMM\u2013REV0.1`;
const U = 'UNNUMBERED-stalestalestale0123456789';
const WRITER = 'writer@motorcontrols.com';

const post = (handler: (r: NextRequest) => Promise<Response>, url: string, body: unknown) =>
  handler(new Request('http://localhost' + url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }) as unknown as NextRequest);
let clock = Date.parse('2026-11-18T12:00:00Z');
const save = async (documentNumber: string, marker: string, extra: Record<string, unknown> = {}, ctx: Record<string, unknown> = {}) => {
  clock += 1000;
  vi.setSystemTime(clock);
  const res = await post(SAVE, '/api/drafts', { documentNumber, ctx: { documentNumber, projectType: 'TRT', ...ctx }, fields: { marker }, ...extra });
  return { res, body: (await res.json()) as Record<string, unknown> };
};
const load = async (n: string) => {
  const res = await LOAD(new Request('http://localhost/api/drafts/x') as unknown as NextRequest, { params: Promise.resolve({ documentNumber: encodeURIComponent(n) }) });
  return (await res.json()) as { draft?: Record<string, unknown> };
};
const marker = (n: string) => (db.rows.get(n) as { fields?: { marker?: string } } | undefined)?.fields?.marker;

beforeEach(() => {
  db.rows = new Map();
  db.seq = 0;
  reg.entries = [{ id: 'e1', documentNumber: num, baseKey: 'TRT|9999997|OMM', revision: '0.1', status: 'Current', supersededBy: null }];
  reg.seq = 1;
  reg.down = false;
  who.email = WRITER;
  vi.useFakeTimers({ toFake: ['Date'] });
});
afterEach(() => {
  vi.useRealTimers();
});

describe('a draft save names the version it was based on', () => {
  it('open gives the stored version; a save from it lands and returns the next version', async () => {
    const first = await save(num, 'v1');
    expect(first.res.status).toBe(200);
    const opened = await load(num);
    expect(opened.draft?.serverVersion).toBe(first.body.serverVersion);
    expect(String(opened.draft?.serverVersion)).toMatch(/^\d{4}-\d\d-\d\dT/);
    const next = await save(num, 'v2', { baseVersion: opened.draft?.serverVersion });
    expect(next.res.status).toBe(200);
    expect(next.body.serverVersion).not.toBe(first.body.serverVersion);
    expect(marker(num)).toBe('v2');
  });

  it('two tabs open the same version: the second save is refused (409) and the first one is kept', async () => {
    const opened = (await save(num, 'v1')).body.serverVersion;
    const tabA = await save(num, 'from tab A', { baseVersion: opened });
    expect(tabA.res.status).toBe(200);
    const tabB = await save(num, 'from tab B', { baseVersion: opened });
    expect(tabB.res.status).toBe(409);
    expect(tabB.body).toEqual({ error: BOOK_STALE_MESSAGE, code: BOOK_STALE_CODE });
    expect(marker(num)).toBe('from tab A');
    // Tab B, told so, keeps its version on purpose: Save Draft without a version replaces it.
    const kept = await save(num, 'from tab B');
    expect(kept.res.status).toBe(200);
    expect(marker(num)).toBe('from tab B');
  });

  it('a book deleted since the page opened it is not brought back by a save from that page (404)', async () => {
    const opened = (await save(num, 'v1')).body.serverVersion;
    db.rows.delete(num); // the owner deleted the book in another tab
    const stale = await save(num, 'from the old tab', { baseVersion: opened });
    expect(stale.res.status).toBe(404);
    expect(stale.body).toEqual({ error: BOOK_DELETED_MESSAGE, code: BOOK_DELETED_CODE });
    expect(db.rows.has(num)).toBe(false);
  });

  it('the version is not stored in the book', async () => {
    const opened = (await save(num, 'v1')).body.serverVersion;
    await save(num, 'v2', { baseVersion: opened });
    const row = db.rows.get(num) as Record<string, unknown>;
    expect(JSON.stringify(row)).not.toContain('baseVersion');
  });

  it('a Master save still uses its own stamp check (MASTER_STALE), untouched', async () => {
    who.email = OWNER_EMAIL;
    const at = new Date('2026-11-18T11:00:00.000Z');
    // Stored with the division its saves send (a save may not change a book's template).
    db.rows.set(U, { id: 'm', documentNumber: U, ctx: { documentNumber: U, projectType: 'TRT', manualStatus: 'Master' }, fields: { marker: 'm1' }, createdAt: at, updatedAt: at });
    const stale = await save(U, 'm2', { baseUpdatedAt: '2020-01-01T00:00:00.000Z' }, { manualStatus: 'Master' });
    expect(stale.res.status).toBe(409);
    expect(stale.body.code).toBe(MASTER_STALE_CODE);
    expect(marker(U)).toBe('m1');
    const fresh = await save(U, 'm2', { baseUpdatedAt: at.toISOString() }, { manualStatus: 'Master' });
    expect(fresh.res.status).toBe(200);
    expect(marker(U)).toBe('m2');
  });
});
