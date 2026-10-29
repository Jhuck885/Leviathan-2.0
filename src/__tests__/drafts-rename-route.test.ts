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
  // Renumbering in place (moveFull): the row keeps its id and createdAt.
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
    const had = db.rows.delete(where.documentNumber);
    return { count: had ? 1 : 0 };
  },
};
  return { omManualDraft };
});

vi.mock('next-auth', () => ({ getServerSession: async () => ({ user: { email: 'writer@motorcontrols.com' } }) }));
vi.mock('@/lib/auth', () => ({ authOptions: {} }));
vi.mock('@/lib/prisma', () => ({
  isDatabaseConfigured: () => true,
  prisma: {
    omManualDraft,
    // Interactive transaction with rollback: restore the snapshot if the callback throws.
    $transaction: async (fn: (tx: { omManualDraft: typeof omManualDraft }) => Promise<unknown>) => {
      const snapshot = new Map(db.rows);
      try {
        return await fn({ omManualDraft });
      } catch (err) {
        db.rows = snapshot;
        throw err;
      }
    },
    // findStoredNumber / assertSingleLooseBook: loose key is the last bound string.
    $queryRaw: async (strings: TemplateStringsArray, ...values: unknown[]) => {
      const key = String(values[values.length - 1] || '');
      const norm = (s: string) => s.replace(/[\u2010-\u2015\u2212-]/g, '-').toUpperCase();
      const hits = [...db.rows.values()]
        .filter((r) => norm(String(r.documentNumber)) === key)
        .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
      return hits.map((r) => ({ documentNumber: r.documentNumber, id: r.id }));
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
vi.mock('@/repositories/implementations/prisma-document-register-repository', () => ({
  // An empty register: a move to a new number adds its Current row.
  getPrismaDocumentRegisterRepository: () => ({
    getByDocumentNumber: async () => null,
    getCurrentByBaseKey: async () => null,
    add: async (e: Record<string, unknown>) => ({ id: 'reg-' + String(e.documentNumber), ...e }),
    remove: async () => {},
  }),
}));

import { POST } from '@/app/api/drafts/rename/route';

const A = 'MCI-PS-9999997-E2E-OMM-REV0';
const B = 'MCI-PS-9999996-E2E-OMM-REV0';

function seed(n: string, marker: string) {
  const now = new Date('2026-01-01T00:00:00Z');
  db.rows.set(n, {
    id: 'seed-' + n,
    documentNumber: n,
    templateId: 'ps-go-by',
    ctx: { documentNumber: n, projectType: 'PS' },
    fields: { marker },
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

const rename = (from: string, to: string, ctx?: Record<string, unknown>) =>
  POST(
    new Request('http://localhost/api/drafts/rename', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, to, ctx }),
    }) as unknown as NextRequest
  );

const snap = (n: string) => JSON.stringify(db.rows.get(n) ?? null);

beforeEach(() => {
  db.rows = new Map();
  db.seq = 0;
  db.blindFind = '';
  files.list = [];
  files.seq = 0;
  files.configured = true;
  drive.findId.mockReset().mockImplementation(async (n: string) => fakeFind(n));
  drive.save.mockReset().mockImplementation(async ({ documentNumber }: { documentNumber: string }) => {
    let id = fakeFind(documentNumber);
    if (id) files.list = files.list.map((f) => (f.id === id ? { id: f.id, name: documentNumber } : f));
    else files.list.push({ id: (id = 'file' + ++files.seq), name: documentNumber });
    return { fileId: id, name: documentNumber, folderId: 'd' };
  });
  drive.del.mockReset().mockImplementation(async (n: string, opts: { keepFileId?: string } = {}) => {
    const id = fakeFind(n);
    if (!id || id === opts.keepFileId) return false;
    files.list = files.list.filter((f) => f.id !== id);
    return true;
  });
  drive.load.mockReset().mockResolvedValue(null);
});

describe('POST /api/drafts/rename', () => {
  it('moves a book to a free number', async () => {
    seed(A, 'a');
    const res = await rename(A, B);
    expect(res.status).toBe(200);
    expect(db.rows.has(A)).toBe(false);
    expect((db.rows.get(B)?.fields as Record<string, string>).marker).toBe('a');
    expect(drive.save).toHaveBeenCalledWith(expect.objectContaining({ documentNumber: B }));
    expect(drive.del).toHaveBeenCalledWith(A, { keepFileId: 'file1' });
    expect(files.list.map((f) => f.name)).toEqual([B]);
  });

  it('refuses a number that already has a saved book: 409, both rows unchanged, Drive untouched', async () => {
    seed(A, 'a');
    seed(B, 'b');
    const before = [snap(A), snap(B)];
    const res = await rename(A, B);
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: 'A book with that number already exists.', code: 'BOOK_EXISTS' });
    expect([snap(A), snap(B)]).toEqual(before);
    expect(drive.save).not.toHaveBeenCalled();
    expect(drive.del).not.toHaveBeenCalled();
  });

  it('maps a unique-key violation (P2002) inside the transaction to 409 and rolls back', async () => {
    seed(A, 'a');
    seed(B, 'b');
    db.blindFind = B; // the exists check misses it, as in a race; the insert then hits the unique key
    const before = [snap(A), snap(B)];
    const res = await rename(A, B);
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe('BOOK_EXISTS');
    expect([snap(A), snap(B)]).toEqual(before);
    expect(drive.save).not.toHaveBeenCalled();
    expect(drive.del).not.toHaveBeenCalled();
  });

  it('refuses when only the Drive mirror has a book at the target, before any write', async () => {
    seed(A, 'a');
    files.list = [{ id: 'fB', name: B }];
    const before = snap(A);
    const res = await rename(A, B);
    expect(res.status).toBe(409);
    expect(snap(A)).toBe(before);
    expect(db.rows.has(B)).toBe(false);
    expect(drive.save).not.toHaveBeenCalled();
    expect(files.list).toEqual([{ id: 'fB', name: B }]);
  });

  it('a case/dash-only rename keeps the Drive file (saved over, not trashed)', async () => {
    const from = 'MCI\u2013PS-9999997\u2013E2E\u2013OMM\u2013REV0';
    seed(from, 'a');
    files.list = [{ id: 'fA', name: from }];
    const res = await rename(from, A);
    expect(res.status).toBe(200);
    expect(db.rows.has(from)).toBe(false);
    expect((db.rows.get(A)?.fields as Record<string, string>).marker).toBe('a');
    expect(files.list).toEqual([{ id: 'fA', name: A }]);
    expect(drive.del).toHaveBeenCalledWith(from, { keepFileId: 'fA' });
  });

  it('fails closed with 503 when the Drive mirror cannot be read; nothing is written', async () => {
    seed(A, 'a');
    files.list = [{ id: 'fA', name: A }];
    drive.findId.mockRejectedValue(new Error('Drive list failed'));
    const before = snap(A);
    const res = await rename(A, B);
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: 'Could not check for an existing book; try again' });
    expect(snap(A)).toBe(before);
    expect(db.rows.has(B)).toBe(false);
    expect(drive.save).not.toHaveBeenCalled();
    expect(drive.del).not.toHaveBeenCalled();
    expect(files.list).toEqual([{ id: 'fA', name: A }]);
  });

  it('without a Drive mirror configured, renames normally (no Drive check, no 503)', async () => {
    files.configured = false;
    drive.findId.mockRejectedValue(new Error('must not be called'));
    seed(A, 'a');
    const res = await rename(A, B);
    expect(res.status).toBe(200);
    expect(db.rows.has(A)).toBe(false);
    expect(db.rows.has(B)).toBe(true);
    expect(drive.findId).not.toHaveBeenCalled();
    expect(drive.save).not.toHaveBeenCalled();
  });

  it('still allows a same-number rename (field correction)', async () => {
    seed(A, 'a');
    const res = await rename(A, A, { client: 'New client' });
    expect(res.status).toBe(200);
    const row = db.rows.get(A);
    expect(row).toBeTruthy();
    expect((row?.ctx as Record<string, unknown>).client).toBe('New client');
    expect(drive.del).not.toHaveBeenCalled();
  });

  it('twin case-only rows: rename returns 409, not 500; nothing written', async () => {
    const STORED = 'FloBoy-Cortex-OMM-REV0.1';
    const TWIN = 'FloBoy-CORTEX-OMM-REV0.1';
    const ASKED = 'FLOBOY-CORTEX-OMM-REV0.1';
    const DEST = 'MCI-PS-9999995-E2E-OMM-REV0';
    seed(STORED, 'a');
    seed(TWIN, 'b');
    // Bump twin updatedAt so both exist as distinct loose hits
    const twin = db.rows.get(TWIN)!;
    twin.updatedAt = new Date('2026-01-02T00:00:00Z');
    const before = [snap(STORED), snap(TWIN)];
    const res = await rename(ASKED, DEST);
    expect(res.status).toBe(409);
    expect(res.status).not.toBe(500);
    const body = await res.json();
    expect(body.error).toMatch(/more than one saved book matches/i);
    expect([snap(STORED), snap(TWIN)]).toEqual(before);
    expect(db.rows.has(DEST)).toBe(false);
    expect(drive.save).not.toHaveBeenCalled();
    expect(drive.del).not.toHaveBeenCalled();
  });

});
