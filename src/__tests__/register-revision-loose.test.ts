import { beforeEach, describe, expect, it, vi } from 'vitest';

const { db, entry, queryRaw } = vi.hoisted(() => {
const db = { rows: [] as (Record<string, unknown> & { id: string; documentNumber: string; status: string; baseKey: string })[], seq: 0 };
  type Row = (typeof db.rows)[number];
const fold = (s: string) => s.replace(/[\u2010-\u2015\u2212]/g, '-').toUpperCase();

function matches(r: Row, where: Record<string, unknown>) {
  return Object.entries(where).every(([k, v]) => r[k] === v);
}
const entry = {
  findUnique: async ({ where }: { where: Record<string, unknown> }) => db.rows.find((r) => matches(r, where)) ?? null,
  findFirst: async ({ where }: { where: Record<string, unknown> }) => db.rows.find((r) => matches(r, where)) ?? null,
  updateMany: async ({ where, data }: { where: Record<string, unknown>; data: Record<string, unknown> }) => {
    let count = 0;
    db.rows = db.rows.map((r) => (matches(r, where) ? (count++, { ...r, ...data, updatedAt: new Date() }) : r));
    return { count };
  },
  update: async ({ where, data }: { where: Record<string, unknown>; data: Record<string, unknown> }) => {
    const i = db.rows.findIndex((r) => matches(r, where));
    if (i < 0) throw new Error('Record to update not found.');
    db.rows[i] = { ...db.rows[i], ...data };
    return db.rows[i];
  },
  create: async ({ data }: { data: Record<string, unknown> }) => {
    const n = String(data.documentNumber);
    if (db.rows.some((r) => r.documentNumber === n)) throw Object.assign(new Error('Unique'), { code: 'P2002' });
    const now = new Date();
    const row = { id: 'r' + ++db.seq, createdAt: now, updatedAt: now, supersededBy: null, ...data } as unknown as Row;
    db.rows.push(row);
    return row;
  },
};
// Stand-in for upper(translate(...)) = key, Current first.
const queryRaw = async (_s: TemplateStringsArray, ...values: unknown[]) =>
  db.rows
    .filter((r) => fold(r.documentNumber) === String(values[2]))
    .sort((a, b) => Number(b.status === 'Current') - Number(a.status === 'Current'))
    .map((r) => ({ id: r.id, documentNumber: r.documentNumber, status: r.status }));

  return { db, entry, queryRaw };
});

vi.mock('@/lib/prisma', () => ({
  isDatabaseConfigured: () => true,
  prisma: {
    documentRegisterEntry: entry,
    $queryRaw: queryRaw,
    $transaction: async (fn: (tx: unknown) => Promise<unknown>) => {
      const snapshot = db.rows.map((r) => ({ ...r }));
      const seq = db.seq;
      try {
        return await fn({ documentRegisterEntry: entry, $queryRaw: queryRaw });
      } catch (err) {
        db.rows = snapshot;
        db.seq = seq;
        throw err;
      }
    },
  },
}));

import {
  PrismaDocumentRegisterRepository,
  RegisterRevisionError,
  REVISION_FROM_AMBIGUOUS_CODE,
  REVISION_FROM_MISSING_CODE,
} from '@/repositories/implementations/prisma-document-register-repository';

const N = 'MCI-PS-9999997-RGX-OMM-REV0';
const N1 = 'MCI-PS-9999997-RGX-OMM-REV0.1';
const KEY = 'PS|9999997|OMM';

function seed(documentNumber: string, status: string, baseKey = KEY) {
  const now = new Date('2026-01-01T00:00:00Z');
  db.rows.push({
    id: 'seed' + db.rows.length, documentNumber, status, baseKey, projectType: 'PS', projectTypeName: 'PS',
    projectNumber: '9999997', client: '', description: '', category: 'om', docType: 'OMM', docTypeName: 'O&M',
    revision: '0', revisionType: 'review', revisionLabel: 'Rev 0', supersededBy: null, createdBy: 't',
    createdAt: now, updatedAt: now,
  });
}

function input(fromNumber: string, documentNumber = N1, extra: Record<string, unknown> = {}) {
  return {
    fromNumber, documentNumber, baseKey: KEY, projectType: 'PS', projectTypeName: 'PS', projectNumber: '9999997',
    client: '', description: '', category: 'om', docType: 'OMM', docTypeName: 'O&M', revision: '0.1',
    revisionType: 'review', revisionLabel: 'Draft 1', fromRevision: '0', fromRevisionType: 'review',
    fromRevisionLabel: 'Rev 0', createdBy: 't', ...extra,
  };
}
const current = () => db.rows.filter((r) => r.status === 'Current').map((r) => r.documentNumber);
const snap = () => JSON.stringify(db.rows);

const repo = new PrismaDocumentRegisterRepository();
beforeEach(() => {
  db.rows = [];
  db.seq = 0;
});

describe('issueNextRevision finds the row to supersede ignoring case and dashes', () => {
  for (const [label, from] of [
    ['lower case', N.toLowerCase()],
    ['en dash', N.replace(/-/g, '\u2013')],
    ['mixed case', 'Mci-pS-9999997-rgx-OMM-Rev0'],
  ] as const) {
    it(`${label}: supersedes the real row, adds no extra row, one Current`, async () => {
      seed(N, 'Current');
      await repo.issueNextRevision(input(from, from.replace(/REV0$/i, 'REV0.1')));
      expect(current()).toHaveLength(1);
      expect(db.rows).toHaveLength(2);
      const old = db.rows.find((r) => r.documentNumber === N)!;
      expect(old.status).toBe('Superseded');
    });
  }

  it('a real row under another base key is superseded too (no second Current)', async () => {
    seed(N, 'Current', 'PS|9999997|OMM-LEGACY');
    await repo.issueNextRevision(input(N.toLowerCase()));
    expect(current()).toEqual([N1]);
    expect(db.rows).toHaveLength(2);
    expect(db.rows.find((r) => r.documentNumber === N)!.supersededBy).toBe(N1);
  });

  it('two Current rows matching the spelling are ambiguous: refused, nothing written', async () => {
    seed(N.replace(/-/g, '\u2013'), 'Current', 'A');
    seed(N.toLowerCase(), 'Current', 'B');
    const before = snap();
    const err = await repo.issueNextRevision(input('Mci-PS-9999997-RGX-OMM-REV0')).catch((e) => e);
    expect(err).toBeInstanceOf(RegisterRevisionError);
    expect(err.code).toBe(REVISION_FROM_AMBIGUOUS_CODE);
    expect(snap()).toBe(before);
  });

  it('several matches with none Current are ambiguous too', async () => {
    seed(N.replace(/-/g, '\u2013'), 'Superseded', 'A');
    seed(N.toLowerCase(), 'Superseded', 'B');
    const before = snap();
    const err = await repo.issueNextRevision(input('Mci-PS-9999997-RGX-OMM-REV0')).catch((e) => e);
    expect(err.code).toBe(REVISION_FROM_AMBIGUOUS_CODE);
    expect(snap()).toBe(before);
  });

  it("no row under any spelling with onMissingFrom 'refuse': refused, nothing written", async () => {
    seed('MCI-PS-1111111-OTHER-OMM-REV0', 'Current', 'PS|1111111|OMM');
    const before = snap();
    const err = await repo.issueNextRevision(input(N.toLowerCase(), N1, { onMissingFrom: 'refuse' })).catch((e) => e);
    expect(err).toBeInstanceOf(RegisterRevisionError);
    expect(err.code).toBe(REVISION_FROM_MISSING_CODE);
    expect(snap()).toBe(before);
  });

  it('a target already registered under another spelling is refused', async () => {
    seed(N, 'Superseded');
    seed(N1.toLowerCase(), 'Current');
    const before = snap();
    await expect(repo.issueNextRevision(input(N))).rejects.toThrow(/already in the register/);
    expect(snap()).toBe(before);
  });
});

describe('exact spellings behave as before', () => {
  it('an exact Current row is superseded and the new number is the one Current', async () => {
    seed(N, 'Current');
    await repo.issueNextRevision(input(N));
    expect(current()).toEqual([N1]);
    expect(db.rows).toHaveLength(2);
    expect(db.rows.find((r) => r.documentNumber === N)).toMatchObject({ status: 'Superseded', supersededBy: N1 });
  });

  it('an unregistered number is recorded as Superseded (default), with the new one Current', async () => {
    await repo.issueNextRevision(input(N));
    expect(db.rows.map((r) => [r.documentNumber, r.status])).toEqual([
      [N, 'Superseded'],
      [N1, 'Current'],
    ]);
  });
});

describe('add refuses a number already Current under another spelling', () => {
  it('lower case add while the upper case number is Current', async () => {
    seed(N, 'Current');
    const before = snap();
    const rest = { ...db.rows[0] } as Record<string, unknown>;
    delete rest.id;
    delete rest.createdAt;
    delete rest.updatedAt;
    await expect(
      repo.add({ ...rest, documentNumber: N.toLowerCase(), status: 'Current' } as never)
    ).rejects.toThrow(`${N} is already in the register as Current.`);
    expect(snap()).toBe(before);
  });
});

describe('add never supersedes the Current row of a document', () => {
  it('refuses a new number on a baseKey that already has a Current row and changes nothing', async () => {
    seed(N, 'Current');
    const before = snap();
    const rest = { ...db.rows[0] } as Record<string, unknown>;
    delete rest.id;
    delete rest.createdAt;
    delete rest.updatedAt;
    await expect(
      repo.add({ ...rest, documentNumber: N1, revision: '0.1', status: 'Current' } as never)
    ).rejects.toThrow(/use Revise/);
    expect(snap()).toBe(before);
  });

  it('Revise still supersedes: the old row becomes Superseded and the new one Current', async () => {
    seed(N, 'Current');
    await repo.issueNextRevision(input(N));
    expect(db.rows.map((r) => [r.documentNumber, r.status, r.supersededBy])).toEqual([
      [N, 'Superseded', N1],
      [N1, 'Current', null],
    ]);
  });
});
