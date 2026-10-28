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

// Only the two shapes listSummaries sends: templates are OR, books are AND.
function matchesKind(r: Record<string, unknown>, where: unknown) {
  if (!where) return true;
  const template = r.status === 'template' || String(r.documentNumber).startsWith('TEMPLATE::');
  return 'OR' in (where as object) ? template : !template;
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
  // Renumber in place by id, like Prisma's update: id and createdAt stay.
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
  // Honours the books/templates filter, newest-first order and take, like the real query.
  findMany: async (args: { where?: unknown; take?: number } = {}) => {
    const all = [...db.rows.values()].filter((r) => matchesKind(r, args.where));
    all.sort((a, b) => +new Date(String(b.updatedAt)) - +new Date(String(a.updatedAt)));
    return args.take == null ? all : all.slice(0, args.take);
  },
  count: async ({ where }: { where?: unknown } = {}) => [...db.rows.values()].filter((r) => matchesKind(r, where)).length,
  deleteMany: async ({ where }: { where: { documentNumber: string } }) => {
    const had = db.rows.delete(where.documentNumber);
    return { count: had ? 1 : 0 };
  },
};
  return { omManualDraft };
});

// Unnumbered books are the owner's: these run as the owner unless a test says otherwise.
const who = vi.hoisted(() => ({ email: '' }));
vi.mock('next-auth', () => ({ getServerSession: async () => ({ user: { email: who.email } }) }));
vi.mock('@/lib/auth', () => ({ authOptions: {} }));
vi.mock('@/lib/prisma', () => ({
  isDatabaseConfigured: () => true,
  prisma: {
    omManualDraft,
    // Stand-in for the loose book-number query: upper(translate(dashes -> '-')) = key.
    $queryRaw: async (...args: unknown[]) => {
            const values = args.slice(1);
      const fold = (x: string) => x.replace(/[\u2010-\u2015\u2212]/g, '-').toUpperCase();
      const hit = [...db.rows.keys()].find((n) => fold(n) === String(values[2]));
      return hit ? [{ documentNumber: hit }] : [];
    },
    // Interactive transaction with rollback: restore the snapshot if the callback throws.
    // Master writes also take an advisory lock + FOR UPDATE (PLAN §2).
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
            return row ? [{ id: row.id, updatedAt: row.updatedAt, ctx: row.ctx }] : [];
          },
        });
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
const register = vi.hoisted(() => ({ calls: [] as string[], args: [] as [string, unknown[]][], current: new Set<string>(), failOn: '' }));
vi.mock('@/repositories/implementations/prisma-document-register-repository', () => ({
  // Records every register call; only the read used by the Current check is expected.
  getPrismaDocumentRegisterRepository: () =>
    new Proxy({}, {
      get: (_t, name) => async (...args: unknown[]) => {
        register.calls.push(String(name));
        register.args.push([String(name), args]);
        // Exact lookup, like findUnique on documentNumber.
        if (name === 'getByDocumentNumber' && register.failOn && args[0] === register.failOn) throw new Error('register down');
        // Exact first, then ignoring case and dashes, like the repository.
        const fold = (x: string) => x.replace(/[\u2010-\u2015\u2212]/g, '-').toUpperCase();
        if (name === 'getByDocumentNumber' && [...register.current].some((n) => fold(n) === fold(String(args[0])))) {
          return { status: 'Current' };
        }
        // A move to a new number adds its Current row.
        if (name === 'add') return { id: 'reg-' + String((args[0] as { documentNumber: string }).documentNumber), ...(args[0] as object) };
        return null;
      },
    }),
}));

import { POST } from '@/app/api/drafts/rename/route';
import { POST as COPY } from '@/app/api/drafts/copy/route';
import { POST as REVISE } from '@/app/api/drafts/revise/route';
import { POST as SAVE } from '@/app/api/drafts/route';
import { parseDocumentNumber } from '@/domain/document-number';
import { NO_STORED_NUMBER_MESSAGE, PCN_SOURCE_MESSAGE, SOURCE_MISMATCH_MESSAGE } from '@/lib/om-number-target';
import { CURRENT_NUMBER_MESSAGE, REGISTER_CHECK_MESSAGE } from '@/lib/draft-number-guard';
import { GET as LIST } from '@/app/api/drafts/route';
import { BOOK_LIST_LIMIT, listTemplateRecords } from '@/lib/draft-cabinet';
import { collectReferencedPathnames } from '@/lib/pdf-blob-sweep';
import { OWNER_EMAIL } from '@/lib/owner';
import { MASTER_KEEPS_KEY_CODE, MASTER_READ_ONLY_CODE } from '@/lib/book-access';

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
  who.email = OWNER_EMAIL;
  register.calls = [];
  register.args = [];
  register.current = new Set();
  register.failOn = '';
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


/** An unnumbered book: Working (the owner's own copy) unless `status` says Master. */
function seedUnnumbered(marker: string, status: 'Working' | 'Master' = 'Working') {
  seed(U, marker);
  const row = db.rows.get(U)!;
  row.ctx = { documentNumber: U, projectType: 'PS', docType: 'OMM', manualStatus: status };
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
  it('assigning a free MCI number moves a Working book and adds the number\'s Current row with the move', async () => {
    seedUnnumbered('u');
    const res = await rename(U, A, { client: 'C' });
    expect(res.status).toBe(200);
    expect(db.rows.has(U)).toBe(false);
    const row = db.rows.get(A)!;
    expect((row.fields as Record<string, string>).marker).toBe('u');
    expect((row.ctx as Record<string, unknown>).manualStatus).toBeUndefined();
    expect((row.ctx as Record<string, unknown>).documentNumber).toBe(A);
    expect(row.mediaMap).toEqual({ s4: { pdfs: [{ blob: { pathname: 'om-pdfs/u1.pdf' } }] } });
    expect(register.calls.filter((c) => !['getByDocumentNumber', 'getCurrentByBaseKey'].includes(c))).toEqual(['add']);
    expect(register.args.find(([n]) => n === 'add')?.[1][0]).toMatchObject({ documentNumber: A, status: 'Current' });
  });

  it('a Master keeps its key: Assign number gives 409 for the owner, 403 read-only for anyone else, and nothing is written', async () => {
    seedUnnumbered('u', 'Master');
    const before = snap(U);
    for (const email of [OWNER_EMAIL, 'writer@motorcontrols.com']) {
      who.email = email;
      for (const to of [A, 'MCI-PS-9999997-OMM-REV0']) {
        const res = await rename(U, to);
        if (email === OWNER_EMAIL) {
          expect(res.status).toBe(409);
          expect(await res.json()).toEqual({ error: 'A Master keeps its key. Use Create document from Master.', code: MASTER_KEEPS_KEY_CODE });
        } else {
          expect(res.status).toBe(403);
          expect((await res.json()).code).toBe(MASTER_READ_ONLY_CODE);
        }
      }
    }
    expect(snap(U)).toBe(before);
    expect(db.rows.size).toBe(1);
    expect(drive.save).not.toHaveBeenCalled();
    expect(register.calls.filter((c) => !['getByDocumentNumber', 'getCurrentByBaseKey'].includes(c))).toEqual([]);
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
    expect(register.calls.filter((c) => !['getByDocumentNumber', 'getCurrentByBaseKey'].includes(c))).toEqual(['add']);
    expect(register.args.find(([n]) => n === 'add')?.[1][0]).toMatchObject({ documentNumber: 'MCI-PS-9999997-OMM-REV0', status: 'Current' });
  });

  it('assigning the short form onto a taken number still gives 409', async () => {
    seedUnnumbered('u');
    seed('MCI-PS-9999997-OMM-REV0', 'a');
    const before = [snap(U), snap('MCI-PS-9999997-OMM-REV0')];
    const res = await rename(U, 'MCI-PS-9999997-OMM-REV0');
    expect(res.status).toBe(409);
    expect([snap(U), snap('MCI-PS-9999997-OMM-REV0')]).toEqual(before);
  });

  it('the short form works end to end: assign, then Revise 200 and Copy 200 with the right baseKey', async () => {
    const S = 'MCI-PS-9999997-OMM-REV0';
    seedUnnumbered('u');
    expect((await rename(U, S)).status).toBe(200);

    const rev = await REVISE(
      new Request('http://localhost/api/drafts/revise', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ from: S, revision: '0.1', ctx: {} }),
      }) as unknown as NextRequest
    );
    expect(rev.status).toBe(200);
    expect((await rev.json()).to).toBe('MCI-PS-9999997-OMM-REV0.1');
    expect(db.rows.get('MCI-PS-9999997-OMM-REV0.1')?.fields).toEqual({ marker: 'u' });
    const issued = register.args.find(([n]) => n === 'issueNextRevision')?.[1][0] as Record<string, unknown>;
    expect(issued).toMatchObject({ baseKey: 'PS|9999997|OMM', projectType: 'PS', projectNumber: '9999997', docType: 'OMM', documentNumber: 'MCI-PS-9999997-OMM-REV0.1' });

    const C = 'MCI-PS-9999997-OMM-REVA';
    const cp = await copy(S, C);
    expect(cp.status).toBe(200);
    expect(db.rows.get(C)?.fields).toEqual({ marker: 'u' });
    expect(parseDocumentNumber(C)?.baseKey).toBe('PS|9999997|OMM');
  });

  it('assign gives 400 for no REV, an unknown division and a placeholder target, and writes nothing', async () => {
    seedUnnumbered('u');
    const before = snap(U);
    for (const to of ['MCI-PS-9999997', 'MCI-XX-9999997-OMM-REV0', 'UNNUMBERED-zzzzzzzzzzzzzzzzzzzz', 'MCI-PS-9999997-XYZ-REV0']) {
      const res = await rename(U, to);
      expect(res.status, to).toBe(400);
    }
    expect(snap(U)).toBe(before);
    expect(db.rows.size).toBe(1);
  });

  it('numbered Change # refuses template, unnumbered and non-MCI targets (400) and writes nothing', async () => {
    seed(A, 'a');
    const before = snap(A);
    for (const to of ['TEMPLATE::user:x', 'UNNUMBERED-zzzzzzzzzzzzzzzzzzzz', 'UNNUMBERED-anything', 'not a number', 'MCI-PS-9999997']) {
      const res = await rename(A, to);
      expect(res.status, to).toBe(400);
    }
    expect(snap(A)).toBe(before);
    expect(db.rows.size).toBe(1);
    expect(drive.save).not.toHaveBeenCalled();
  });

  it('numbered Change # still allows an MCI number and a same-number save', async () => {
    seed(A, 'a');
    const S = 'MCI-PS-9999997-OMM-REV0';
    expect((await rename(A, S)).status).toBe(200);
    expect(db.rows.get(S)?.fields).toEqual({ marker: 'a' });
    const same = await rename(S, S, { client: 'New client' });
    expect(same.status).toBe(200);
    expect((db.rows.get(S)!.ctx as Record<string, unknown>).client).toBe('New client');
  });

  it('PCN: an OMM book renamed to PCN-77 gives 400 and writes nothing; a PCN book can move to another PCN (200)', async () => {
    seed(A, 'a');
    const before = snap(A);
    const bad = await rename(A, 'PCN-77');
    expect(bad.status).toBe(400);
    expect((await bad.json()).error).toMatch(/Only a PCN book/);
    expect(snap(A)).toBe(before);
    expect(db.rows.has('PCN-77')).toBe(false);

    seed('PCN-12', 'p');
    db.rows.get('PCN-12')!.ctx = { documentNumber: 'PCN-12', projectType: 'PS', docType: 'PCN', revision: '0' };
    const ok = await rename('PCN-12', 'PCN-77');
    expect(ok.status).toBe(200);
    expect(db.rows.has('PCN-12')).toBe(false);
    expect(db.rows.get('PCN-77')?.fields).toEqual({ marker: 'p' });
    const same = await rename('PCN-77', 'PCN-77', { client: 'New client' });
    expect(same.status).toBe(200);
    expect((db.rows.get('PCN-77')!.ctx as Record<string, unknown>).client).toBe('New client');
  });

  it('division: a same-number save cannot rewrite the stored division; a TRT number then still gives 400', async () => {
    seed(A, 'a'); // PS book
    const same = await rename(A, A, { projectType: 'TRT', client: 'C' });
    expect(same.status).toBe(200);
    const ctx = db.rows.get(A)!.ctx as Record<string, unknown>;
    expect(ctx.projectType).toBe('PS');
    expect(ctx.client).toBe('C');
    const before = snap(A);
    const res = await rename(A, 'MCI-TRT-9999997-OMM-REV0');
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/division TRT, but this manual is PS/);
    expect(snap(A)).toBe(before);
    expect(db.rows.has('MCI-TRT-9999997-OMM-REV0')).toBe(false);
  });

  it('division: assign and Change # give 400 when the number is for another division, and write nothing', async () => {
    seedUnnumbered('u'); // ctx.projectType PS
    seed(A, 'a'); // PS book
    const before = [snap(U), snap(A)];
    for (const [from, to] of [[U, 'MCI-TRT-9999997-OMM-REV0'], [U, 'MCI-CP-9999997-E2E-OMM-REV0'], [A, 'MCI-TRT-9999997-OMM-REV0']]) {
      const res = await rename(from, to);
      expect(res.status, `${from} -> ${to}`).toBe(400);
      expect((await res.json()).error).toMatch(/division/);
    }
    expect([snap(U), snap(A)]).toEqual(before);
    expect(db.rows.size).toBe(2);
    expect(drive.save).not.toHaveBeenCalled();
  });

  it('division: a TRT unnumbered manual is assignable to a TRT number (200)', async () => {
    seedUnnumbered('u');
    const row = db.rows.get(U)!;
    row.ctx = { documentNumber: U, projectType: 'TRT', docType: 'OMM', manualStatus: 'Working' };
    const res = await rename(U, 'MCI-TRT-9999997-OMM-REV0');
    expect(res.status).toBe(200);
    expect(db.rows.get('MCI-TRT-9999997-OMM-REV0')?.fields).toEqual({ marker: 'u' });
  });

  it('division: Save Draft storing ctx.projectType TRT on a PS book does not let Change # move it to a TRT number', async () => {
    seed(A, 'a'); // PS book
    const saved = await SAVE(
      new Request('http://localhost/api/drafts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ documentNumber: A, ctx: { documentNumber: A, projectType: 'TRT' }, fields: { marker: 'a' } }),
      }) as unknown as NextRequest
    );
    expect(saved.status).toBe(200);
    expect((db.rows.get(A)!.ctx as Record<string, unknown>).projectType).toBe('TRT');
    const before = snap(A);
    const res = await rename(A, 'MCI-TRT-9999997-OMM-REV0');
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/division TRT, but this manual is PS/);
    expect(snap(A)).toBe(before);
    expect(db.rows.has('MCI-TRT-9999997-OMM-REV0')).toBe(false);
    expect((await rename(A, 'MCI-PS-9999997-OMM-REV0')).status).toBe(200);
  });

  it('PCN: a stored PCN key with an en dash can move to another PCN (200)', async () => {
    seed('PCN\u201312', 'p');
    db.rows.get('PCN\u201312')!.ctx = { documentNumber: 'PCN\u201312', projectType: 'PS', docType: 'PCN', revision: '0' };
    const res = await rename('PCN\u201312', 'PCN-77');
    expect(res.status).toBe(200);
    expect(db.rows.get('PCN-77')?.fields).toEqual({ marker: 'p' });
  });

  it('PCN: a PCN book cannot move to any MCI number, even one for its own division (400, nothing written)', async () => {
    seed('PCN-12', 'p');
    db.rows.get('PCN-12')!.ctx = { documentNumber: 'PCN-12', projectType: 'TRT', docType: 'PCN', revision: '0' };
    const before = snap('PCN-12');
    for (const to of ['MCI-PS-9999997-OMM-REV0', 'MCI-TRT-9999997-OMM-REV0', 'MCI\u2013TRT-9999997\u2013E2E\u2013TEST\u2013OMM\u2013REV0.1']) {
      const res = await rename('PCN-12', to);
      expect(res.status).toBe(400);
      expect((await res.json()).error).toBe(PCN_SOURCE_MESSAGE);
      expect(db.rows.has(to)).toBe(false);
    }
    expect(snap('PCN-12')).toBe(before);
    expect(drive.save).not.toHaveBeenCalled();
    // An en-dash PCN key is a PCN book too.
    seed('PCN\u201313', 'q');
    const dash = await rename('PCN\u201313', 'MCI-PS-9999997-OMM-REV0');
    expect(dash.status).toBe(400);
    expect((await dash.json()).error).toBe(PCN_SOURCE_MESSAGE);
    // PCN to PCN still moves.
    expect((await rename('PCN-12', 'PCN-79')).status).toBe(200);
  });

  it('division: same-number saves and PCN-to-PCN moves are not checked', async () => {
    seed(A, 'a');
    db.rows.get(A)!.ctx = { documentNumber: A, projectType: 'TRT' };
    expect((await rename(A, A, { client: 'C' })).status).toBe(200);
    seed('PCN-12', 'p');
    db.rows.get('PCN-12')!.ctx = { documentNumber: 'PCN-12', projectType: 'TRT', docType: 'PCN', revision: '0' };
    expect((await rename('PCN-12', 'PCN-78')).status).toBe(200);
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
    seedUnnumbered('u', 'Master');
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
    seedUnnumbered('u', 'Master');
    seed(A, 'a');
    const res = await LIST();
    const data = await res.json();
    const u = data.drafts.find((d: { documentNumber: string }) => d.documentNumber === U);
    expect(u.manualStatus).toBe('Master');
    const a = data.drafts.find((d: { documentNumber: string }) => d.documentNumber === A);
    expect(a.manualStatus).toBeUndefined();
  });

  it('the sweep reference scan still sees blobs in an unnumbered row', () => {
    seedUnnumbered('u', 'Master');
    expect([...collectReferencedPathnames([db.rows.get(U)])]).toContain('om-pdfs/u1.pdf');
  });
});

describe('rename judges the stored number, not the one the caller sent', () => {
  // Only on Drive: the database has no "PCN 12" row, and Drive's loose name match returns PCN-12.
  function pcnOnDrive() {
    const body = {
      documentNumber: 'PCN-12',
      ctx: { documentNumber: 'PCN-12', projectType: 'PS', docType: 'PCN', revision: '0' },
      fields: { marker: 'p' },
      savedAt: '2026-01-01T00:00:00.000Z',
      status: 'draft',
    };
    files.list.push({ id: 'pcn12', name: 'PCN-12' });
    drive.load.mockImplementation(async (n: string) => (looseKey(n) === looseKey('PCN-12') ? body : null));
  }

  it("'PCN 12' that loads PCN-12 cannot move it to an MCI number (400, nothing written)", async () => {
    pcnOnDrive();
    const before = JSON.stringify([...db.rows]);
    const res = await rename('PCN 12', 'MCI-PS-9999997-OMM-REV0');
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe(SOURCE_MISMATCH_MESSAGE);
    expect(JSON.stringify([...db.rows])).toBe(before);
    expect(drive.save).not.toHaveBeenCalled();
    expect(drive.del).not.toHaveBeenCalled();
    expect(files.list).toEqual([{ id: 'pcn12', name: 'PCN-12' }]);
  });

  it("a case-only mismatch that succeeds ('pcn-12' to PCN-13) moves the stored row and leaves exactly one", async () => {
    pcnOnDrive();
    seed('PCN-12', 'p');
    db.rows.get('PCN-12')!.ctx = { documentNumber: 'PCN-12', projectType: 'PS', docType: 'PCN', revision: '0' };
    const res = await rename('pcn-12', 'PCN-13');
    expect(res.status).toBe(200);
    expect([...db.rows.keys()]).toEqual(['PCN-13']);
    expect(db.rows.get('PCN-13')?.fields).toEqual({ marker: 'p' });
    expect(files.list.map((f) => f.name)).toEqual(['PCN-13']);
  });

  it("a same-number save sent as 'pcn-12' keeps the stored PCN-12 and adds no row", async () => {
    pcnOnDrive();
    seed('PCN-12', 'p');
    db.rows.get('PCN-12')!.ctx = { documentNumber: 'PCN-12', projectType: 'PS', docType: 'PCN', revision: '0' };
    const res = await rename('pcn-12', 'pcn-12', { client: 'New client' });
    expect(res.status).toBe(200);
    expect([...db.rows.keys()]).toEqual(['PCN-12']);
    expect((db.rows.get('PCN-12')!.ctx as Record<string, unknown>).client).toBe('New client');
  });

  it('falls back to ctx.documentNumber when the stored body has no documentNumber', async () => {
    files.list.push({ id: 'pcn12', name: 'PCN-12' });
    drive.load.mockImplementation(async (n: string) =>
      looseKey(n) === looseKey('PCN-12')
        ? { ctx: { documentNumber: 'PCN-12', projectType: 'PS', docType: 'PCN', revision: '0' }, fields: { marker: 'p' }, savedAt: '2026-01-01T00:00:00.000Z' }
        : null
    );
    const res = await rename('PCN 12', 'MCI-PS-9999997-OMM-REV0');
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe(SOURCE_MISMATCH_MESSAGE);
    expect(drive.save).not.toHaveBeenCalled();
  });

  it('a case-only difference is the same book, and the PCN rule is checked on the stored number', async () => {
    pcnOnDrive();
    const res = await rename('pcn-12', 'MCI-PS-9999997-OMM-REV0');
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe(PCN_SOURCE_MESSAGE);
    expect(drive.save).not.toHaveBeenCalled();
    expect(db.rows.has('MCI-PS-9999997-OMM-REV0')).toBe(false);
  });
});

describe('register Current check runs on the stored number', () => {
  const N = 'MCI-PS-9999997-E2E-OMM-REV0';
  function currentOnDriveAndDb(stored: string) {
    seed(stored, 'c');
    files.list.push({ id: 'cur', name: stored });
    const body = { ...db.rows.get(stored)!, savedAt: '2026-01-01T00:00:00.000Z' };
    drive.load.mockImplementation(async (n: string) => (looseKey(n) === looseKey(stored) ? body : null));
    register.current.add(stored);
  }

  it('a lowercase from on a Current number gives 409 and writes nothing', async () => {
    currentOnDriveAndDb(N);
    const before = JSON.stringify([...db.rows]);
    const res = await rename(N.toLowerCase(), 'MCI-PS-9999997-E2E-OMM-REV0.1');
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe(CURRENT_NUMBER_MESSAGE);
    expect(JSON.stringify([...db.rows])).toBe(before);
    expect(drive.save).not.toHaveBeenCalled();
    expect(drive.del).not.toHaveBeenCalled();
    expect(files.list.map((f) => f.name)).toEqual([N]);
  });

  it('an en-dash spelling of a Current number gives 409 and writes nothing', async () => {
    currentOnDriveAndDb(N);
    const before = JSON.stringify([...db.rows]);
    const res = await rename(N.replace(/-/g, '\u2013'), 'MCI-PS-9999997-E2E-OMM-REV0.1');
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe(CURRENT_NUMBER_MESSAGE);
    expect(JSON.stringify([...db.rows])).toBe(before);
    expect(drive.save).not.toHaveBeenCalled();
  });

  it('a register that cannot be read for the stored spelling gives 503 and writes nothing', async () => {
    currentOnDriveAndDb(N);
    register.current.clear();
    register.failOn = N; // the route's exact check on the lowercase from succeeds; the stored-spelling check fails
    const before = JSON.stringify([...db.rows]);
    const res = await rename(N.toLowerCase(), 'MCI-PS-9999997-E2E-OMM-REV0.1');
    expect(res.status).toBe(503);
    expect((await res.json()).error).toBe(REGISTER_CHECK_MESSAGE);
    expect(JSON.stringify([...db.rows])).toBe(before);
    expect(drive.save).not.toHaveBeenCalled();
    expect(drive.del).not.toHaveBeenCalled();
  });

  it('a stored book with no number at all is refused (400), not renamed under the caller\'s from', async () => {
    files.list.push({ id: 'nonum', name: 'PCN-12' });
    drive.load.mockImplementation(async (n: string) =>
      looseKey(n) === looseKey('PCN-12') ? { ctx: { projectType: 'PS' }, fields: { marker: 'p' }, savedAt: '2026-01-01T00:00:00.000Z' } : null
    );
    const res = await rename('PCN-12', 'PCN-13');
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe(NO_STORED_NUMBER_MESSAGE);
    expect(db.rows.size).toBe(0);
    expect(drive.save).not.toHaveBeenCalled();
  });
});

describe('rename with a differently spelled number, database only (as on prod)', () => {
  const N = 'MCI-PS-9999997-E2E-OMM-REV0';
  const N1 = 'MCI-PS-9999997-E2E-OMM-REV0.1';
  beforeEach(() => {
    files.configured = false;
  });

  it('a Current number in lower case, with en dashes, or mixed case gives 409 and writes nothing', async () => {
    seed(N, 'c');
    register.current.add(N);
    const before = JSON.stringify([...db.rows]);
    for (const from of [N.toLowerCase(), N.replace(/-/g, '\u2013'), 'Mci-pS-9999997-e2e-OMM-rev0']) {
      const res = await rename(from, N1);
      expect(res.status).toBe(409);
      expect((await res.json()).error).toBe(CURRENT_NUMBER_MESSAGE);
    }
    expect(JSON.stringify([...db.rows])).toBe(before);
  });

  it('a lowercase from on a draft that is not Current moves the stored book and leaves one row', async () => {
    seed(N, 'd');
    const res = await rename(N.toLowerCase(), N1);
    expect(res.status).toBe(200);
    expect([...db.rows.keys()]).toEqual([N1]);
    expect(db.rows.get(N1)?.fields).toEqual({ marker: 'd' });
  });

  it('a number with no saved book under any spelling gives 404', async () => {
    const res = await rename(N.toLowerCase(), N1);
    expect(res.status).toBe(404);
    expect((await res.json()).error).toBe(`No saved book for ${N.toLowerCase()}. Save Draft once, then rename.`);
    expect(db.rows.size).toBe(0);
  });
});

describe('assign and Change # keep the book (prod repro, flow audit F2/F5)', () => {
  const PS1 = 'MCI\u2013PS-9999997\u2013E2E META\u2013PLANT\u2013OMM\u2013REV0.1';
  const PS2 = 'MCI\u2013PS-9999997\u2013E2E META\u2013PLANT\u2013OMM\u2013REV0.2';
  const ctxOf = (n: string) => db.rows.get(n)!.ctx as Record<string, unknown>;

  it('assign on a Working book, then Change #: same row, created date and author; client and REV filled', async () => {
    seedUnnumbered('u');
    const before = db.rows.get(U)!;
    // As on prod: the dialog sent blank client and description.
    const res = await rename(U, PS1, { projectNumber: '9999997', client: '', description: '' });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ctx).toMatchObject({ client: 'E2E META', description: 'PLANT', revision: '0.1' });
    const row = db.rows.get(PS1)!;
    expect(db.rows.has(U)).toBe(false);
    expect([row.id, row.createdAt, row.createdBy]).toEqual([before.id, before.createdAt, 'seed@motorcontrols.com']);
    expect(row.updatedBy).toBe(OWNER_EMAIL);
    expect(ctxOf(PS1)).toMatchObject({ projectNumber: '9999997', client: 'E2E META', description: 'PLANT', revision: '0.1', revisionLabel: 'Draft 1 \u2013 IFR' });

    expect((await rename(PS1, PS2, { client: '', description: '' })).status).toBe(200);
    const moved = db.rows.get(PS2)!;
    expect([moved.id, moved.createdAt, moved.createdBy]).toEqual([before.id, before.createdAt, 'seed@motorcontrols.com']);
    expect(ctxOf(PS2)).toMatchObject({ client: 'E2E META', description: 'PLANT', revision: '0.2' });

    const listed = (await (await LIST()).json()).drafts as Record<string, unknown>[];
    expect(listed).toHaveLength(1);
    expect(listed[0]).toMatchObject({ documentNumber: PS2, client: 'E2E META', revision: '0.2' });
  });

  it('a typed client wins over the number; a hyphen number that cannot be split keeps what the book had', async () => {
    seed(A, 'a');
    db.rows.get(A)!.ctx = { documentNumber: A, projectType: 'PS', client: 'KEEP CO', description: 'KEEP SITE', revision: '0' };
    const typed = 'MCI-PS-9999997-ACME-PLANT-OMM-REV0.1';
    expect((await rename(A, typed, { client: 'TYPED CO' })).status).toBe(200);
    expect(ctxOf(typed)).toMatchObject({ client: 'TYPED CO', description: 'PLANT', revision: '0.1' });
    const vague = 'MCI-PS-9999997-ONE-TWO-THREE-OMM-REV0.2';
    expect((await rename(typed, vague, { client: '' })).status).toBe(200);
    expect(ctxOf(vague)).toMatchObject({ client: 'TYPED CO', description: 'PLANT', revision: '0.2' });
  });

  it('a same-number save leaves client and revision as sent', async () => {
    seed(A, 'a');
    db.rows.get(A)!.ctx = { documentNumber: A, projectType: 'PS', client: 'OLD', revision: '0' };
    expect((await rename(A, A, { client: 'NEW' })).status).toBe(200);
    expect(ctxOf(A)).toMatchObject({ client: 'NEW', revision: '0' });
  });

  it('a Working manual still loses its label when numbered', async () => {
    seedUnnumbered('u');
    (db.rows.get(U)!.ctx as Record<string, unknown>).manualStatus = 'Working';
    expect((await rename(U, PS1)).status).toBe(200);
    expect(ctxOf(PS1).manualStatus).toBeUndefined();
  });
});

describe('Drafts list and template picker past the old 200-row cap (flow audit F1)', () => {
  function seedMany(n: number, prefix: string, startMs: number, template = false) {
    for (let i = 0; i < n; i++) {
      const num = template ? `TEMPLATE::user:${prefix}${i}` : `MCI-PS-${prefix}${String(i).padStart(4, '0')}-OMM-REV0`;
      seed(num, 'm');
      const r = db.rows.get(num)!;
      r.updatedAt = new Date(startMs + i * 1000);
      if (template) Object.assign(r, { status: 'template', ctx: { id: prefix + i, name: 'T ' + i } });
    }
  }

  it('templates older than many books still reach the picker', async () => {
    seedMany(3, 'old', Date.parse('2025-01-01T00:00:00Z'), true);
    seedMany(250, '9', Date.parse('2026-01-01T00:00:00Z'));
    const templates = await listTemplateRecords();
    expect(templates.map((t) => t.name).sort()).toEqual(['T 0', 'T 1', 'T 2']);
    const listed = await (await LIST()).json();
    expect(listed.drafts).toHaveLength(250);
    expect(listed.total).toBeUndefined();
  });

  it('past the cap the list says how many it is showing of how many', async () => {
    seedMany(BOOK_LIST_LIMIT + 20, '8', Date.parse('2026-01-01T00:00:00Z'));
    seedMany(5, 'tpl', Date.parse('2026-06-01T00:00:00Z'), true);
    const listed = await (await LIST()).json();
    expect(listed.drafts).toHaveLength(BOOK_LIST_LIMIT);
    expect(listed.total).toBe(BOOK_LIST_LIMIT + 20);
    expect(listed.drafts.some((d: { documentNumber: string }) => d.documentNumber.startsWith('TEMPLATE::'))).toBe(false);
  });
});

describe('only the renumber path keeps Master; copy and revision of a Master are new books (SG M1)', () => {
  const M = 'MCI-PS-9999997-OMM-REV0';
  const ctxOf = (n: string) => db.rows.get(n)!.ctx as Record<string, unknown>;
  const listed = async () => (await (await LIST()).json()).drafts as Record<string, unknown>[];

  it('Change # keeps a numbered Master marked with the number; Copy and Revise of that Master have no label', async () => {
    // A numbered Master (from before unnumbered Masters kept their key).
    seed(M, 'u');
    db.rows.get(M)!.ctx = { documentNumber: M, projectType: 'PS', docType: 'OMM', manualStatus: 'Master', masterNumber: M };

    const rev = await REVISE(
      new Request('http://localhost/api/drafts/revise', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ from: M, revision: '0.1', ctx: {} }),
      }) as unknown as NextRequest
    );
    expect(rev.status).toBe(200);
    const R = 'MCI-PS-9999997-OMM-REV0.1';
    expect(ctxOf(R).manualStatus).toBeUndefined();
    expect(ctxOf(R).masterNumber).toBeUndefined();

    const C = 'MCI-PS-9999997-OMM-REVA';
    expect((await copy(M, C)).status).toBe(200);
    expect(ctxOf(C).manualStatus).toBeUndefined();
    expect(ctxOf(C).masterNumber).toBeUndefined();

    const rows = await listed();
    expect(rows.find((d) => d.documentNumber === M)?.manualStatus).toBe('Master');
    expect(rows.find((d) => d.documentNumber === R)?.manualStatus).toBeUndefined();
    expect(rows.find((d) => d.documentNumber === C)?.manualStatus).toBeUndefined();

    // Change # on the Master moves the mark with it.
    const M2 = 'MCI-PS-9999997-OMM-REV0.2';
    expect((await rename(M, M2)).status).toBe(200);
    expect(ctxOf(M2)).toMatchObject({ manualStatus: 'Master', masterNumber: M2 });
  });

  it('a stored book holding a Master label copied from another number is not listed as a Master', async () => {
    seed(A, 'a');
    db.rows.get(A)!.ctx = { documentNumber: A, projectType: 'PS', manualStatus: 'Master', masterNumber: 'MCI-PS-9999997-OMM-REV0' };
    expect((await listed()).find((d) => d.documentNumber === A)?.manualStatus).toBeUndefined();
  });
});
