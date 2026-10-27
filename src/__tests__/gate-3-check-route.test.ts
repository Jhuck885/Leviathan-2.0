// Check reads the stored book, and only when the page's save is the stored one (gate step 3).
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

const who = vi.hoisted(() => ({ email: 'writer@motorcontrols.com' as string | null }));
vi.mock('next-auth', () => ({ getServerSession: async () => (who.email ? { user: { email: who.email } } : null) }));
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
import { GET as CHECK } from '@/app/api/drafts/check/route';
import { SAVE_FIRST_CODE } from '@/lib/om-issue-check';

const N = `MCI\u2013TRT-9999997\u2013E2E GATE3\u2013PLANT\u2013OMM\u2013REV0.1`;
const BASE = 'TRT|9999997|OMM';
const ctx = { documentNumber: N, projectType: 'TRT', client: 'Acme Water', description: 'RO plant', projectNumber: '9999997' };
const cover = { bannerTitle: 'OPERATIONS & MAINTENANCE MANUAL' };

const save = async (fields: Record<string, string>, c: Record<string, unknown> = ctx) => {
  const res = await SAVE(new Request('http://localhost/api/drafts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ documentNumber: N, ctx: c, fields, cover, customSections: {}, mediaMap: {}, sectionOverrides: {} }),
  }) as unknown as NextRequest);
  expect(res.status).toBe(200);
  return (await res.json()) as { savedAt?: string };
};
const check = (q: Record<string, string>) =>
  CHECK(new Request('http://localhost/api/drafts/check?' + new URLSearchParams(q).toString()) as unknown as NextRequest);

beforeEach(() => {
  db.rows = new Map();
  db.seq = 0;
  reg.entries = [{ id: 'e1', documentNumber: N, baseKey: BASE, revision: '0.1', status: 'Current', supersededBy: null }];
  reg.seq = 1;
  reg.down = false;
  who.email = 'writer@motorcontrols.com';
});

describe('GET /api/drafts/check', () => {
  it('Save Draft returns the stored copy\'s stamp', async () => {
    const { savedAt } = await save({ s1: 'ok' });
    expect(savedAt).toBeTruthy();
    expect(Date.parse(String(savedAt))).toBe(new Date(db.rows.get(N)!.updatedAt as Date).getTime());
  });

  it('checks the stored copy when the page holds that save', async () => {
    const { savedAt } = await save({ s1: 'Rated XX gpm' });
    const res = await check({ n: N, savedAt: String(savedAt) });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(false);
    expect(body.findings).toEqual([expect.objectContaining({ kind: 'placeholder', token: 'XX' })]);

    const again = await save({ s1: 'Rated 120 gpm' });
    const pass = await (await check({ n: N, savedAt: String(again.savedAt) })).json();
    expect(pass).toMatchObject({ ok: true, findings: [] });
  });

  it('refuses (409, Save Draft first) when the page save is not the stored one, or is missing', async () => {
    const first = await save({ s1: 'Rated 120 gpm' });
    await new Promise((r) => setTimeout(r, 5));
    await save({ s1: 'Rated XX gpm' });
    for (const q of [{ n: N, savedAt: String(first.savedAt) }, { n: N }] as Record<string, string>[]) {
      const res = await check(q);
      expect(res.status).toBe(409);
      const body = await res.json();
      expect(body.code).toBe(SAVE_FIRST_CODE);
      expect(body.error).toMatch(/Save Draft first/);
      expect(body.findings).toBeUndefined();
    }
  });

  it('404 when nothing is stored for the number', async () => {
    const res = await check({ n: N, savedAt: new Date().toISOString() });
    expect(res.status).toBe(404);
    expect((await res.json()).error).toMatch(/Save Draft first/);
  });

  it.each(['UNNUMBERED-abcdefghij0123456789', 'TEMPLATE::x', ''])('400 for %j', async (n) => {
    expect((await check({ n, savedAt: 'x' })).status).toBe(400);
  });

  it('401 when signed out', async () => {
    who.email = null;
    expect((await check({ n: N, savedAt: 'x' })).status).toBe(401);
  });

  it('does not change the stored book', async () => {
    const { savedAt } = await save({ s1: 'Rated XX gpm' });
    const before = JSON.stringify(db.rows.get(N));
    await check({ n: N, savedAt: String(savedAt) });
    expect(JSON.stringify(db.rows.get(N))).toBe(before);
  });
});
