/**
 * A book's division and template are its own, set once from its number (and register row) or, for a
 * revision, from its parent book. The context the browser had last (another division's book, a
 * template picked earlier) never becomes a new book's division: not on Register & Open, Save As,
 * copy, a revision, or a first save. A stored book's identity is guarded by om-identity-save-guard.
 * 2026-12-04: FLOBOY-CORTEX-OMM-REV0.2 was stored as TRT (WET) while its number and row say FloBoy.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NextRequest } from 'next/server';

type Row = Record<string, unknown> & { id: string; documentNumber: string };
type Entry = Record<string, unknown> & {
  id: string;
  documentNumber: string;
  baseKey: string;
  projectType: string;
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
    upsert: async ({
      where,
      create,
      update,
    }: {
      where: { documentNumber: string };
      create: Record<string, unknown>;
      update: Record<string, unknown>;
    }) => {
      const prev = db.rows.get(where.documentNumber);
      const now = new Date();
      const row = (
        prev ? { ...prev, ...update, updatedAt: now } : { id: 'r' + ++db.seq, createdAt: now, updatedAt: now, ...create }
      ) as Row;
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
    deleteMany: async ({ where }: { where: { documentNumber: string } }) => ({
      count: db.rows.delete(where.documentNumber) ? 1 : 0,
    }),
  };
  return {
    isDatabaseConfigured: () => true,
    prisma: {
      omManualDraft,
      $queryRaw: async () => [],
      $executeRaw: async () => undefined,
      $transaction: async (
        fn: (tx: {
          omManualDraft: typeof omManualDraft;
          $executeRaw: (...a: unknown[]) => Promise<unknown>;
          $queryRaw: (...a: unknown[]) => Promise<unknown>;
        }) => Promise<unknown>
      ) => {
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
    getByDocumentNumber: async (n: string) => reg.entries.find((e) => e.documentNumber === n) ?? null,
    getCurrentByBaseKey: async (k: string) => reg.entries.find((e) => e.baseKey === k && e.status === 'Current') ?? null,
    add: async (row: Record<string, unknown>) => {
      const e = { ...row, id: 'e' + ++reg.seq, status: 'Current', supersededBy: null } as Entry;
      reg.entries.push(e);
      return e;
    },
    remove: async (id: string) => {
      reg.entries = reg.entries.filter((e) => e.id !== id);
    },
    issueNextRevision: async (o: Record<string, unknown>) => {
      const prev = reg.entries.find((e) => e.documentNumber === o.fromNumber);
      if (prev) {
        prev.status = 'Superseded';
        prev.supersededBy = String(o.documentNumber);
      }
      const e = { ...o, id: 'e' + ++reg.seq, status: 'Current', supersededBy: null } as unknown as Entry;
      reg.entries.push(e);
      return e;
    },
  }),
}));

import { POST as SAVE } from '@/app/api/drafts/route';
import { POST as REVISE } from '@/app/api/drafts/revise/route';
import { copyBookToNewNumber, renameBook } from '@/lib/draft-cabinet';
import { withOwnDivision } from '@/lib/om-book-identity';

const PS = 'MCI\u2013PS-9999997\u2013E2E OWN DIV\u2013PLANT\u2013OMM\u2013REV0.1';
const PS_NEXT = 'MCI\u2013PS-9999997\u2013E2E OWN DIV\u2013PLANT\u2013OMM\u2013REV0.2';
const PS_COPY = 'MCI\u2013PS-9999998\u2013E2E OWN DIV\u2013PLANT\u2013OMM\u2013REV0.1';
const FLOBOY = 'FLOBOY-CORTEX-OMM-REV0.1';

/** The context a browser holds after a WET book was the last one opened. */
const lastOpenedWet = { projectType: 'TRT', wetTemplateId: 'plh-goby', docType: 'OMM', client: 'WET client' };

const req = (url: string, body: unknown) =>
  new Request(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }) as unknown as NextRequest;
const save = (body: unknown) => SAVE(req('http://localhost/api/drafts', body));
/** The stored row for a number (a rename moves the row; the in-memory table keeps its old key). */
const row = (n: string) =>
  [...db.rows.values()].find((r) => r.documentNumber === n || (r as { ctx?: Record<string, unknown> }).ctx?.documentNumber === n) as
    | (Row & { ctx?: Record<string, unknown> })
    | undefined;

function register(n: string, projectType: string, baseKey: string) {
  reg.entries.push({ id: 'e' + ++reg.seq, documentNumber: n, baseKey, projectType, revision: '0.1', status: 'Current', supersededBy: null });
}

beforeEach(() => {
  db.rows = new Map();
  db.seq = 0;
  reg.entries = [];
  reg.seq = 0;
  reg.down = false;
  who.email = 'writer@motorcontrols.com';
});

describe('withOwnDivision', () => {
  it('takes the division from the number, then the register parser, then the register row', () => {
    expect(withOwnDivision({ ...lastOpenedWet }, PS)).toEqual({ projectType: 'PS', docType: 'OMM', client: 'WET client' });
    expect(withOwnDivision({ ...lastOpenedWet }, FLOBOY)).toMatchObject({ projectType: 'FB' });
    expect(withOwnDivision({ ...lastOpenedWet }, FLOBOY).wetTemplateId).toBeUndefined();
    expect(withOwnDivision({ projectType: 'PS' }, 'ODD-NUMBER', 'CP')).toEqual({ projectType: 'CP' });
  });

  it('keeps a WET book WET and leaves an unnumbered key to its context', () => {
    const trt = 'MCI\u2013TRT-9999997\u2013E2E OWN DIV\u2013PLANT\u2013OMM\u2013REV0.1';
    expect(withOwnDivision({ ...lastOpenedWet }, trt)).toEqual(lastOpenedWet);
    const ctx = { projectType: 'PS', psTemplateId: 'ps-go-by' };
    expect(withOwnDivision(ctx, 'UNNUMBERED-ownDivisionFixture01')).toBe(ctx);
  });
});

describe('a new book never takes the last-opened division', () => {
  it('first save of a Flowtronex number with a WET last-opened context is stored PS', async () => {
    register(PS, 'PS', 'PS|9999997|OMM');
    const res = await save({ documentNumber: PS, ctx: { ...lastOpenedWet, documentNumber: PS }, fields: { s1: 'x' } });
    expect(res.status).toBe(200);
    expect(row(PS)?.ctx?.projectType).toBe('PS');
    expect(row(PS)?.ctx?.wetTemplateId).toBeUndefined();
  });

  it('first save of a FloBoy number with a WET last-opened context is stored FB', async () => {
    register(FLOBOY, 'FB', 'FB|Cortex|OMM');
    const res = await save({ documentNumber: FLOBOY, ctx: { ...lastOpenedWet, documentNumber: FLOBOY }, fields: { s1: 'x' } });
    expect(res.status).toBe(200);
    expect(row(FLOBOY)?.ctx?.projectType).toBe('FB');
    expect(row(FLOBOY)?.ctx?.wetTemplateId).toBeUndefined();
  });

  it('a revision keeps its parent book\'s division and template, whatever context the browser sends', async () => {
    register(PS, 'PS', 'PS|9999997|OMM');
    expect((await save({ documentNumber: PS, ctx: { documentNumber: PS, projectType: 'PS', psTemplateId: 'ps-go-by', docType: 'OMM' }, fields: { s1: 'PS text' } })).status).toBe(200);
    const res = await REVISE(req('http://localhost/api/drafts/revise', { from: PS, revision: '0.2', ctx: { ...lastOpenedWet, documentNumber: PS } }));
    expect(res.status).toBe(200);
    expect(row(PS_NEXT)?.ctx?.projectType).toBe('PS');
    expect(row(PS_NEXT)?.ctx?.psTemplateId).toBe('ps-go-by');
    expect(row(PS_NEXT)?.ctx?.wetTemplateId).toBeUndefined();
  });

  it('copy to a new number keeps the source book\'s division and template', async () => {
    register(PS, 'PS', 'PS|9999997|OMM');
    expect((await save({ documentNumber: PS, ctx: { documentNumber: PS, projectType: 'PS', psTemplateId: 'ps-go-by', docType: 'OMM' }, fields: { s1: 'PS text' } })).status).toBe(200);
    await copyBookToNewNumber({ from: PS, to: PS_COPY, email: who.email });
    expect(row(PS_COPY)?.ctx?.projectType).toBe('PS');
    expect(row(PS_COPY)?.ctx?.psTemplateId).toBe('ps-go-by');
    expect(row(PS_COPY)?.ctx?.wetTemplateId).toBeUndefined();
  });

  it('Save As (rename to a new number) with a WET context patch keeps the book\'s division and template', async () => {
    register(PS, 'PS', 'PS|9999997|OMM');
    expect((await save({ documentNumber: PS, ctx: { documentNumber: PS, projectType: 'PS', psTemplateId: 'ps-go-by', docType: 'OMM' }, fields: { s1: 'PS text' } })).status).toBe(200);
    await renameBook({ from: PS, to: PS_COPY, ctxPatch: { ...lastOpenedWet }, email: who.email });
    expect(row(PS_COPY)?.ctx?.projectType).toBe('PS');
    expect(row(PS_COPY)?.ctx?.psTemplateId).toBe('ps-go-by');
    expect(row(PS_COPY)?.ctx?.wetTemplateId).toBeUndefined();
  });
});
