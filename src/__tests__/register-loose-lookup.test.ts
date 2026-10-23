import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({ rows: [] as Record<string, unknown>[], raw: vi.fn() }));

vi.mock('@/lib/prisma', () => ({
  isDatabaseConfigured: () => true,
  prisma: {
    documentRegisterEntry: {
      findUnique: async ({ where }: { where: { documentNumber?: string; id?: string } }) =>
        db.rows.find((r) => (where.id ? r.id === where.id : r.documentNumber === where.documentNumber)) ?? null,
    },
    // Stand-in for the SQL: looseNumberSql("documentNumber") = key, Current first.
    $queryRaw: (strings: TemplateStringsArray, ...values: unknown[]) => {
      db.raw(strings.join('?'), values);
      const key = String(values[values.length - 1]);
      const norm = (s: string) => s.replace(/[\u2010-\u2015\u2212]/g, '-').replace(/\s+/g, ' ').trim().toUpperCase();
      const hits = db.rows
        .filter((r) => norm(String(r.documentNumber)) === key)
        .sort((a, b) => Number(b.status === 'Current') - Number(a.status === 'Current'));
      return Promise.resolve(hits.slice(0, 1).map((r) => ({ id: r.id })));
    },
  },
}));

import { looseNumberKey, PrismaDocumentRegisterRepository } from '@/repositories/implementations/prisma-document-register-repository';

const N = 'MCI-PS-9999997-E2E-OMM-REV0';
function row(id: string, documentNumber: string, status: string) {
  const now = new Date('2026-01-01T00:00:00Z');
  return {
    id, documentNumber, status, baseKey: 'k', projectType: 'PS', projectTypeName: 'PS', projectNumber: '9999997',
    client: '', description: '', category: 'om', docType: 'OMM', docTypeName: 'O&M', revision: '0',
    revisionType: 'review', revisionLabel: 'Rev 0', supersededBy: null, createdBy: 't', createdAt: now, updatedAt: now,
  };
}

beforeEach(() => {
  db.rows = [];
  db.raw.mockReset();
});

describe('register lookup by document number', () => {
  const repo = new PrismaDocumentRegisterRepository();

  it('an exact spelling is found without the loose query', async () => {
    db.rows = [row('a', N, 'Current')];
    expect((await repo.getByDocumentNumber(N))?.id).toBe('a');
    expect(db.raw).not.toHaveBeenCalled();
  });

  it('a lowercase or en-dash spelling finds the row', async () => {
    db.rows = [row('a', N, 'Current')];
    expect((await repo.getByDocumentNumber(N.toLowerCase()))?.status).toBe('Current');
    expect((await repo.getByDocumentNumber(N.replace(/-/g, '\u2013')))?.id).toBe('a');
  });

  it('a stored en-dash row is found from a hyphen spelling, preferring a Current row', async () => {
    db.rows = [row('s', N.replace(/-/g, '\u2014'), 'Superseded'), row('c', N.replace(/-/g, '\u2013'), 'Current')];
    expect((await repo.getByDocumentNumber(N))?.id).toBe('c');
  });

  it('no match is still null', async () => {
    db.rows = [row('a', N, 'Current')];
    expect(await repo.getByDocumentNumber('MCI-PS-9999997-E2E-OMM-REV0.1')).toBeNull();
  });

  it('looseNumberKey folds case and every dash kind', () => {
    expect(looseNumberKey(' mci\u2013ps\u2014x\u2212y ')).toBe('MCI-PS-X-Y');
  });

  it('looseNumberKey collapses every run of white space to one space and trims it', () => {
    expect(looseNumberKey('MCI-PS-1-LIFT   STATION\t2\u00a0 \u3000B-OMM-REV0\n')).toBe('MCI-PS-1-LIFT STATION 2 B-OMM-REV0');
    expect(looseNumberKey('\ufeff mci-ps-1-a  b ')).toBe(looseNumberKey('MCI-PS-1-A B'));
  });
});
