import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NextRequest } from 'next/server';

type Row = Record<string, unknown> & { id: string; documentNumber: string };

const db = vi.hoisted(() => ({
  rows: new Map<string, Row>(),
  seq: 0,
  blindFind: '',
}));
const drive = vi.hoisted(() => ({ save: vi.fn(), del: vi.fn(), load: vi.fn() }));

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
  },
}));
vi.mock('@/lib/drive-drafts', () => ({
  driveDraftsConfigured: () => true,
  saveDraftToDrive: (...a: unknown[]) => drive.save(...a),
  deleteDraftFromDrive: (...a: unknown[]) => drive.del(...a),
  loadDraftFromDrive: (...a: unknown[]) => drive.load(...a),
  listDraftsFromDrive: async () => [],
}));
vi.mock('@/repositories/implementations/prisma-document-register-repository', () => ({
  getPrismaDocumentRegisterRepository: () => ({ getByDocumentNumber: async () => null }),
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
  drive.save.mockReset().mockResolvedValue({ fileId: 'f', name: 'n', folderId: 'd' });
  drive.del.mockReset().mockResolvedValue(true);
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
    expect(drive.del).toHaveBeenCalledWith(A);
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
    drive.load.mockImplementation(async (n: string) => (n === B ? { documentNumber: B } : null));
    const before = snap(A);
    const res = await rename(A, B);
    expect(res.status).toBe(409);
    expect(snap(A)).toBe(before);
    expect(db.rows.has(B)).toBe(false);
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
});
