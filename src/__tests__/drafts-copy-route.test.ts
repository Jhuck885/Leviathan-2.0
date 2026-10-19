import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NextRequest } from 'next/server';

type Row = Record<string, unknown> & { id: string; documentNumber: string };
const db = vi.hoisted(() => ({ rows: new Map<string, Row>(), seq: 0 }));

const { omManualDraft } = vi.hoisted(() => {
  const omManualDraft = {
    findUnique: async ({ where }: { where: { documentNumber: string } }) => db.rows.get(where.documentNumber) ?? null,
    findMany: async () => [...db.rows.values()],
    create: async ({ data }: { data: Record<string, unknown> }) => {
      const now = new Date();
      const row = { id: 'r' + ++db.seq, createdAt: now, updatedAt: now, ...data, documentNumber: String(data.documentNumber) } as Row;
      db.rows.set(String(data.documentNumber), row);
      return row;
    },
    upsert: async ({ where, create, update }: { where: { documentNumber: string }; create: Record<string, unknown>; update: Record<string, unknown> }) => {
      const prev = db.rows.get(where.documentNumber);
      if (!prev) return omManualDraft.create({ data: create });
      const row = { ...prev, ...update, updatedAt: new Date() } as Row;
      db.rows.set(where.documentNumber, row);
      return row;
    },
    deleteMany: async ({ where }: { where: { documentNumber: string } }) => ({ count: db.rows.delete(where.documentNumber) ? 1 : 0 }),
  };
  return { omManualDraft };
});

vi.mock('next-auth', () => ({ getServerSession: async () => ({ user: { email: 'writer@motorcontrols.com' } }) }));
vi.mock('@/lib/auth', () => ({ authOptions: {} }));
vi.mock('@/lib/prisma', () => ({
  isDatabaseConfigured: () => true,
  prisma: { omManualDraft, $transaction: async (fn: (tx: unknown) => Promise<unknown>) => fn({ omManualDraft }) },
}));
vi.mock('@/lib/drive-drafts', () => ({
  driveDraftsConfigured: () => false,
  saveDraftToDrive: vi.fn(),
  deleteDraftFromDrive: vi.fn(),
  findDraftFileId: vi.fn(),
  loadDraftFromDrive: vi.fn(),
  listDraftsFromDrive: async () => [],
}));

import { POST } from '@/app/api/drafts/copy/route';

const SRC = 'MCI\u2013TRT-1234567\u2013OLDJOB\u2013WET\u2013OMM\u2013REV0';
const MASTER = 'UNNUMBERED-abcdefghij0123456789';

function seed(n: string, projectType: string) {
  const now = new Date('2026-01-01T00:00:00Z');
  db.rows.set(n, {
    id: 'seed-' + n,
    documentNumber: n,
    templateId: 'plh-goby',
    ctx: { documentNumber: n, projectType, projectNumber: '1234567', client: 'Old Client', description: 'Old Job', wetTemplateId: 'plh-goby', sectionOverrides: { hidden: ['s2_2_1'], titles: {}, numbers: {} } },
    fields: { s1_1: 'Master text' },
    customSections: { 12: [{ id: 'c1', title: 'Custom major' }] },
    mediaMap: { s1: { images: [{ id: 'i1', dataUrl: 'data:image/png;base64,AAAA' }], alerts: [], tables: [] } },
    cover: { projectTitle: 'Old Site', systemSpecs: 'Old specs', numberLineAbove: 'a', numberLineBelow: 'b', bannerTitle: 'TITLE' },
    revisionRows: [{ issue: 'IFR', revision: '0', description: 'Old issue' }],
    status: 'draft',
    createdBy: 'seed@motorcontrols.com',
    updatedBy: 'seed@motorcontrols.com',
    createdAt: now,
    updatedAt: now,
  });
}

const copy = (from: string, to: string) =>
  POST(
    new Request('http://localhost/api/drafts/copy', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, to }),
    }) as unknown as NextRequest
  );

beforeEach(() => {
  db.rows = new Map();
  db.seq = 0;
});

describe('POST /api/drafts/copy', () => {
  it('copies content and resets the old job', async () => {
    seed(SRC, 'TRT');
    const to = 'MCI\u2013TRT-9999997\u2013NEWJOB\u2013WET\u2013OMM\u2013REV0';
    const res = await copy(SRC, to);
    expect(res.status).toBe(200);
    const row = db.rows.get(to)!;
    const ctx = row.ctx as Record<string, unknown>;
    expect(ctx.client).toBe('');
    expect(ctx.description).toBe('');
    expect(ctx.projectNumber).toBe('9999997');
    expect(ctx.projectType).toBe('TRT');
    expect(row.revisionRows).toEqual([]);
    expect((row.cover as Record<string, unknown>).projectTitle).toBe('');
    expect((row.cover as Record<string, unknown>).systemSpecs).toBe('');
    expect(row.fields).toEqual({ s1_1: 'Master text' });
    expect(row.customSections).toEqual({ 12: [{ id: 'c1', title: 'Custom major' }] });
    expect(JSON.stringify(row.mediaMap)).toContain('data:image/png;base64,AAAA');
    expect((ctx.sectionOverrides as { hidden: string[] }).hidden).toEqual(['s2_2_1']);
    // the source is untouched
    expect((db.rows.get(SRC)!.ctx as Record<string, unknown>).client).toBe('Old Client');
  });

  it('refuses a number for another division (TRT book to a PS number) and writes nothing', async () => {
    seed(SRC, 'TRT');
    const before = db.rows.size;
    const res = await copy(SRC, 'MCI\u2013PS-9999997\u2013NEWJOB\u2013WET\u2013OMM\u2013REV0');
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/division PS.*manual is TRT/);
    expect(db.rows.size).toBe(before);
  });

  it('refuses another division for an unnumbered master too (division from its stored type)', async () => {
    seed(MASTER, 'TRT');
    const res = await copy(MASTER, 'MCI\u2013PS-9999997\u2013NEWJOB\u2013WET\u2013OMM\u2013REV0');
    expect(res.status).toBe(400);
    expect(db.rows.size).toBe(1);
  });

  it('copies an unnumbered TRT master to a TRT number', async () => {
    seed(MASTER, 'TRT');
    const to = 'MCI\u2013TRT-9999997\u2013NEWJOB\u2013WET\u2013OMM\u2013REV0';
    expect((await copy(MASTER, to)).status).toBe(200);
    expect((db.rows.get(to)!.ctx as Record<string, unknown>).client).toBe('');
  });

  it('refuses when the loaded book is stored under another number, and writes nothing', async () => {
    seed(SRC, 'TRT');
    // A loose lookup handed back a different book than the one the caller named.
    db.rows.set(SRC, { ...db.rows.get(SRC)!, documentNumber: 'MCI\u2013TRT-7654321\u2013OTHER\u2013WET\u2013OMM\u2013REV0' });
    const res = await copy(SRC, 'MCI\u2013TRT-9999997\u2013NEWJOB\u2013WET\u2013OMM\u2013REV0');
    expect(res.status).toBe(400);
    expect(db.rows.size).toBe(1);
  });

  it('refuses an unnumbered master with no valid division, and writes nothing', async () => {
    seed(MASTER, '');
    const res = await copy(MASTER, 'MCI\u2013TRT-9999997\u2013NEWJOB\u2013WET\u2013OMM\u2013REV0');
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/no division/);
    expect(db.rows.size).toBe(1);
  });

  it('a PCN book cannot be copied, to an MCI number or another PCN number', async () => {
    const PCN = 'PCN-1234567';
    seed(PCN, 'TRT');
    expect((await copy(PCN, 'MCI\u2013TRT-9999997\u2013NEWJOB\u2013WET\u2013OMM\u2013REV0')).status).toBe(400);
    expect((await copy(PCN, 'PCN-9999997')).status).toBe(400);
    expect(db.rows.size).toBe(1);
  });

  it('still refuses a PCN number', async () => {
    seed(SRC, 'TRT');
    const res = await copy(SRC, 'PCN-9999997');
    expect(res.status).toBe(400);
    expect(db.rows.size).toBe(1);
  });
});
