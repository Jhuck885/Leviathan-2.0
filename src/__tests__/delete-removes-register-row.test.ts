// Deleting a book removes it from the register too: the book and the register row with exactly its
// number go in one transaction (both or neither), so the number is free again. Deleting is the
// owner's: anyone else gets 403 and nothing is removed. Copy/revise rollbacks keep their behaviour.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { NextRequest } from 'next/server';

type Book = { id: string; documentNumber: string; status: string; data: Record<string, unknown>; createdAt: Date; updatedAt: Date };
type Entry = { id: string; documentNumber: string; status: 'Current' | 'Superseded'; supersededBy: string | null };
type State = { books: Map<string, Book>; rows: Entry[] };

const db = vi.hoisted(() => ({
  state: { books: new Map(), rows: [] } as { books: Map<string, unknown>; rows: unknown[] },
  failRowDelete: false,
  txCalls: 0,
}));
const who = vi.hoisted(() => ({ email: 'writer@motorcontrols.com' as string | null }));
const drive = vi.hoisted(() => ({ configured: false, files: new Set<string>() }));
const regRemove = vi.hoisted(() => vi.fn());

vi.mock('next-auth', () => ({ getServerSession: async () => (who.email ? { user: { email: who.email } } : null) }));
vi.mock('@/lib/auth', () => ({ authOptions: {} }));
vi.mock('@/lib/drive-drafts', () => ({
  driveDraftsConfigured: () => drive.configured,
  saveDraftToDrive: vi.fn(),
  deleteDraftFromDrive: vi.fn(async (n: string) => drive.files.delete(n)),
  findDraftFileId: vi.fn(),
  loadDraftFromDrive: vi.fn(),
  listDraftsFromDrive: async () => [],
}));
vi.mock('@/repositories/implementations/prisma-document-register-repository', () => ({
  getPrismaDocumentRegisterRepository: () => ({ remove: regRemove }),
}));
vi.mock('@/lib/prisma', () => {
  type S = { books: Map<string, Record<string, unknown>>; rows: Array<Record<string, unknown>> };
  const clone = (s: S): S => ({ books: new Map([...s.books].map(([k, v]) => [k, { ...v }])), rows: s.rows.map((r) => ({ ...r })) });
  const client = (get: () => S, inTx: boolean) => ({
    omManualDraft: {
      findUnique: async ({ where }: { where: { documentNumber: string } }) => get().books.get(where.documentNumber) ?? null,
      deleteMany: async ({ where }: { where: { documentNumber?: string; id?: string } }) => {
        const s = get();
        let count = 0;
        for (const [k, b] of [...s.books]) {
          if ((where.documentNumber !== undefined && k === where.documentNumber) || (where.id !== undefined && b.id === where.id)) {
            s.books.delete(k);
            count++;
          }
        }
        return { count };
      },
    },
    documentRegisterEntry: {
      findMany: async ({ where }: { where: { documentNumber: string } }) =>
        get().rows.filter((r) => r.documentNumber === where.documentNumber),
      deleteMany: async ({ where }: { where: { id: { in: string[] } } }) => {
        if (inTx && db.failRowDelete) throw new Error('row delete failed');
        const s = get();
        const before = s.rows.length;
        s.rows = s.rows.filter((r) => !where.id.in.includes(r.id as string));
        return { count: before - s.rows.length };
      },
    },
  });
  const prisma = {
    ...client(() => db.state as S, false),
    // Like Postgres: the work is staged and only lands when the callback finishes without throwing.
    $transaction: async <T>(fn: (tx: unknown) => Promise<T>): Promise<T> => {
      db.txCalls++;
      const staged = clone(db.state as S);
      const out = await fn(client(() => staged, true));
      db.state = staged;
      return out;
    },
  };
  return { isDatabaseConfigured: () => true, prisma };
});

import { DELETE as DELETE_BOOK } from '@/app/api/drafts/[documentNumber]/route';
import { DELETE as DELETE_ROW } from '@/app/api/register/[id]/route';
import { deleteBook } from '@/lib/draft-cabinet';
import { OWNER_EMAIL } from '@/lib/owner';

const num = (rev: string, job = '9999997') => `MCI\u2013TRT-${job}\u2013E2E DELREG\u2013PLANT\u2013OMM\u2013REV${rev}`;
const R01 = num('0.1');
const RA = num('A');
const OTHER = num('0.1', '9999997-B');
const REG_ONLY = num('0.2');
const WRITER = 'writer@motorcontrols.com';

const s = () => db.state as unknown as State;
const book = (documentNumber: string, id: string): Book => ({
  id, documentNumber, status: 'draft', data: { documentNumber }, createdAt: new Date(), updatedAt: new Date(),
});
const row = (documentNumber: string, id: string, status: Entry['status'] = 'Current', supersededBy: string | null = null): Entry => ({
  id, documentNumber, status, supersededBy,
});
const hasBook = (n: string) => s().books.has(n);
const hasRow = (n: string) => s().rows.some((r) => r.documentNumber === n);

const delBook = (n: string) =>
  DELETE_BOOK(new Request('http://localhost/api/drafts/' + encodeURIComponent(n), { method: 'DELETE' }) as unknown as NextRequest, {
    params: Promise.resolve({ documentNumber: encodeURIComponent(n) }),
  });

beforeEach(() => {
  // REV0.1 was issued as REVA: REV0.1's row is Superseded by REVA. Another book and a row without a book sit alongside.
  db.state = {
    books: new Map<string, Book>([
      [R01, book(R01, 'b01')],
      [RA, book(RA, 'bA')],
      [OTHER, book(OTHER, 'bO')],
    ]),
    rows: [row(R01, 'e01', 'Superseded', RA), row(RA, 'eA'), row(OTHER, 'eO'), row(REG_ONLY, 'e02')],
  } as unknown as typeof db.state;
  db.failRowDelete = false;
  db.txCalls = 0;
  drive.configured = false;
  drive.files.clear();
  who.email = OWNER_EMAIL;
  regRemove.mockReset();
});
afterEach(() => vi.restoreAllMocks());

describe('owner deletes a book', () => {
  it('removes the book and its register row in one transaction; the number is free again', async () => {
    const res = await delBook(R01);
    expect(res.status).toBe(200);
    expect(hasBook(R01)).toBe(false);
    expect(hasRow(R01)).toBe(false);
    expect(db.txCalls).toBe(1);
  });

  it('removes an issued revision (REVA) and its row; the earlier revision and its row stay', async () => {
    const res = await delBook(RA);
    expect(res.status).toBe(200);
    expect(hasBook(RA)).toBe(false);
    expect(hasRow(RA)).toBe(false);
    expect(hasBook(R01)).toBe(true);
    expect(hasRow(R01)).toBe(true);
  });

  it("leaves every other book's row, and rows with no book, alone", async () => {
    await delBook(R01);
    expect(s().rows.map((r) => r.id).sort()).toEqual(['e02', 'eA', 'eO']);
    expect([...s().books.keys()].sort()).toEqual([OTHER, RA].sort());
  });

  it('removes neither the book nor the row when the row delete fails (rollback)', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    db.failRowDelete = true;
    const res = await delBook(R01);
    expect(res.status).toBe(500);
    expect(hasBook(R01)).toBe(true);
    expect(hasRow(R01)).toBe(true);
  });

  it('removes the row of a book kept only in Drive once its Drive copy is gone', async () => {
    drive.configured = true;
    drive.files.add(REG_ONLY);
    const res = await delBook(REG_ONLY);
    expect(res.status).toBe(200);
    expect(drive.files.has(REG_ONLY)).toBe(false);
    expect(hasRow(REG_ONLY)).toBe(false);
    expect(hasRow(R01)).toBe(true);
  });

  it('removes a book that has no register row as before', async () => {
    s().rows = s().rows.filter((r) => r.documentNumber !== OTHER);
    const res = await delBook(OTHER);
    expect(res.status).toBe(200);
    expect(hasBook(OTHER)).toBe(false);
    expect(s().rows).toHaveLength(3);
  });

  it('does not touch the register when the book does not exist', async () => {
    const res = await delBook(REG_ONLY);
    expect(res.status).toBe(404);
    expect(hasRow(REG_ONLY)).toBe(true);
  });

  it('logs the delete and how many register rows went', async () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => {});
    await delBook(R01);
    expect(info).toHaveBeenCalledWith(`book deleted: ${R01}; register rows removed: 1`);
  });
});

describe('anyone else', () => {
  it('gets 403 deleting a book; the book and its row stay', async () => {
    who.email = WRITER;
    const res = await delBook(R01);
    expect(res.status).toBe(403);
    expect(hasBook(R01)).toBe(true);
    expect(hasRow(R01)).toBe(true);
    expect(db.txCalls).toBe(0);
  });

  it('gets 403 removing a register row; nothing is removed', async () => {
    who.email = WRITER;
    const res = await DELETE_ROW(new Request('http://localhost/api/register/eA', { method: 'DELETE' }) as unknown as NextRequest, {
      params: Promise.resolve({ id: 'eA' }),
    });
    expect(res.status).toBe(403);
    expect(regRemove).not.toHaveBeenCalled();
  });

  it('gets 401 signed out', async () => {
    who.email = null;
    expect((await delBook(R01)).status).toBe(401);
    expect(hasBook(R01)).toBe(true);
  });
});

describe('copy/revise rollback', () => {
  it('removes only the book it wrote and leaves the register row to the caller', async () => {
    expect(await deleteBook(RA, { keepRegisterRow: true })).toBe(true);
    expect(hasBook(RA)).toBe(false);
    expect(hasRow(RA)).toBe(true);
    expect(db.txCalls).toBe(0);
  });
});
