import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NextRequest } from 'next/server';

// One in-memory database for both tables, so the revise route runs with the real register repository.
const { db, books, entry, queryRaw, omManualDraft } = vi.hoisted(() => {
  type Rec = Record<string, unknown> & { id: string; documentNumber: string };
  const db = { reg: [] as Rec[], seq: 0 };
  const books = new Map<string, Rec>();
  const fold = (s: string) => s.replace(/[\u2010-\u2015\u2212]/g, '-').toUpperCase();
  const matches = (r: Rec, where: Record<string, unknown>) => Object.entries(where).every(([k, v]) => r[k] === v);
  const entry = {
    findUnique: async ({ where }: { where: Record<string, unknown> }) => db.reg.find((r) => matches(r, where)) ?? null,
    findFirst: async ({ where }: { where: Record<string, unknown> }) => db.reg.find((r) => matches(r, where)) ?? null,
    updateMany: async ({ where, data }: { where: Record<string, unknown>; data: Record<string, unknown> }) => {
      let count = 0;
      db.reg = db.reg.map((r) => (matches(r, where) ? (count++, { ...r, ...data, updatedAt: new Date() }) : r));
      return { count };
    },
    create: async ({ data }: { data: Record<string, unknown> }) => {
      const now = new Date();
      const row = { id: 'r' + ++db.seq, createdAt: now, updatedAt: now, supersededBy: null, ...data } as unknown as Rec;
      db.reg.push(row);
      return row;
    },
  };
  const queryRaw = async (strings: TemplateStringsArray, ...values: unknown[]) => {
    const key = String(values[2]);
    if (strings.join('').includes('"OmManualDraft"')) {
      const hit = [...books.keys()].find((n) => fold(n) === key);
      return hit ? [{ documentNumber: hit }] : [];
    }
    return db.reg
      .filter((r) => fold(r.documentNumber) === key)
      .sort((a, b) => Number(b.status === 'Current') - Number(a.status === 'Current'))
      .map((r) => ({ id: r.id, documentNumber: r.documentNumber, status: r.status }));
  };
  const omManualDraft = {
    findUnique: async ({ where }: { where: { documentNumber: string } }) => books.get(where.documentNumber) ?? null,
    upsert: async ({ where, create, update }: { where: { documentNumber: string }; create: Record<string, unknown>; update: Record<string, unknown> }) => {
      const prev = books.get(where.documentNumber);
      const now = new Date();
      const row = { id: 'b' + where.documentNumber, createdAt: now, ...(prev || create), ...(prev ? update : {}), updatedAt: now, documentNumber: where.documentNumber };
      books.set(where.documentNumber, row as unknown as Rec);
      return row;
    },
    deleteMany: async ({ where }: { where: { documentNumber: string } }) => ({ count: books.delete(where.documentNumber) ? 1 : 0 }),
  };
  return { db, books, entry, queryRaw, omManualDraft };
});

vi.mock('next-auth', () => ({ getServerSession: async () => ({ user: { email: 'writer@motorcontrols.com' } }) }));
vi.mock('@/lib/auth', () => ({ authOptions: {} }));
vi.mock('@/lib/drive-drafts', () => ({
  driveDraftsConfigured: () => false,
  saveDraftToDrive: vi.fn(),
  deleteDraftFromDrive: vi.fn(),
  findDraftFileId: vi.fn(),
  loadDraftFromDrive: vi.fn(),
  listDraftsFromDrive: async () => [],
}));
vi.mock('@/lib/prisma', () => ({
  isDatabaseConfigured: () => true,
  prisma: {
    omManualDraft,
    documentRegisterEntry: entry,
    $queryRaw: queryRaw,
    $transaction: async (fn: (tx: unknown) => Promise<unknown>) => {
      const snapshot = db.reg.map((r) => ({ ...r }));
      try {
        return await fn({ omManualDraft, documentRegisterEntry: entry, $queryRaw: queryRaw });
      } catch (err) {
        db.reg = snapshot;
        throw err;
      }
    },
  },
}));

import { POST as REVISE } from '@/app/api/drafts/revise/route';

const U = 'MCI-PS-9999997-RGX-OMM-REV0';
const U1 = 'MCI-PS-9999997-RGX-OMM-REV0.1';
const L = U.toLowerCase();

function saveBookRow(n: string) {
  const now = new Date('2026-01-01T00:00:00Z');
  books.set(n, {
    id: 'b' + n, documentNumber: n, templateId: 'ps-go-by', ctx: { documentNumber: n, projectType: 'PS' },
    fields: { marker: 'rgx' }, customSections: {}, mediaMap: {}, cover: {}, revisionRows: [], status: 'draft',
    createdBy: 't', updatedBy: 't', createdAt: now, updatedAt: now,
  });
}
function registerRow(n: string, status: string) {
  const now = new Date('2026-01-01T00:00:00Z');
  db.reg.push({
    id: 'seed-' + n, documentNumber: n, status, baseKey: 'PS|9999997|OMM', projectType: 'PS', projectTypeName: 'PS',
    projectNumber: '9999997', client: '', description: '', category: 'om', docType: 'OMM', docTypeName: 'O&M',
    revision: '0', revisionType: 'review', revisionLabel: 'Rev 0', supersededBy: null, createdBy: 't', createdAt: now, updatedAt: now,
  });
}
const revise = (from: string) =>
  REVISE(
    new Request('http://localhost/api/drafts/revise', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, revision: '0.1', ctx: {} }),
    }) as unknown as NextRequest
  );

beforeEach(() => {
  db.reg = [];
  db.seq = 0;
  books.clear();
});

describe('revise builds the new number from the stored spelling', () => {
  it('a lower-case request on an upper-case register row creates the upper-case number, one Current', async () => {
    saveBookRow(L);
    registerRow(U, 'Current');
    const res = await revise(L);
    expect(res.status).toBe(200);
    expect((await res.json()).to).toBe(U1);
    expect(db.reg.filter((r) => r.status === 'Current').map((r) => r.documentNumber)).toEqual([U1]);
    expect(db.reg.map((r) => [r.documentNumber, r.status])).toEqual([
      [U, 'Superseded'],
      [U1, 'Current'],
    ]);
    expect(books.has(U1)).toBe(true);
    expect([...books.keys()].some((n) => n !== n.toUpperCase() && n !== L)).toBe(false);
  });

  it('an exact request behaves as before', async () => {
    saveBookRow(U);
    registerRow(U, 'Current');
    const res = await revise(U);
    expect(res.status).toBe(200);
    expect((await res.json()).to).toBe(U1);
    expect(db.reg.filter((r) => r.status === 'Current').map((r) => r.documentNumber)).toEqual([U1]);
  });
});

const FB_LEGACY = 'FB-CTX-OMM-REV0.1';
const FB_NEXT = 'FLOBOY-CORTEX-OMM-REV0.2';

function saveFbBook(n: string) {
  const now = new Date('2026-01-01T00:00:00Z');
  books.set(n, {
    id: 'b' + n, documentNumber: n, templateId: 'fb-omm', ctx: { documentNumber: n, projectType: 'FB' },
    fields: {}, customSections: {}, mediaMap: {}, cover: {}, revisionRows: [], status: 'draft',
    createdBy: 't', updatedBy: 't', createdAt: now, updatedAt: now,
  });
}
function registerFb(n: string, status: string, revision: string) {
  const now = new Date('2026-01-01T00:00:00Z');
  db.reg.push({
    id: 'seed-' + n, documentNumber: n, status, baseKey: 'FB|Cortex|OMM', projectType: 'FB', projectTypeName: 'FB',
    projectNumber: 'Cortex', client: '', description: '', category: 'om', docType: 'OMM', docTypeName: 'O&M',
    revision, revisionType: 'review', revisionLabel: 'Rev ' + revision, supersededBy: null, createdBy: 't', createdAt: now, updatedAt: now,
  });
}
const reviseFb = (from: string, revision = '0.2') =>
  REVISE(
    new Request('http://localhost/api/drafts/revise', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, revision, ctx: {} }),
    }) as unknown as NextRequest
  );

describe('revise migrates legacy FB-CTX Current → FLOBOY-CORTEX', () => {
  it('Change Number → Revise on FB-CTX-OMM-REV0.1 Current emits FLOBOY-CORTEX-OMM-REV0.2', async () => {
    saveFbBook(FB_LEGACY);
    registerFb(FB_LEGACY, 'Current', '0.1');
    const res = await reviseFb(FB_LEGACY, '0.2');
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.to).toBe(FB_NEXT);
    expect(db.reg.filter((r) => r.status === 'Current').map((r) => r.documentNumber)).toEqual([FB_NEXT]);
    expect(db.reg.map((r) => [r.documentNumber, r.status])).toEqual([
      [FB_LEGACY, 'Superseded'],
      [FB_NEXT, 'Current'],
    ]);
    expect(books.has(FB_NEXT)).toBe(true);
  });
});
