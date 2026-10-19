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
  findMany: async () => [...db.rows.values()],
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
  driveDraftsConfigured: () => files.configured,
  saveDraftToDrive: (...a: unknown[]) => drive.save(...a),
  deleteDraftFromDrive: (...a: unknown[]) => drive.del(...a),
  findDraftFileId: (...a: unknown[]) => drive.findId(...a),
  loadDraftFromDrive: (...a: unknown[]) => drive.load(...a),
  listDraftsFromDrive: async () => [],
}));
const register = vi.hoisted(() => ({ calls: [] as string[] }));
vi.mock('@/repositories/implementations/prisma-document-register-repository', () => ({
  // Records every register call; only the read used by the Current check is expected.
  getPrismaDocumentRegisterRepository: () =>
    new Proxy({}, {
      get: (_t, name) => async () => {
        register.calls.push(String(name));
        return null;
      },
    }),
}));

import { POST } from '@/app/api/drafts/rename/route';
import { POST as COPY } from '@/app/api/drafts/copy/route';
import { GET as LIST } from '@/app/api/drafts/route';
import { collectReferencedPathnames } from '@/lib/pdf-blob-sweep';

const A = 'MCI-PS-9999997-E2E-OMM-REV0';
const U = 'UNNUMBERED-abcdefghij0123456789';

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
  register.calls = [];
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


function seedUnnumbered(marker: string) {
  seed(U, marker);
  const row = db.rows.get(U)!;
  row.ctx = { documentNumber: U, projectType: 'PS', docType: 'OMM', manualStatus: 'Master' };
  row.mediaMap = { s4: { pdfs: [{ blob: { pathname: 'om-pdfs/u1.pdf' } }] } };
}

const copy = (from: string, to: string) =>
  COPY(
    new Request('http://localhost/api/drafts/copy', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, to }),
    }) as unknown as NextRequest
  );

describe('unnumbered manual (placeholder key)', () => {
  it('assigning a free MCI number moves the book, drops the label, and writes nothing to the register', async () => {
    seedUnnumbered('u');
    const res = await rename(U, A, { client: 'C' });
    expect(res.status).toBe(200);
    expect(db.rows.has(U)).toBe(false);
    const row = db.rows.get(A)!;
    expect((row.fields as Record<string, string>).marker).toBe('u');
    expect((row.ctx as Record<string, unknown>).manualStatus).toBeUndefined();
    expect((row.ctx as Record<string, unknown>).documentNumber).toBe(A);
    expect(row.mediaMap).toEqual({ s4: { pdfs: [{ blob: { pathname: 'om-pdfs/u1.pdf' } }] } });
    expect(register.calls.every((c) => c === 'getByDocumentNumber')).toBe(true);
  });

  it('assigning a number that already has a saved book: 409 BOOK_EXISTS, both rows unchanged', async () => {
    seedUnnumbered('u');
    seed(A, 'a');
    const before = [snap(U), snap(A)];
    const res = await rename(U, A);
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe('BOOK_EXISTS');
    expect([snap(U), snap(A)]).toEqual(before);
    expect(drive.save).not.toHaveBeenCalled();
  });

  it('P2002 while assigning maps to 409 and rolls back', async () => {
    seedUnnumbered('u');
    seed(A, 'a');
    db.blindFind = A;
    const before = [snap(U), snap(A)];
    const res = await rename(U, A);
    expect(res.status).toBe(409);
    expect([snap(U), snap(A)]).toEqual(before);
  });

  it('an invalid MCI number gives 400 and writes nothing', async () => {
    seedUnnumbered('u');
    const before = snap(U);
    for (const to of ['not a number', 'MCI-PS-9999997', 'UNNUMBERED-zzzzzzzzzzzzzzzzzzzz']) {
      const res = await rename(U, to);
      expect(res.status).toBe(400);
    }
    expect(snap(U)).toBe(before);
    expect(db.rows.size).toBe(1);
    expect(drive.save).not.toHaveBeenCalled();
  });

  it('assigning the short form MCI-PS-9999997-OMM-REV0 is accepted (200) and keeps content', async () => {
    seedUnnumbered('u');
    const res = await rename(U, 'MCI-PS-9999997-OMM-REV0');
    expect(res.status).toBe(200);
    expect(db.rows.has(U)).toBe(false);
    const row = db.rows.get('MCI-PS-9999997-OMM-REV0')!;
    expect(row.fields).toEqual({ marker: 'u' });
    expect((row.ctx as Record<string, unknown>).manualStatus).toBeUndefined();
    expect(register.calls.every((c) => c === 'getByDocumentNumber')).toBe(true);
  });

  it('assigning the short form onto a taken number still gives 409', async () => {
    seedUnnumbered('u');
    seed('MCI-PS-9999997-OMM-REV0', 'a');
    const before = [snap(U), snap('MCI-PS-9999997-OMM-REV0')];
    const res = await rename(U, 'MCI-PS-9999997-OMM-REV0');
    expect(res.status).toBe(409);
    expect([snap(U), snap('MCI-PS-9999997-OMM-REV0')]).toEqual(before);
  });

  it('a numbered book cannot be moved onto a placeholder key (400)', async () => {
    seed(A, 'a');
    const before = snap(A);
    const res = await rename(A, U);
    expect(res.status).toBe(400);
    expect(snap(A)).toBe(before);
    expect(db.rows.has(U)).toBe(false);
  });

  it('same-key save of fields on an unnumbered manual still works and keeps the label', async () => {
    seedUnnumbered('u');
    const res = await rename(U, U, { client: 'New client' });
    expect(res.status).toBe(200);
    const ctx = db.rows.get(U)!.ctx as Record<string, unknown>;
    expect(ctx.client).toBe('New client');
    expect(ctx.manualStatus).toBe('Master');
  });

  it('Copy from an unnumbered manual to a free number works; the source stays', async () => {
    seedUnnumbered('u');
    const res = await copy(U, A);
    expect(res.status).toBe(200);
    expect(db.rows.has(U)).toBe(true);
    expect((db.rows.get(A)!.fields as Record<string, string>).marker).toBe('u');
    expect((db.rows.get(A)!.ctx as Record<string, unknown>).manualStatus).toBeUndefined();
  });

  it('the Drafts list returns the placeholder row with its label', async () => {
    seedUnnumbered('u');
    seed(A, 'a');
    const res = await LIST();
    const data = await res.json();
    const u = data.drafts.find((d: { documentNumber: string }) => d.documentNumber === U);
    expect(u.manualStatus).toBe('Master');
    const a = data.drafts.find((d: { documentNumber: string }) => d.documentNumber === A);
    expect(a.manualStatus).toBeUndefined();
  });

  it('the sweep reference scan still sees blobs in an unnumbered row', () => {
    seedUnnumbered('u');
    expect([...collectReferencedPathnames([db.rows.get(U)])]).toContain('om-pdfs/u1.pdf');
  });
});
