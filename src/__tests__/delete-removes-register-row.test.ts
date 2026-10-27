// Deleting a book or a register entry removes it for good. The Drive copy goes first (if that fails
// nothing else is touched), then the book and every register row for its number, matched ignoring
// case and dash kind, in one transaction, so the number is free again. A revision the deleted
// number had superseded points at the deleted row's successor, else the document's Current row,
// else the highest such revision is made Current again (the others point at it). Trying again
// after a partial failure finishes the job. Two books matching only loosely are refused before
// Drive is touched. Deleting is the owner's: anyone else gets 403 before
// anything is written. Several entries are deleted one at a time through the same single delete.
// Copy/revise rollbacks keep their behaviour.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { NextRequest } from 'next/server';

type Book = { id: string; documentNumber: string; status: string; data: Record<string, unknown>; createdAt: Date; updatedAt: Date };
type Entry = Record<string, unknown> & { id: string; documentNumber: string; baseKey: string; status: 'Current' | 'Superseded'; supersededBy: string | null; updatedAt: Date };
type State = { books: Map<string, Book>; rows: Entry[] };

const db = vi.hoisted(() => ({
  state: { books: new Map(), rows: [] } as { books: Map<string, unknown>; rows: unknown[] },
  failRowDelete: false,
  txCalls: 0,
  events: [] as string[],
}));
const who = vi.hoisted(() => ({ email: 'writer@motorcontrols.com' as string | null }));
const drive = vi.hoisted(() => ({ configured: false, fail: false, files: new Set<string>(), calls: 0 }));

vi.mock('next-auth', () => ({ getServerSession: async () => (who.email ? { user: { email: who.email } } : null) }));
vi.mock('@/lib/auth', () => ({ authOptions: {} }));
vi.mock('@/lib/drive-drafts', () => {
  const k = (s: string) => s.replace(/[\u2010-\u2015\u2212]/g, '-').replace(/[^A-Za-z0-9]+/g, '').toUpperCase();
  return {
    driveDraftsConfigured: () => drive.configured,
    saveDraftToDrive: vi.fn(),
    deleteDraftFromDrive: vi.fn(async (n: string) => {
      drive.calls++;
      db.events.push('drive');
      if (drive.fail) throw new Error('Drive delete failed');
      const hit = [...drive.files].find((f) => k(f) === k(n));
      if (!hit) return false;
      drive.files.delete(hit);
      return true;
    }),
    findDraftFileId: vi.fn(),
    loadDraftFromDrive: vi.fn(),
    listDraftsFromDrive: async () => [],
  };
});
vi.mock('@/lib/prisma', () => {
  type S = { books: Map<string, Record<string, unknown>>; rows: Array<Record<string, unknown>> };
  const loose = (s: unknown) => String(s ?? '').trim().replace(/[\u2010-\u2015\u2212]/g, '-').toUpperCase();
  const clone = (s: S): S => ({ books: new Map([...s.books].map(([k, v]) => [k, { ...v }])), rows: s.rows.map((r) => ({ ...r })) });
  const byUpdated = (a: Record<string, unknown>, b: Record<string, unknown>) =>
    (b.updatedAt as Date).getTime() - (a.updatedAt as Date).getTime();
  const client = (get: () => S, inTx: boolean) => ({
    // Only the loose-match queries the code under test sends; the key is the last value.
    $queryRaw: async (strings: TemplateStringsArray, ...values: unknown[]) => {
      const sql = strings.join('?');
      const key = values[values.length - 1];
      if (sql.includes('"OmManualDraft"')) {
        return [...get().books.values()].filter((b) => loose(b.documentNumber) === key).map((b) => ({ id: b.id, documentNumber: b.documentNumber }));
      }
      if (sql.includes('translate("supersededBy"')) {
        return get().rows.filter((r) => r.status === 'Superseded' && r.supersededBy && loose(r.supersededBy) === key).sort(byUpdated);
      }
      return get()
        .rows.filter((r) => loose(r.documentNumber) === key)
        .sort((a, b) => Number(b.status === 'Current') - Number(a.status === 'Current') || byUpdated(a, b));
    },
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
      findUnique: async ({ where }: { where: { id: string } }) => get().rows.find((r) => r.id === where.id) ?? null,
      findMany: async ({ where }: { where: { id: { in: string[] } } }) => get().rows.filter((r) => where.id.in.includes(r.id as string)),
      findFirst: async ({ where }: { where: { baseKey: string; status: string } }) =>
        get()
          .rows.filter((r) => r.baseKey === where.baseKey && r.status === where.status)
          .sort(byUpdated)[0] ?? null,
      count: async ({ where }: { where: { baseKey: string; status: string } }) =>
        get().rows.filter((r) => r.baseKey === where.baseKey && r.status === where.status).length,
      update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const r = get().rows.find((x) => x.id === where.id)!;
        Object.assign(r, data, { updatedAt: new Date() });
        return r;
      },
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
      db.events.push('tx');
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
import * as registerRoute from '@/app/api/register/route';
import { deleteBook } from '@/lib/draft-cabinet';
import { OWNER_EMAIL } from '@/lib/owner';

const num = (rev: string, job = '9999997') => `MCI\u2013TRT-${job}\u2013E2E DELREG\u2013PLANT\u2013OMM\u2013REV${rev}`;
const R01 = num('0.1');
const RA = num('A');
const OTHER = num('0.1', '9999997-B');
const REG_ONLY = num('0.2', '9999997-C');
const BASE = 'TRT|9999997|OMM';
const WRITER = 'writer@motorcontrols.com';

const s = () => db.state as unknown as State;
const book = (documentNumber: string, id: string): Book => ({
  id, documentNumber, status: 'draft', data: { documentNumber }, createdAt: new Date(), updatedAt: new Date(),
});
let tick = 0;
const row = (documentNumber: string, id: string, baseKey: string, status: Entry['status'] = 'Current', supersededBy: string | null = null): Entry => ({
  id, documentNumber, baseKey, status, supersededBy, projectType: 'TRT', projectTypeName: 'Treatment', projectNumber: '9999997',
  client: 'E2E', description: 'DELREG', category: 'om', docType: 'OMM', docTypeName: 'O&M Manual', revision: '0.1',
  revisionType: 'IFC', revisionLabel: 'Rev 0.1', createdBy: null, createdAt: new Date(), updatedAt: new Date(Date.UTC(2026, 9, 1) + tick++ * 1000),
});
const hasBook = (n: string) => s().books.has(n);
const rowOf = (id: string) => s().rows.find((r) => r.id === id);

const delBook = (n: string) =>
  DELETE_BOOK(new Request('http://localhost/api/drafts/' + encodeURIComponent(n), { method: 'DELETE' }) as unknown as NextRequest, {
    params: Promise.resolve({ documentNumber: encodeURIComponent(n) }),
  });
const delRow = (id: string) =>
  DELETE_ROW(new Request('http://localhost/api/register/' + id, { method: 'DELETE' }) as unknown as NextRequest, {
    params: Promise.resolve({ id }),
  });

beforeEach(() => {
  // REV0.1 was issued as REVA: REV0.1's row is Superseded by REVA. Another book and a row without a book sit alongside.
  db.state = {
    books: new Map<string, Book>([
      [R01, book(R01, 'b01')],
      [RA, book(RA, 'bA')],
      [OTHER, book(OTHER, 'bO')],
    ]),
    rows: [row(R01, 'e01', BASE, 'Superseded', RA), row(RA, 'eA', BASE), row(OTHER, 'eO', 'TRT|9999997-B|OMM'), row(REG_ONLY, 'e02', 'TRT|9999997-C|OMM')],
  } as unknown as typeof db.state;
  db.failRowDelete = false;
  db.txCalls = 0;
  db.events = [];
  drive.configured = false;
  drive.fail = false;
  drive.calls = 0;
  drive.files.clear();
  who.email = OWNER_EMAIL;
  vi.spyOn(console, 'info').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe('owner deletes a book', () => {
  it('deletes the book and its register row in one transaction; the number is free again', async () => {
    const res = await delBook(OTHER);
    expect(res.status).toBe(200);
    expect(hasBook(OTHER)).toBe(false);
    expect(rowOf('eO')).toBeUndefined();
    expect(db.txCalls).toBe(1);
  });

  it('deleting the newest revision makes the earlier one Current again, in the same transaction', async () => {
    const res = await delBook(RA);
    expect(res.status).toBe(200);
    expect(hasBook(RA)).toBe(false);
    expect(rowOf('eA')).toBeUndefined();
    expect(hasBook(R01)).toBe(true);
    expect(rowOf('e01')).toMatchObject({ status: 'Current', supersededBy: null });
    expect(db.txCalls).toBe(1);
  });

  it('makes the earlier revision Current when its supersededBy is spelled with other dashes', async () => {
    rowOf('e01')!.supersededBy = RA.replace(/\u2013/g, '-').toLowerCase();
    await delBook(RA);
    expect(rowOf('e01')).toMatchObject({ status: 'Current', supersededBy: null });
  });

  it('leaves the earlier revision Superseded when its document already has another Current row', async () => {
    s().rows.push(row(num('B'), 'eB', BASE));
    await delBook(RA);
    // Still Superseded, but by a number that exists: the document's Current row.
    expect(rowOf('e01')).toMatchObject({ status: 'Superseded', supersededBy: num('B') });
    expect(rowOf('eB')).toMatchObject({ status: 'Current' });
  });

  it('deleting a middle revision (0.1 -> A -> B, delete A) re-points 0.1 at B in the same transaction', async () => {
    const RB = num('B');
    rowOf('eA')!.status = 'Superseded';
    rowOf('eA')!.supersededBy = RB;
    s().rows.push(row(RB, 'eB', BASE));
    s().books.set(RB, book(RB, 'bB'));
    const res = await delBook(RA);
    expect(res.status).toBe(200);
    expect(rowOf('eA')).toBeUndefined();
    expect(rowOf('e01')).toMatchObject({ status: 'Superseded', supersededBy: RB });
    expect(rowOf('eB')).toMatchObject({ status: 'Current', supersededBy: null });
    expect(db.txCalls).toBe(1);
  });

  it('a middle revision superseded by a number spelled with other dashes re-points at the stored spelling', async () => {
    const RB = num('B');
    rowOf('eA')!.status = 'Superseded';
    rowOf('eA')!.supersededBy = RB.replace(/\u2013/g, '-').toLowerCase();
    s().rows.push(row(RB, 'eB', BASE));
    await delBook(RA);
    expect(rowOf('e01')).toMatchObject({ status: 'Superseded', supersededBy: RB });
  });

  it("a middle revision with no supersededBy re-points its predecessors at the document's Current row", async () => {
    const RB = num('B');
    rowOf('eA')!.status = 'Superseded';
    s().rows.push(row(RB, 'eB', BASE));
    await delBook(RA);
    expect(rowOf('e01')).toMatchObject({ status: 'Superseded', supersededBy: RB });
  });

  it('a middle revision whose successor row is gone falls back to restoring the highest predecessor', async () => {
    rowOf('eA')!.status = 'Superseded';
    rowOf('eA')!.supersededBy = num('E');
    await delBook(RA);
    expect(rowOf('e01')).toMatchObject({ status: 'Current', supersededBy: null });
  });

  it('two Superseded rows point at the deleted number: the highest revision becomes Current, the other points at it', async () => {
    const R0 = num('0');
    // REV0's row was touched last, so newest-first would have picked it.
    const r0 = row(R0, 'e0', BASE, 'Superseded', RA);
    r0.revision = '0';
    r0.updatedAt = new Date(Date.UTC(2027, 0, 1));
    s().rows.push(r0);
    rowOf('e01')!.revision = '0.1';
    const res = await delBook(RA);
    expect(res.status).toBe(200);
    expect(rowOf('e01')).toMatchObject({ status: 'Current', supersededBy: null });
    expect(rowOf('e0')).toMatchObject({ status: 'Superseded', supersededBy: R01 });
    expect(s().rows.filter((r) => r.baseKey === BASE && r.status === 'Current')).toHaveLength(1);
  });

  it('deletes rows spelled with other dashes or case along with the book', async () => {
    const hyphen = OTHER.replace(/\u2013/g, '-');
    s().rows.push(row(hyphen.toLowerCase(), 'eO2', 'TRT|9999997-B|OMM', 'Superseded'));
    const res = await delBook(hyphen);
    expect(res.status).toBe(200);
    expect(hasBook(OTHER)).toBe(false);
    expect(rowOf('eO')).toBeUndefined();
    expect(rowOf('eO2')).toBeUndefined();
  });

  it("leaves every other book's row, and rows with no book, alone", async () => {
    await delBook(OTHER);
    expect(s().rows.map((r) => r.id).sort()).toEqual(['e01', 'e02', 'eA']);
    expect([...s().books.keys()].sort()).toEqual([R01, RA].sort());
  });

  it('deletes neither the book nor the row when the row delete fails (rollback)', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    db.failRowDelete = true;
    const res = await delBook(OTHER);
    expect(res.status).toBe(500);
    expect(hasBook(OTHER)).toBe(true);
    expect(rowOf('eO')).toBeDefined();
  });

  it('a book in Leviathan and Drive: Drive is deleted first; if Drive fails nothing else is touched', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    drive.configured = true;
    drive.files.add(OTHER);
    drive.fail = true;
    const res = await delBook(OTHER);
    expect(res.status).toBe(500);
    expect(drive.files.has(OTHER)).toBe(true);
    expect(hasBook(OTHER)).toBe(true);
    expect(rowOf('eO')).toBeDefined();
    expect(db.txCalls).toBe(0);

    drive.fail = false;
    db.events = [];
    expect((await delBook(OTHER)).status).toBe(200);
    expect(db.events).toEqual(['drive', 'tx']);
    expect(drive.files.has(OTHER)).toBe(false);
    expect(hasBook(OTHER)).toBe(false);
    expect(rowOf('eO')).toBeUndefined();
  });

  it('a book only in Drive: Drive delete works, the row transaction fails, and trying again finishes it', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    drive.configured = true;
    drive.files.add(REG_ONLY);
    db.failRowDelete = true;
    expect((await delBook(REG_ONLY)).status).toBe(500);
    expect(drive.files.has(REG_ONLY)).toBe(false);
    expect(rowOf('e02')).toBeDefined();

    db.failRowDelete = false;
    expect((await delBook(REG_ONLY)).status).toBe(200);
    expect(rowOf('e02')).toBeUndefined();
  });

  it('with the book already gone, deletes its leftover rows and returns 200', async () => {
    expect((await delBook(REG_ONLY)).status).toBe(200);
    expect(rowOf('e02')).toBeUndefined();
  });

  it('returns 404 when there is no book and no row', async () => {
    expect((await delBook(num('9.9', '9999997-Z'))).status).toBe(404);
    expect(s().rows).toHaveLength(4);
    expect(s().books.size).toBe(3);
  });

  it('refuses (409) and deletes nothing when two books match only loosely', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const a = num('0.1', '9999997-D');
    s().books.set(a, book(a, 'bD1'));
    s().books.set(a.toLowerCase(), book(a.toLowerCase(), 'bD2'));
    const res = await delBook(a.replace(/\u2013/g, '-'));
    expect(res.status).toBe(409);
    expect(s().books.size).toBe(5);
  });

  it('refuses two loose book matches before Drive is touched, so the 409 is true', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    drive.configured = true;
    const a = num('0.1', '9999997-D');
    s().books.set(a, book(a, 'bD1'));
    s().books.set(a.toLowerCase(), book(a.toLowerCase(), 'bD2'));
    drive.files.add(a);
    const res = await delBook(a.replace(/\u2013/g, '-'));
    expect(res.status).toBe(409);
    expect(String((await res.json()).error)).toMatch(/Nothing was deleted/);
    expect(drive.calls).toBe(0);
    expect(drive.files.has(a)).toBe(true);
    expect(db.txCalls).toBe(0);
    expect(s().books.size).toBe(5);
  });

  it('logs the delete', async () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => {});
    await delBook(RA);
    expect(info).toHaveBeenCalledWith(`book deleted: ${RA}; register rows removed: 1; revisions made current: 1`);
  });
});

describe('owner deletes a register entry', () => {
  it('deletes its saved book too (Drive first, then book and rows in one transaction) and restores the earlier revision', async () => {
    drive.configured = true;
    drive.files.add(RA);
    const res = await delRow('eA');
    expect(res.status).toBe(200);
    expect(db.events).toEqual(['drive', 'tx']);
    expect(drive.files.has(RA)).toBe(false);
    expect(hasBook(RA)).toBe(false);
    expect(rowOf('eA')).toBeUndefined();
    expect(rowOf('e01')).toMatchObject({ status: 'Current', supersededBy: null });
    expect(db.txCalls).toBe(1);
  });

  it('deletes the book when the row is spelled with other dashes', async () => {
    rowOf('eO')!.documentNumber = OTHER.replace(/\u2013/g, '-');
    expect((await delRow('eO')).status).toBe(200);
    expect(hasBook(OTHER)).toBe(false);
    expect(rowOf('eO')).toBeUndefined();
  });

  it('deletes just the row when it has no book', async () => {
    expect((await delRow('e02')).status).toBe(200);
    expect(rowOf('e02')).toBeUndefined();
    expect(s().books.size).toBe(3);
    expect(s().rows).toHaveLength(3);
  });

  it('returns 404 for an id that is not in the register', async () => {
    expect((await delRow('nope')).status).toBe(404);
    expect(s().rows).toHaveLength(4);
  });

  it('rejects a missing id', async () => {
    expect((await delRow('')).status).toBe(400);
    expect(s().rows).toHaveLength(4);
  });
});

describe('Delete selected (one delete per selected entry)', () => {
  it('deletes only the selected entries and their books; the rest stay', async () => {
    for (const id of ['eA', 'e02']) expect((await delRow(id)).status).toBe(200);
    expect(rowOf('eA')).toBeUndefined();
    expect(rowOf('e02')).toBeUndefined();
    expect(hasBook(RA)).toBe(false);
    expect(hasBook(OTHER)).toBe(true);
    expect(rowOf('eO')).toBeDefined();
    expect(hasBook(R01)).toBe(true);
    expect(rowOf('e01')).toMatchObject({ status: 'Current' });
  });

  it('one failing entry does not stop the others', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    drive.configured = true;
    drive.files.add(OTHER);
    const results: number[] = [];
    for (const id of ['eO', 'e02']) {
      drive.fail = id === 'eO';
      results.push((await delRow(id)).status);
    }
    expect(results).toEqual([500, 200]);
    expect(rowOf('eO')).toBeDefined();
    expect(hasBook(OTHER)).toBe(true);
    expect(rowOf('e02')).toBeUndefined();
  });
});

describe('no route deletes every register row', () => {
  it('the register route has no DELETE handler', () => {
    expect('DELETE' in registerRoute).toBe(false);
  });

  it('every register-row deleteMany in src names the rows it deletes', () => {
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const f of readdirSync(dir)) {
        const p = join(dir, f);
        if (statSync(p).isDirectory()) {
          if (f !== '__tests__') walk(p);
        } else if (/\.tsx?$/.test(f)) files.push(p);
      }
    };
    walk(join(process.cwd(), 'src'));
    const calls = files.flatMap((f) =>
      [...readFileSync(f, 'utf8').matchAll(/documentRegisterEntry\.deleteMany\(([^)]*)\)/g)].map((m) => ({ f, arg: m[1] }))
    );
    expect(calls.length).toBeGreaterThan(0);
    for (const c of calls) expect(c.arg, c.f).toMatch(/where:\s*\{\s*id:\s*\{\s*in:/);
    for (const f of files) expect(readFileSync(f, 'utf8'), f).not.toMatch(/\bclearAll\b/);
  });
});

describe('anyone else', () => {
  it('gets 403 deleting a book before anything is written', async () => {
    who.email = WRITER;
    drive.configured = true;
    drive.files.add(OTHER);
    const res = await delBook(OTHER);
    expect(res.status).toBe(403);
    expect(hasBook(OTHER)).toBe(true);
    expect(rowOf('eO')).toBeDefined();
    expect(drive.calls).toBe(0);
    expect(db.txCalls).toBe(0);
  });

  it('gets 403 deleting a register entry before anything is written', async () => {
    who.email = WRITER;
    drive.configured = true;
    drive.files.add(RA);
    const res = await delRow('eA');
    expect(res.status).toBe(403);
    expect(rowOf('eA')).toBeDefined();
    expect(hasBook(RA)).toBe(true);
    expect(drive.calls).toBe(0);
    expect(db.txCalls).toBe(0);
  });

  it('gets 401 signed out', async () => {
    who.email = null;
    expect((await delBook(OTHER)).status).toBe(401);
    expect((await delRow('eO')).status).toBe(401);
    expect(hasBook(OTHER)).toBe(true);
    expect(rowOf('eO')).toBeDefined();
  });
});

describe('copy/revise rollback', () => {
  it('deletes only the book it wrote and leaves the register row to the caller', async () => {
    expect(await deleteBook(RA, { keepRegisterRow: true })).toBe(true);
    expect(hasBook(RA)).toBe(false);
    expect(rowOf('eA')).toBeDefined();
    expect(rowOf('e01')).toMatchObject({ status: 'Superseded', supersededBy: RA });
    expect(db.txCalls).toBe(0);
  });
});
