/**
 * Server save guard: a save that would change a stored book's template identity (division, kind,
 * template ids, blank) is refused with 409 before anything is written, unless it names the identity
 * it changes (Blank Doc's Save Draft). Same-number renames never take identity from their patch.
 * Covers every save path, since AutoSave, Save Draft, the Leave dialog and the sync on open all post
 * to /api/drafts.
 */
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
    getByDocumentNumber: async (n: string) => {
      if (reg.down) throw new Error('register down');
      return reg.entries.find((e) => e.documentNumber === n) ?? null;
    },
    getCurrentByBaseKey: async (k: string) =>
      reg.entries.find((e) => e.baseKey === k && e.status === 'Current') ?? null,
    issueNextRevision: async () => {
      throw new Error('not used');
    },
  }),
}));

import { POST as SAVE } from '@/app/api/drafts/route';
import { renameBook } from '@/lib/draft-cabinet';
import { OWNER_EMAIL } from '@/lib/owner';
import { BOOK_IDENTITY_CODE, IDENTITY_CHANGE_KEY, bookIdentity, identitySignature } from '@/lib/om-book-identity';

const TRT = 'MCI\u2013TRT-9999997\u2013E2E IDENTITY\u2013PLANT\u2013OMM\u2013REV0.1';
const PS = 'MCI\u2013PS-9999997\u2013E2E IDENTITY\u2013PLANT\u2013OMM\u2013REV0.1';

const post = (body: unknown) =>
  SAVE(
    new Request('http://localhost/api/drafts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }) as unknown as NextRequest
  );

const row = (n: string) => db.rows.get(n) as (Row & { ctx?: Record<string, unknown>; fields?: Record<string, string> }) | undefined;
const snap = (n: string) => JSON.stringify(row(n));

function register(n: string, base: string) {
  reg.entries.push({ id: 'e' + ++reg.seq, documentNumber: n, baseKey: base, revision: '0.1', status: 'Current', supersededBy: null });
}

const trtCtx = { documentNumber: TRT, projectType: 'TRT', wetTemplateId: 'plh-goby', docType: 'OMM', client: 'Test Client' };
const psCtx = { documentNumber: PS, projectType: 'PS', psTemplateId: 'ps-go-by', docType: 'OMM', client: 'Test Client' };

beforeEach(async () => {
  db.rows = new Map();
  db.seq = 0;
  reg.entries = [];
  reg.seq = 0;
  reg.down = false;
  who.email = 'writer@motorcontrols.com';
  register(TRT, 'TRT|9999997|OMM');
  register(PS, 'PS|9999997|OMM');
  expect((await post({ documentNumber: TRT, ctx: trtCtx, fields: { s1: 'Saved TRT' } })).status).toBe(200);
  expect((await post({ documentNumber: PS, ctx: psCtx, fields: { s1: 'Saved PS', s4_1: 'PS-only text' } })).status).toBe(200);
});

describe('POST /api/drafts: the stored book keeps its template identity', () => {
  it('a normal save with the same identity is stored', async () => {
    const res = await post({ documentNumber: PS, ctx: { ...psCtx, client: 'Edited' }, fields: { s1: 'Edited PS' } });
    expect(res.status).toBe(200);
    expect(row(PS)?.fields?.s1).toBe('Edited PS');
  });

  it('a save under another template of the same division is refused (409) and the row is unchanged', async () => {
    const before = snap(TRT);
    const res = await post({ documentNumber: TRT, ctx: { ...trtCtx, wetTemplateId: 'ro-template' }, fields: { s1: 'RO stock' } });
    expect(res.status).toBe(409);
    const data = await res.json();
    expect(data.code).toBe(BOOK_IDENTITY_CODE);
    expect(data.error).toMatch(/template/);
    expect(data.stored.wetTemplateId).toBe('plh-goby');
    expect(snap(TRT)).toBe(before);
  });

  it('a save that would drop stored PS text for another template is refused, with or without other changes', async () => {
    const before = snap(PS);
    for (const ctx of [
      { ...psCtx, psTemplateId: 'ps-housing-unit' },
      { ...psCtx, psTemplateId: 'blank', blankDocument: true },
      { ...psCtx, psTemplateId: 'ps-wtp' },
    ]) {
      const res = await post({ documentNumber: PS, ctx, fields: { s1: 'Other stock' } });
      expect(res.status).toBe(409);
    }
    expect(snap(PS)).toBe(before);
    expect(row(PS)?.fields?.s4_1).toBe('PS-only text');
  });

  it('a wrong or stale identity-change token is refused too', async () => {
    const before = snap(PS);
    const res = await post({
      documentNumber: PS,
      ctx: { ...psCtx, psTemplateId: 'blank', blankDocument: true },
      fields: { s1: '' },
      [IDENTITY_CHANGE_KEY]: identitySignature(bookIdentity({ projectType: 'PS', psTemplateId: 'ps-wtp' }, PS)),
    });
    expect(res.status).toBe(409);
    expect(snap(PS)).toBe(before);
  });

  it('Blank Doc: the save naming the stored identity changes it, and the token is not stored', async () => {
    const res = await post({
      documentNumber: PS,
      ctx: { ...psCtx, psTemplateId: 'blank', blankDocument: true },
      fields: { s1: '' },
      [IDENTITY_CHANGE_KEY]: identitySignature(bookIdentity(psCtx, PS)),
    });
    expect(res.status).toBe(200);
    expect(row(PS)?.ctx?.psTemplateId).toBe('blank');
    expect(JSON.stringify(row(PS))).not.toContain(IDENTITY_CHANGE_KEY);
  });

  it('a new book (no stored row) is stored with the identity it was made with', async () => {
    const NEW = 'MCI\u2013TRT-9999997\u2013E2E NEWBOOK\u2013PLANT\u2013OMM\u2013REV0.1';
    register(NEW, 'TRT|9999997|OMM|NEW');
    const res = await post({ documentNumber: NEW, ctx: { ...trtCtx, documentNumber: NEW, wetTemplateId: 'ro-template' }, fields: { s1: 'x' } });
    expect(res.status).toBe(200);
    expect(row(NEW)?.ctx?.wetTemplateId).toBe('ro-template');
  });

  it('a same-number rename never takes the template from its patch', async () => {
    await renameBook({ from: PS, to: PS, ctxPatch: { client: 'Renamed client', psTemplateId: 'blank', projectType: 'TRT', wetTemplateId: 'plh-goby' }, email: who.email });
    expect(row(PS)?.ctx?.client).toBe('Renamed client');
    expect(row(PS)?.ctx?.psTemplateId).toBe('ps-go-by');
    expect(row(PS)?.ctx?.projectType).toBe('PS');
    expect(row(PS)?.ctx?.wetTemplateId).toBeUndefined();
  });
  it('a book with no division in its number cannot be turned into another division (the stale WET context case)', async () => {
    const KEY = 'UNNUMBERED-identityguardfixture0001';
    who.email = OWNER_EMAIL;
    const ps = { documentNumber: KEY, projectType: 'PS', psTemplateId: 'ps-go-by', docType: 'OMM', client: 'Test Client' };
    // Stored as the book was before the bad save (a Working book has no register row).
    const seed = row(PS)!;
    db.rows.set(KEY, { ...seed, id: 'r-key', documentNumber: KEY, ctx: { ...ps, manualStatus: 'Working' }, fields: { s1_3_3: 'Operation body', s4_1: 'PS-only text' } });
    expect((await post({ documentNumber: KEY, ctx: ps, fields: { s1_3_3: 'Operation body', s4_1: 'PS-only text' } })).status).toBe(200);
    const before = snap(KEY);
    const staleWet = { documentNumber: KEY, projectType: 'TRT', wetTemplateId: 'plh-goby', docType: 'OMM', client: '' };
    const res = await post({ documentNumber: KEY, ctx: staleWet, fields: { s1_3_3: 'Operation body', s6_1: 'WET stock' } });
    expect(res.status).toBe(409);
    expect((await res.json()).incoming.projectType).toBe('TRT');
    expect(snap(KEY)).toBe(before);
  });
});
