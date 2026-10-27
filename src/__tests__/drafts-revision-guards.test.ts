// Revise and Save against the register: no revising backwards, none from a Superseded revision,
// and no saves into a Superseded revision (flow audit F6, F7, F8; prod repro sequence).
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
    deleteMany: async ({ where }: { where: { documentNumber: string } }) => ({ count: db.rows.delete(where.documentNumber) ? 1 : 0 }),
  };
  return {
    isDatabaseConfigured: () => true,
    prisma: { omManualDraft, $queryRaw: async () => [] },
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
import { isLaterRevision, revisionRank } from '@/lib/revision-order';

const num = (rev: string) => `MCI\u2013TRT-9999997\u2013E2E REVGUARD\u2013PLANT\u2013OMM\u2013REV${rev}`;
const BASE = 'TRT|9999997|OMM';
const U = 'UNNUMBERED-abcdefghij0123456789';

const post = (handler: (r: NextRequest) => Promise<Response>, url: string, body: unknown) =>
  handler(new Request('http://localhost' + url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }) as unknown as NextRequest);
const revise = (from: string, revision: string) => post(REVISE, '/api/drafts/revise', { from, revision, ctx: {} });
const save = (documentNumber: string, marker: string) =>
  post(SAVE, '/api/drafts', { documentNumber, ctx: { documentNumber, projectType: 'TRT' }, fields: { marker } });
const marker = (n: string) => (db.rows.get(n)?.fields as { marker?: string } | undefined)?.marker;
const statusOf = (n: string) => reg.entries.find((e) => e.documentNumber === n)?.status;

beforeEach(() => {
  db.rows = new Map();
  db.seq = 0;
  reg.entries = [];
  reg.seq = 0;
  reg.down = false;
});

/** 0.1 saved and registered, then revised to A and to B, as in the prod repro. */
async function issueToB() {
  // Register & Open order: the row first, then the book.
  reg.entries.push({ id: 'e0', documentNumber: num('0.1'), baseKey: BASE, revision: '0.1', status: 'Current', supersededBy: null });
  expect((await save(num('0.1'), 'v01')).status).toBe(200);
  expect((await revise(num('0.1'), 'A')).status).toBe(200);
  expect((await revise(num('A'), 'B')).status).toBe(200);
  expect(statusOf(num('B'))).toBe('Current');
}

describe('revision order', () => {
  it('0, then 0.1 to 0.5, then A to E', () => {
    expect(['0', '0.1', '0.5', 'A', 'E'].map(revisionRank)).toEqual([0, 1, 5, 6, 10]);
    expect(isLaterRevision('A', '0.5')).toBe(true);
    expect(isLaterRevision('0.2', 'B')).toBe(false);
    expect(isLaterRevision('B', 'B')).toBe(false);
    expect(isLaterRevision('REV0.3', 'REV0.2')).toBe(true);
    // Outside the scheme: not judged here.
    expect(isLaterRevision('F', 'B')).toBe(true);
  });
});

describe('prod repro: revise backwards, revise from Superseded, save into Superseded', () => {
  it('F6: B to 0.2 is refused and nothing is written', async () => {
    await issueToB();
    const before = [db.rows.size, JSON.stringify(reg.entries)];
    const res = await revise(num('B'), '0.2');
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe('REV 0.2 comes before REV B. Pick a revision after REV B.');
    expect([db.rows.size, JSON.stringify(reg.entries)]).toEqual(before);
    expect(db.rows.has(num('0.2'))).toBe(false);
  });

  it('F6: an older revision is refused even when the request starts from an older book', async () => {
    await issueToB();
    // A is Superseded, so the Superseded refusal comes first; a later-than-current pick is still checked.
    expect((await revise(num('B'), 'A')).status).toBe(400);
    expect((await revise(num('B'), 'C')).status).toBe(200);
  });

  it('F7: revising from Superseded 0.1 to C is refused and names the current revision', async () => {
    await issueToB();
    const before = [db.rows.size, JSON.stringify(reg.entries)];
    const res = await revise(num('0.1'), 'C');
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.code).toBe('SUPERSEDED');
    expect(body.error).toBe('REV 0.1 is superseded. The current revision is REV B; open REV B and revise from there.');
    expect([db.rows.size, JSON.stringify(reg.entries)]).toEqual(before);
    expect(db.rows.has(num('C'))).toBe(false);
  });

  it('F7/F8: the current revision is found through the superseded-by chain when an old row has another base key', async () => {
    reg.entries.push({ id: 'e0', documentNumber: num('0.1'), baseKey: 'MCI-TRT-9999997-OMM', revision: '0.1', status: 'Current', supersededBy: null });
    expect((await save(num('0.1'), 'v01')).status).toBe(200);
    expect((await revise(num('0.1'), 'A')).status).toBe(200);
    // issueNextRevision supersedes by base key; the hand-made row needs the same done by hand.
    Object.assign(reg.entries[0], { status: 'Superseded', supersededBy: num('A') });
    expect((await revise(num('A'), 'B')).status).toBe(200);
    expect((await (await revise(num('0.1'), 'C')).json()).error).toBe(
      'REV 0.1 is superseded. The current revision is REV B; open REV B and revise from there.'
    );
    expect((await (await save(num('0.1'), 'stale')).json()).error).toBe('This revision is superseded by REV B. Open REV B to edit.');
  });

  it('F8: saves to Superseded 0.1 and A are refused with the plain message; the stored books are unchanged', async () => {
    await issueToB();
    for (const rev of ['0.1', 'A']) {
      const kept = marker(num(rev));
      const res = await save(num(rev), 'stale edit');
      expect(res.status).toBe(409);
      expect(await res.json()).toMatchObject({ error: 'This revision is superseded by REV B. Open REV B to edit.', code: 'SUPERSEDED' });
      expect(marker(num(rev))).toBe(kept);
    }
  });

  it('F8: a same-number save through Change # into a Superseded revision is refused too', async () => {
    await issueToB();
    const res = await post(RENAME, '/api/drafts/rename', { from: num('A'), to: num('A'), ctx: { client: 'X' } });
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe('This revision is superseded by REV B. Open REV B to edit.');
  });
});

describe('what stays allowed', () => {
  it('saving the Current revision, a book not on the register, an unnumbered manual and a template', async () => {
    await issueToB();
    // A book stored before Save Draft needed a register row.
    const notReg = 'MCI-TRT-9999997-NOTREG-OMM-REV0.1';
    const t = new Date('2026-01-01T00:00:00Z');
    db.rows.set(notReg, { id: 'old', documentNumber: notReg, ctx: { documentNumber: notReg }, fields: { marker: 'old' }, createdAt: t, updatedAt: t });
    for (const n of [num('B'), notReg, U, 'TEMPLATE::user:x']) {
      // Unnumbered books are the owner's.
      who.email = n === U ? 'jhuckabee@motorcontrols.com' : 'writer@motorcontrols.com';
      expect((await save(n, 'ok ' + n)).status).toBe(200);
      expect(marker(n)).toBe('ok ' + n);
    }
  });

  it('forward revisions keep working: 0.1 to 0.2 to A, and a skip ahead (0.2 to C)', async () => {
    reg.entries.push({ id: 'e0', documentNumber: num('0.1'), baseKey: BASE, revision: '0.1', status: 'Current', supersededBy: null });
    expect((await save(num('0.1'), 'v01')).status).toBe(200);
    expect((await revise(num('0.1'), '0.2')).status).toBe(200);
    expect((await revise(num('0.2'), 'C')).status).toBe(200);
    expect(statusOf(num('C'))).toBe('Current');
  });

  it('a register that cannot be read: a stored book keeps saving, a new numbered book is not stored (503)', async () => {
    reg.down = true;
    const res = await save(num('0.1'), 'v');
    expect(res.status).toBe(503);
    expect(db.rows.has(num('0.1'))).toBe(false);
    reg.down = false;
    reg.entries.push({ id: 'e0', documentNumber: num('0.1'), baseKey: BASE, revision: '0.1', status: 'Current', supersededBy: null });
    expect((await save(num('0.1'), 'v')).status).toBe(200);
    reg.down = true;
    expect((await save(num('0.1'), 'v2')).status).toBe(200);
    expect(marker(num('0.1'))).toBe('v2');
  });
});
