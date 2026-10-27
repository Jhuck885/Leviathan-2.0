// Register & Open on an official template stores the new number's book with its Current row in one
// request; if the book is not stored the row is removed, and nothing stored is written over.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NextRequest } from 'next/server';

type Row = Record<string, unknown> & { id: string; documentNumber: string };
type Entry = { id: string; documentNumber: string; baseKey: string; status: string } & Record<string, unknown>;

const db = vi.hoisted(() => ({ rows: new Map<string, Row>(), seq: 0, failWrite: false, failDelete: 0 }));
const reg = vi.hoisted(() => ({ entries: [] as Entry[], seq: 0, down: false, addError: null as Error | null, failRemove: false }));
const drive = vi.hoisted(() => ({ configured: false, save: vi.fn(), del: vi.fn() }));
const auth = vi.hoisted(() => ({ email: 'writer@motorcontrols.com' }));

const { omManualDraft } = vi.hoisted(() => {
  const p2002 = () => Object.assign(new Error('Unique constraint failed'), { code: 'P2002' });
  const omManualDraft = {
    findUnique: async ({ where }: { where: { documentNumber: string } }) => db.rows.get(where.documentNumber) ?? null,
    findFirst: async () => null,
    findMany: async () => [...db.rows.values()],
    create: async ({ data }: { data: Record<string, unknown> }) => {
      if (db.failWrite) throw new Error('database write failed');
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
    deleteMany: async ({ where }: { where: { documentNumber: string } }) => {
      if (db.failDelete > 0) {
        db.failDelete--;
        throw new Error('database delete failed');
      }
      return { count: db.rows.delete(where.documentNumber) ? 1 : 0 };
    },
  };
  return { omManualDraft };
});

vi.mock('next-auth', () => ({ getServerSession: async () => ({ user: { email: auth.email } }) }));
vi.mock('@/lib/auth', () => ({ authOptions: {} }));
vi.mock('@/lib/auth-users', () => ({ canRegisterOrSignIn: () => ({ ok: true }) }));
vi.mock('@/lib/prisma', () => ({
  isDatabaseConfigured: () => true,
  prisma: {
    omManualDraft,
    $queryRaw: async () => [],
    $transaction: async (fn: (tx: { omManualDraft: typeof omManualDraft }) => Promise<unknown>) => {
      const snapshot = new Map(db.rows);
      try {
        return await fn({ omManualDraft });
      } catch (err) {
        db.rows = snapshot;
        throw err;
      }
    },
  },
}));
vi.mock('@/lib/drive-drafts', () => ({
  driveDraftsConfigured: () => drive.configured,
  saveDraftToDrive: (...a: unknown[]) => drive.save(...a),
  deleteDraftFromDrive: (...a: unknown[]) => drive.del(...a),
  findDraftFileId: async () => null,
  loadDraftFromDrive: async () => null,
  listDraftsFromDrive: async () => [],
}));
vi.mock('@/repositories/implementations/prisma-document-register-repository', () => ({
  registerCurrentConflictMessage: (n: string) => `${n} is already Current in the register.`,
  getPrismaDocumentRegisterRepository: () => ({
    getByDocumentNumber: async (n: string) => {
      if (reg.down) throw new Error('register down');
      return reg.entries.find((e) => e.documentNumber === n) ?? null;
    },
    getCurrentByBaseKey: async (k: string) => {
      if (reg.down) throw new Error('register down');
      return reg.entries.find((e) => e.baseKey === k && e.status === 'Current') ?? null;
    },
    add: async (e: Omit<Entry, 'id'>) => {
      if (reg.addError) throw reg.addError;
      const row = { ...e, id: 'reg' + ++reg.seq } as Entry;
      reg.entries.push(row);
      return row;
    },
    remove: async (id: string) => {
      if (reg.failRemove) throw new Error('register remove failed');
      reg.entries = reg.entries.filter((e) => e.id !== id);
    },
    issueNextRevision: async () => {
      throw new Error('register write failed');
    },
  }),
}));

import { POST as OPEN_NEW } from '@/app/api/drafts/open-new/route';
import { GET as GET_BOOK } from '@/app/api/drafts/[documentNumber]/route';
import { templateBookPayload } from '@/lib/om-register-launch';

const U = 'UNNUMBERED-abcdefghij0123456789';
const A = 'MCI\u2013PS-9999997\u2013E2E GATE2B\u2013PLANT\u2013OMM\u2013REV0.1';
const BASE = 'PS|9999997|OMM';

const post = (handler: (r: NextRequest) => Promise<Response>, url: string, body: unknown) =>
  handler(new Request('http://localhost' + url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }) as unknown as NextRequest);

function seed(n: string, ctx: Record<string, unknown> = {}) {
  const now = new Date('2026-01-01T00:00:00Z');
  db.rows.set(n, {
    id: 'seed-' + n,
    documentNumber: n,
    ctx: { documentNumber: n, projectType: 'TRT', docType: 'OMM', ...ctx },
    fields: { marker: n },
    customSections: {},
    mediaMap: {},
    cover: {},
    revisionRows: [],
    status: 'draft',
    createdBy: 'seed@motorcontrols.com',
    updatedBy: 'seed@motorcontrols.com',
    createdAt: now,
    updatedAt: now,
  });
}

beforeEach(() => {
  db.rows = new Map();
  db.seq = 0;
  reg.entries = [];
  reg.seq = 0;
  reg.down = false;
  reg.addError = null;
  reg.failRemove = false;
  db.failWrite = false;
  db.failDelete = 0;
  auth.email = 'writer@motorcontrols.com';
  drive.configured = false;
  drive.save.mockReset().mockResolvedValue({ fileId: 'f1', name: 'x', folderId: 'd' });
  drive.del.mockReset().mockResolvedValue(true);
});

const CTX = {
  documentNumber: A,
  projectType: 'PS',
  projectNumber: '9999997',
  client: 'E2E GATE2B',
  description: 'PLANT',
  docType: 'OMM',
  docTypeName: 'O&M Manual',
  revision: '0.1',
  revisionLabel: 'Initial draft for review',
  psTemplateId: 'ps-go-by',
};
const openNew = (body: unknown = templateBookPayload(A, CTX)) => post(OPEN_NEW, '/api/drafts/open-new', body);
const getBook = (n: string) =>
  GET_BOOK(new Request('http://localhost/api/drafts/' + encodeURIComponent(n)) as unknown as NextRequest, {
    params: Promise.resolve({ documentNumber: encodeURIComponent(n) }),
  } as never);

describe('Register & Open on an official template (PS Go-By): POST /api/drafts/open-new', () => {
  it('stores the book and adds its Current row, so leaving without Save Draft keeps both', async () => {
    const res = await openNew();
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data).toMatchObject({ ok: true, documentNumber: A, register: { documentNumber: A, status: 'Current' } });
    expect(reg.entries).toHaveLength(1);
    expect(reg.entries[0]).toMatchObject({
      documentNumber: A,
      baseKey: BASE,
      projectType: 'PS',
      projectNumber: '9999997',
      client: 'E2E GATE2B',
      description: 'PLANT',
      category: 'om',
      docType: 'OMM',
      revision: '0.1',
      revisionType: 'review',
      status: 'Current',
      createdBy: 'writer@motorcontrols.com',
    });
    const row = db.rows.get(A)!;
    expect(row).toMatchObject({ documentNumber: A, fields: {}, customSections: {}, mediaMap: {}, cover: {}, revisionRows: [] });
    expect((row.ctx as Record<string, unknown>).psTemplateId).toBe('ps-go-by');
    // The book is there to open (GET 200), with no Save Draft.
    const got = await getBook(A);
    expect(got.status).toBe(200);
    expect((await got.json()).draft).toMatchObject({ documentNumber: A });
  });

  it('removes the row again when the book is not stored, and opens nothing', async () => {
    db.failWrite = true;
    const res = await openNew();
    expect(res.status).toBeGreaterThanOrEqual(500);
    expect(reg.entries).toEqual([]);
    expect(db.rows.has(A)).toBe(false);
  });

  it('removes a Drive copy written before the database failed', async () => {
    drive.configured = true;
    db.failWrite = true;
    expect((await openNew()).status).toBeGreaterThanOrEqual(500);
    expect(reg.entries).toEqual([]);
    expect(drive.del).toHaveBeenCalled();
  });

  it('refuses a number already Current in the register, and keeps its book as it was', async () => {
    reg.entries.push({ id: 'reg0', documentNumber: A, baseKey: BASE, status: 'Current' });
    seed(A);
    const res = await openNew();
    expect(res.status).toBe(409);
    expect(reg.entries).toHaveLength(1);
    expect(db.rows.get(A)!.fields).toEqual({ marker: A });
  });

  it('refuses a number that already has a book, adding no row and writing nothing over it', async () => {
    seed(A);
    const res = await openNew();
    expect(res.status).toBe(409);
    expect(reg.entries).toEqual([]);
    expect(db.rows.get(A)!.fields).toEqual({ marker: A });
  });

  it('refuses when another revision of the document is Current', async () => {
    reg.entries.push({ id: 'reg0', documentNumber: A.replace('REV0.1', 'REV0.2'), baseKey: BASE, status: 'Current' });
    expect((await openNew()).status).toBe(409);
    expect(db.rows.has(A)).toBe(false);
  });

  it('stores nothing when the register cannot be read', async () => {
    reg.down = true;
    expect((await openNew()).status).toBe(503);
    expect(db.rows.has(A)).toBe(false);
  });

  it('refuses unnumbered and missing numbers', async () => {
    expect((await openNew(templateBookPayload(U, { ...CTX, documentNumber: U }))).status).toBe(400);
    expect((await openNew({ ctx: CTX })).status).toBe(400);
    expect(reg.entries).toEqual([]);
    expect(db.rows.size).toBe(0);
  });
});
