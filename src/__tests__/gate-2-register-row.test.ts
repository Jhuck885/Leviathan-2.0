// Every numbered book has its register row: Assign number and Correct number add the new number's
// Current row with the move (or use the row it already has), Save Draft stores no new numbered
// book when the register cannot be read, and the Drive-only save follows Save Draft's rules.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NextRequest } from 'next/server';

type Row = Record<string, unknown> & { id: string; documentNumber: string };
type Entry = { id: string; documentNumber: string; baseKey: string; status: string } & Record<string, unknown>;

const db = vi.hoisted(() => ({ rows: new Map<string, Row>(), seq: 0 }));
const reg = vi.hoisted(() => ({ entries: [] as Entry[], seq: 0, down: false }));
const drive = vi.hoisted(() => ({ configured: false, save: vi.fn() }));

const { omManualDraft } = vi.hoisted(() => {
  const p2002 = () => Object.assign(new Error('Unique constraint failed'), { code: 'P2002' });
  const omManualDraft = {
    findUnique: async ({ where }: { where: { documentNumber: string } }) => db.rows.get(where.documentNumber) ?? null,
    findFirst: async () => null,
    findMany: async () => [...db.rows.values()],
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
    deleteMany: async ({ where }: { where: { documentNumber: string } }) => ({ count: db.rows.delete(where.documentNumber) ? 1 : 0 }),
  };
  return { omManualDraft };
});

vi.mock('next-auth', () => ({ getServerSession: async () => ({ user: { email: 'writer@motorcontrols.com' } }) }));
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
  deleteDraftFromDrive: vi.fn(),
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
      const row = { ...e, id: 'reg' + ++reg.seq } as Entry;
      reg.entries.push(row);
      return row;
    },
    remove: async (id: string) => {
      reg.entries = reg.entries.filter((e) => e.id !== id);
    },
  }),
}));

import { POST as RENAME } from '@/app/api/drafts/rename/route';
import { POST as SAVE } from '@/app/api/drafts/route';
import { POST as DRIVE_SAVE } from '@/app/api/drafts/drive/route';

const U = 'UNNUMBERED-abcdefghij0123456789';
const A = 'MCI\u2013TRT-9999997\u2013E2E GATE2\u2013PLANT\u2013OMM\u2013REV0.1';
const BASE = 'TRT|9999997|OMM';

const post = (handler: (r: NextRequest) => Promise<Response>, url: string, body: unknown) =>
  handler(new Request('http://localhost' + url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }) as unknown as NextRequest);
const rename = (from: string, to: string, ctx?: Record<string, unknown>) => post(RENAME, '/api/drafts/rename', { from, to, ctx });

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
  drive.configured = false;
  drive.save.mockReset().mockResolvedValue({ fileId: 'f1', name: 'x', folderId: 'd' });
});

describe('Assign number and Correct number keep the book with its register row', () => {
  it('assigning a number not on the register moves the book and adds its Current row', async () => {
    seed(U);
    const res = await rename(U, A);
    expect(res.status).toBe(200);
    expect(db.rows.has(U)).toBe(false);
    expect(db.rows.has(A)).toBe(true);
    expect(reg.entries).toHaveLength(1);
    expect(reg.entries[0]).toMatchObject({ documentNumber: A, baseKey: BASE, revision: '0.1', status: 'Current', client: 'E2E GATE2', description: 'PLANT' });
  });

  it('a number already on the register: the book moves onto that row and no row is added', async () => {
    seed(U);
    reg.entries.push({ id: 'mine', documentNumber: A, baseKey: BASE, status: 'Current' });
    expect((await rename(U, A)).status).toBe(200);
    expect(db.rows.has(A)).toBe(true);
    expect(reg.entries.map((e) => e.id)).toEqual(['mine']);
  });

  it('a document with another Current number: 409, the book stays where it was, no row added', async () => {
    seed(U);
    const current = { id: 'cur', documentNumber: A.replace('REV0.1', 'REV0'), baseKey: BASE, status: 'Current' };
    reg.entries.push(current);
    const res = await rename(U, A);
    expect(res.status).toBe(409);
    expect((await res.json()).error).toMatch(/already Current in the register/);
    expect(db.rows.has(U)).toBe(true);
    expect(db.rows.has(A)).toBe(false);
    expect(reg.entries).toEqual([current]);
  });

  it('correcting a numbered draft to a new number adds that number Current; the old number is untouched', async () => {
    const OLD = A.replace('9999997', '9999996');
    seed(OLD);
    expect((await rename(OLD, A)).status).toBe(200);
    expect(db.rows.has(A)).toBe(true);
    expect(reg.entries.map((e) => [e.documentNumber, e.status])).toEqual([[A, 'Current']]);
  });

  it('the move fails (a book already on the number): the new row is taken back', async () => {
    seed(U);
    seed(A);
    const res = await rename(U, A);
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe('BOOK_EXISTS');
    expect(reg.entries).toEqual([]);
    expect(db.rows.has(U)).toBe(true);
  });

  it('the register cannot be read: 503 and nothing moves', async () => {
    seed(U);
    reg.down = true;
    const res = await rename(U, A);
    expect(res.status).toBe(503);
    expect(db.rows.has(U)).toBe(true);
    expect(db.rows.has(A)).toBe(false);
  });

  it('a PCN book moved to a new PCN number gets its PCN row; with no revision on the book it is refused', async () => {
    seed('PCN-12', { projectType: 'PS', docType: 'PCN', revision: 'A' });
    expect((await rename('PCN-12', 'PCN-77')).status).toBe(200);
    expect(reg.entries[0]).toMatchObject({ documentNumber: 'PCN-77', baseKey: 'PS|77|PCN', projectType: 'PS', docType: 'PCN', revision: 'A', category: 'eng', status: 'Current' });
    seed('PCN-13', { projectType: 'PS', docType: 'PCN' });
    const res = await rename('PCN-13', 'PCN-78');
    expect(res.status).toBe(409);
    expect(db.rows.has('PCN-13')).toBe(true);
    expect(db.rows.has('PCN-78')).toBe(false);
    expect(reg.entries).toHaveLength(1);
  });

  it('a same-number save and a move to an unnumbered key need no row', async () => {
    seed(U);
    expect((await rename(U, U, { client: 'C' })).status).toBe(200);
    expect(reg.entries).toEqual([]);
  });
});

describe('Save Draft does not store a new numbered book when the register cannot be read', () => {
  const save = (n: string) => post(SAVE, '/api/drafts', { documentNumber: n, ctx: { documentNumber: n, projectType: 'TRT' }, fields: { marker: 'new' } });

  it('a new numbered book: 503 and nothing stored', async () => {
    reg.down = true;
    const res = await save(A);
    expect(res.status).toBe(503);
    expect(db.rows.has(A)).toBe(false);
  });

  it('a book already stored keeps saving', async () => {
    seed(A);
    reg.down = true;
    expect((await save(A)).status).toBe(200);
    expect((db.rows.get(A)!.fields as { marker: string }).marker).toBe('new');
  });
});

describe('the Drive-only save follows Save Draft', () => {
  const driveSave = (n: string) => post(DRIVE_SAVE, '/api/drafts/drive', { documentNumber: n, fields: {} });

  it('a numbered book with no register row and no stored book is refused (409), Drive untouched', async () => {
    drive.configured = true;
    const res = await driveSave(A);
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe('NOT_REGISTERED');
    expect(drive.save).not.toHaveBeenCalled();
  });

  it('with its register row, or as an unnumbered manual, it saves', async () => {
    drive.configured = true;
    reg.entries.push({ id: 'mine', documentNumber: A, baseKey: BASE, status: 'Current' });
    expect((await driveSave(A)).status).toBe(200);
    expect((await driveSave(U)).status).toBe(200);
    expect(drive.save).toHaveBeenCalledTimes(2);
  });

  it('the register cannot be read: 503, Drive untouched', async () => {
    drive.configured = true;
    reg.down = true;
    expect((await driveSave(A)).status).toBe(503);
    expect(drive.save).not.toHaveBeenCalled();
  });
});
