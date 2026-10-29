/**
 * getFull matches a book ignoring case / dash kind (same as the register), so a caps rename
 * (FLOBOY-CORTEX…) still opens a mixed-case stored row instead of 404.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({
  rows: new Map<string, Record<string, unknown>>(),
  raw: vi.fn(),
}));

vi.mock('@/lib/prisma', () => ({
  isDatabaseConfigured: () => true,
  prisma: {
    omManualDraft: {
      findUnique: async ({ where }: { where: { documentNumber: string } }) =>
        db.rows.get(where.documentNumber) ?? null,
    },
    $queryRaw: async (strings: TemplateStringsArray, ...values: unknown[]) => {
      db.raw(strings.join('?'), values);
      // findStoredNumber: key is the last string value (after LOOSE_DASHES, LOOSE_HYPHENS).
      const key = String(values[values.length - 1] || '');
      const norm = (s: string) => s.replace(/[\u2010-\u2015\u2212-]/g, '-').toUpperCase();
      const hits = [...db.rows.values()]
        .filter((r) => norm(String(r.documentNumber)) === key)
        .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
      return hits.slice(0, 1).map((r) => ({ documentNumber: r.documentNumber, id: r.id }));
    },
  },
}));

import { PrismaOmManualRepository } from '@/repositories/implementations/prisma-om-manual-repository';

const STORED = 'FloBoy-Cortex-OMM-REV0.1';
const ASKED = 'FLOBOY-CORTEX-OMM-REV0.1';

function row(documentNumber: string) {
  const now = new Date('2026-10-29T12:00:00Z');
  return {
    id: 'd1',
    documentNumber,
    templateId: 't',
    ctx: {},
    fields: { marker: 'ok' },
    customSections: {},
    mediaMap: {},
    cover: {},
    revisionRows: [],
    status: 'draft',
    createdBy: 't',
    updatedBy: 't',
    createdAt: now,
    updatedAt: now,
  };
}

beforeEach(() => {
  db.rows = new Map();
  db.raw.mockReset();
});

describe('getFull loose match (caps rename)', () => {
  const repo = new PrismaOmManualRepository();

  it('exact spelling still wins without the loose query', async () => {
    db.rows.set(STORED, row(STORED));
    const got = await repo.getFull(STORED);
    expect(got?.documentNumber).toBe(STORED);
    expect(db.raw).not.toHaveBeenCalled();
  });

  it('ALL-CAPS ask finds the mixed-case stored book', async () => {
    db.rows.set(STORED, row(STORED));
    const got = await repo.getFull(ASKED);
    expect(got?.documentNumber).toBe(STORED);
    expect(got?.fields).toEqual({ marker: 'ok' });
  });

  it('no loose match is still null', async () => {
    db.rows.set(STORED, row(STORED));
    expect(await repo.getFull('FLOBOY-CORTEX-OMM-REV0.2')).toBeNull();
  });
});
