/**
 * POST /api/drafts: twin case-only rows must 409 (bookMatchAmbiguousResponse), not 500.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NextRequest } from 'next/server';

type Row = Record<string, unknown> & { id: string; documentNumber: string };

const db = vi.hoisted(() => ({
  rows: new Map<string, Row>(),
  seq: 0,
}));

const { omManualDraft } = vi.hoisted(() => {
  const omManualDraft = {
    findUnique: async ({ where }: { where: { documentNumber: string } }) =>
      db.rows.get(where.documentNumber) ?? null,
    create: async ({ data }: { data: Record<string, unknown> }) => {
      const n = String(data.documentNumber);
      const now = new Date();
      const row = { id: 'r' + ++db.seq, createdAt: now, updatedAt: now, ...data, documentNumber: n } as Row;
      db.rows.set(n, row);
      return row;
    },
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
      if (!prev) return omManualDraft.create({ data: create });
      const row = { ...prev, ...update, updatedAt: new Date() } as Row;
      db.rows.set(where.documentNumber, row);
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
  return { omManualDraft };
});

vi.mock('next-auth', () => ({ getServerSession: async () => ({ user: { email: 'writer@motorcontrols.com' } }) }));
vi.mock('@/lib/auth', () => ({ authOptions: {} }));
vi.mock('@/lib/prisma', () => ({
  isDatabaseConfigured: () => true,
  prisma: {
    omManualDraft,
    $transaction: async (fn: (tx: { omManualDraft: typeof omManualDraft }) => Promise<unknown>) =>
      fn({ omManualDraft }),
    $queryRaw: async (_strings: TemplateStringsArray, ...values: unknown[]) => {
      const key = String(values[values.length - 1] || '');
      const norm = (s: string) => s.replace(/[\u2010-\u2015\u2212-]/g, '-').toUpperCase();
      const hits = [...db.rows.values()]
        .filter((r) => norm(String(r.documentNumber)) === key)
        .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
      return hits.map((r) => ({ documentNumber: r.documentNumber, id: r.id }));
    },
  },
}));
vi.mock('@/lib/drive-drafts', () => ({
  driveDraftsConfigured: () => false,
  saveDraftToDrive: vi.fn(),
  deleteDraftFromDrive: vi.fn(),
  findDraftFileId: vi.fn(),
  loadDraftFromDrive: vi.fn(),
  listDraftsFromDrive: async () => [],
}));
vi.mock('@/repositories/implementations/prisma-document-register-repository', () => ({
  getPrismaDocumentRegisterRepository: () => ({
    getByDocumentNumber: async () => null,
    getCurrentByBaseKey: async () => null,
    add: async () => {
      throw new Error('register add should not run on ambiguous refuse');
    },
    remove: async () => {},
  }),
}));

import { POST } from '@/app/api/drafts/route';

function seed(n: string, marker: string, at: string) {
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
    createdBy: 'writer@motorcontrols.com',
    updatedBy: 'writer@motorcontrols.com',
    createdAt: new Date(at),
    updatedAt: new Date(at),
  });
}

describe('POST /api/drafts ambiguous twins', () => {
  beforeEach(() => {
    db.rows.clear();
    db.seq = 0;
  });

  it('twin case-only rows: save returns 409, not 500; nothing written', async () => {
    const STORED = 'FloBoy-Cortex-OMM-REV0.1';
    const TWIN = 'FloBoy-CORTEX-OMM-REV0.1';
    const ASKED = 'FLOBOY-CORTEX-OMM-REV0.1';
    seed(STORED, 'a', '2026-01-01T00:00:00Z');
    seed(TWIN, 'b', '2026-01-02T00:00:00Z');
    const before = new Map([...db.rows.entries()].map(([k, v]) => [k, { ...v, fields: { ...(v.fields as object) } }]));

    const res = await POST(
      new Request('http://localhost/api/drafts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          documentNumber: ASKED,
          ctx: { documentNumber: ASKED, projectType: 'PS' },
          fields: { marker: 'should-not-land' },
          customSections: {},
          mediaMap: {},
          cover: {},
          revisionRows: [],
          status: 'draft',
        }),
      }) as unknown as NextRequest
    );

    expect(res.status).toBe(409);
    expect(res.status).not.toBe(500);
    const body = await res.json();
    expect(body.error).toMatch(/more than one saved book matches/i);
    expect(db.rows.size).toBe(2);
    expect(db.rows.get(STORED)?.fields).toEqual(before.get(STORED)?.fields);
    expect(db.rows.get(TWIN)?.fields).toEqual(before.get(TWIN)?.fields);
    expect(db.rows.has(ASKED)).toBe(false);
  });

  it('owner-equivalent: lowercase spelling of a numbered book saves under the stored number; no twin row', async () => {
    const STORED = 'MCI-PS-9999997-E2E-OMM-REV0.1';
    seed(STORED, 'before', '2026-01-01T00:00:00Z');
    // Numbered books need a register row for requireRegisterRow; mock returns null so we seed as
    // already stored (storedBook short-circuits the unregistered gate).
    const before = db.rows.size;
    const asked = STORED.toLowerCase();
    const res = await POST(
      new Request('http://localhost/api/drafts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          documentNumber: asked,
          ctx: { documentNumber: asked, projectType: 'PS' },
          fields: { marker: 'after' },
          customSections: {},
          mediaMap: {},
          cover: {},
          revisionRows: [],
          status: 'draft',
        }),
      }) as unknown as NextRequest
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.documentNumber).toBe(STORED);
    expect(body.draft?.documentNumber).toBe(STORED);
    expect(db.rows.has(STORED)).toBe(true);
    expect(db.rows.has(asked)).toBe(false);
    expect(db.rows.size).toBe(before);
    expect((db.rows.get(STORED)?.fields as { marker?: string }).marker).toBe('after');
  });
});
