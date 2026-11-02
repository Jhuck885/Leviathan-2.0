// Server allowlist for ctx.bodyFontSize on Save Draft (and shared saveBook write path).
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
import { BODY_FONT_SIZE_MESSAGE } from '@/lib/om-body-typo';

const NUM = 'MCI\u2013TRT-9999997\u2013E2E BODYFONT\u2013PLANT\u2013OMM\u2013REV0.1';
const BASE = 'TRT|9999997|OMM';

const post = (body: unknown) =>
  SAVE(
    new Request('http://localhost/api/drafts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }) as unknown as NextRequest
  );

const stored = () => db.rows.get(NUM) as (Row & { ctx?: Record<string, unknown> }) | undefined;

beforeEach(() => {
  db.rows = new Map();
  db.seq = 0;
  reg.entries = [];
  reg.seq = 0;
  reg.down = false;
  who.email = 'writer@motorcontrols.com';
  reg.entries.push({
    id: 'e1',
    documentNumber: NUM,
    baseKey: BASE,
    revision: '0.1',
    status: 'Current',
    supersededBy: null,
  });
});

describe('POST /api/drafts bodyFontSize allowlist', () => {
  it('absent bodyFontSize saves (default) and does not store the field', async () => {
    const res = await post({
      documentNumber: NUM,
      ctx: { documentNumber: NUM, projectType: 'TRT' },
      fields: { marker: 'absent' },
    });
    expect(res.status).toBe(200);
    expect(stored()?.ctx?.bodyFontSize).toBeUndefined();
  });

  it('valid non-default bodyFontSize is stored', async () => {
    const res = await post({
      documentNumber: NUM,
      ctx: { documentNumber: NUM, projectType: 'TRT', bodyFontSize: 14 },
      fields: { marker: 'valid' },
    });
    expect(res.status).toBe(200);
    expect(stored()?.ctx?.bodyFontSize).toBe(14);
  });

  it('default 13 is accepted and omitted from stored ctx', async () => {
    const res = await post({
      documentNumber: NUM,
      ctx: { documentNumber: NUM, projectType: 'TRT', bodyFontSize: 13 },
      fields: { marker: 'default' },
    });
    expect(res.status).toBe(200);
    expect(stored()?.ctx?.bodyFontSize).toBeUndefined();
  });

  it('invalid bodyFontSize is refused with 400 and a plain message; nothing stored', async () => {
    const res = await post({
      documentNumber: NUM,
      ctx: { documentNumber: NUM, projectType: 'TRT', bodyFontSize: 999 },
      fields: { marker: 'bad' },
    });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: BODY_FONT_SIZE_MESSAGE });
    expect(stored()).toBeUndefined();
  });
});
