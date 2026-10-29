/**
 * getFull matches a book ignoring case / dash kind (same as the register), so a caps rename
 * (FLOBOY-CORTEX…) still opens a mixed-case stored row instead of 404. Twin loose hits refuse
 * (BookMatchAmbiguousError) the way DELETE already does.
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
      // No LIMIT: the repository refuses when more than one row matches.
      return hits.map((r) => ({ documentNumber: r.documentNumber, id: r.id }));
    },
  },
}));

import {
  BookMatchAmbiguousError,
  PrismaOmManualRepository,
} from '@/repositories/implementations/prisma-om-manual-repository';

const STORED = 'FloBoy-Cortex-OMM-REV0.1';
const ASKED = 'FLOBOY-CORTEX-OMM-REV0.1';
const TWIN = 'FloBoy-CORTEX-OMM-REV0.1';

function row(documentNumber: string, id: string, updatedAt: string) {
  const now = new Date(updatedAt);
  return {
    id,
    documentNumber,
    templateId: 't',
    ctx: {},
    fields: { marker: id },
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
    db.rows.set(STORED, row(STORED, 'd1', '2026-10-29T12:00:00Z'));
    const got = await repo.getFull(STORED);
    expect(got?.documentNumber).toBe(STORED);
    expect(db.raw).not.toHaveBeenCalled();
  });

  it('ALL-CAPS ask finds the mixed-case stored book', async () => {
    db.rows.set(STORED, row(STORED, 'd1', '2026-10-29T12:00:00Z'));
    const got = await repo.getFull(ASKED);
    expect(got?.documentNumber).toBe(STORED);
    expect(got?.fields).toEqual({ marker: 'd1' });
  });

  it('no loose match is still null', async () => {
    db.rows.set(STORED, row(STORED, 'd1', '2026-10-29T12:00:00Z'));
    expect(await repo.getFull('FLOBOY-CORTEX-OMM-REV0.2')).toBeNull();
  });

  it('twin case-only rows refuse (BookMatchAmbiguousError)', async () => {
    db.rows.set(STORED, row(STORED, 'd1', '2026-10-29T12:00:00Z'));
    db.rows.set(TWIN, row(TWIN, 'd2', '2026-10-29T13:00:00Z'));
    await expect(repo.getFull(ASKED)).rejects.toBeInstanceOf(BookMatchAmbiguousError);
    await expect(repo.findStoredNumber(ASKED)).rejects.toBeInstanceOf(BookMatchAmbiguousError);
  });

  it('different revision stays a miss, not a twin with REV0.1', async () => {
    db.rows.set(STORED, row(STORED, 'd1', '2026-10-29T12:00:00Z'));
    db.rows.set('FLOBOY-CORTEX-OMM-REV0.2', row('FLOBOY-CORTEX-OMM-REV0.2', 'd2', '2026-10-29T13:00:00Z'));
    expect(await repo.getFull('FLOBOY-CORTEX-OMM-REV0.2')).toMatchObject({
      documentNumber: 'FLOBOY-CORTEX-OMM-REV0.2',
    });
    expect(await repo.getFull(ASKED)).toMatchObject({ documentNumber: STORED });
  });

  it('different brand stays a miss', async () => {
    db.rows.set(STORED, row(STORED, 'd1', '2026-10-29T12:00:00Z'));
    db.rows.set('WET-CORTEX-OMM-REV0.1', row('WET-CORTEX-OMM-REV0.1', 'd2', '2026-10-29T13:00:00Z'));
    expect(await repo.getFull(ASKED)).toMatchObject({ documentNumber: STORED });
    expect(await repo.getFull('WET-CORTEX-OMM-REV0.1')).toMatchObject({
      documentNumber: 'WET-CORTEX-OMM-REV0.1',
    });
  });
});
