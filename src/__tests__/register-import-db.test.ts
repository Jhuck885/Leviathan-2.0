/**
 * DB-level check of the Prisma runner against a throwaway Postgres. Skipped unless
 * REGISTER_IMPORT_TEST_PG_URL points at a disposable database whose schema came from `prisma db push`.
 * Never point it at Lev1 or Lev2.
 */
import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { RegisterRow } from '@/lib/register-import/check';
import { applyPlan, readSide, type TxRunner } from '@/lib/register-import/apply';
import { buildPlan, serializePlan, sha256 } from '@/lib/register-import/plan';
import { prismaRunner } from '@/lib/register-import/prisma-runner';

const URL_ = process.env.REGISTER_IMPORT_TEST_PG_URL;

const row = (n: string, o: Partial<RegisterRow> = {}): RegisterRow => ({
  id: `dbtest-${n}`,
  documentNumber: `MCI-PS-9999997-DBTEST-PLANT-OMM-REV${n}`,
  baseKey: 'PS|9999997|OMM',
  projectType: 'PS',
  projectTypeName: 'Pump Station',
  projectNumber: '9999997',
  client: 'DBTEST',
  description: 'PLANT',
  category: 'om',
  docType: 'OMM',
  docTypeName: 'O&M Manual',
  revision: n,
  revisionType: 'review',
  revisionLabel: n,
  status: 'Current',
  supersededBy: null,
  createdBy: 'writer@example.com',
  createdAt: '2026-08-01T12:00:00.123Z',
  updatedAt: '2026-08-02T13:00:00.456Z',
  ...o,
});

describe.skipIf(!URL_)('register import against a throwaway Postgres', () => {
  let runner: ReturnType<typeof prismaRunner>;
  let raw: PrismaClient;
  const lev1 = [row('0', { status: 'Superseded', supersededBy: row('1').documentNumber, createdAt: '2025-01-02T03:04:05.006Z', updatedAt: '2025-01-03T03:04:05.007Z' }), row('1')];

  beforeAll(async () => {
    runner = prismaRunner(URL_!);
    raw = new PrismaClient({ datasourceUrl: URL_! });
    await raw.$executeRawUnsafe(`DELETE FROM "DocumentRegisterEntry" WHERE "id" LIKE 'dbtest-%'`);
  });
  afterAll(async () => {
    await raw.$executeRawUnsafe(`DELETE FROM "DocumentRegisterEntry" WHERE "id" LIKE 'dbtest-%'`);
    await raw.$disconnect();
    await runner.close();
  });

  it('a READ ONLY transaction refuses writes', async () => {
    await expect(
      runner.transaction((tx) => tx.execute(`INSERT INTO "DocumentRegisterEntry" ("id") VALUES ('dbtest-x')`), { readOnly: true })
    ).rejects.toThrow(/read-only/i);
  });

  it('rolls back every insert when a later statement fails', async () => {
    const failing: TxRunner = {
      transaction: (fn, opts) =>
        runner.transaction(async (tx) => {
          let n = 0;
          return fn({ query: tx.query, execute: async (sql, p) => { if (++n === 2) throw new Error('boom'); return tx.execute(sql, p); } });
        }, opts),
    };
    const bytes = serializePlan(buildPlan({ lev1, lev2: [], lev2BookNumbers: [] }));
    await expect(applyPlan({ reviewedPlanBytes: bytes, planSha: sha256(bytes), lev1Rows: lev1, lev2: failing })).rejects.toThrow('boom');
    const left = await raw.documentRegisterEntry.count({ where: { id: { startsWith: 'dbtest-' } } });
    expect(left).toBe(0);
  });

  it('commits through Prisma with ids, timestamps, status and chain exactly preserved', async () => {
    const bytes = serializePlan(buildPlan({ lev1, lev2: [], lev2BookNumbers: [] }));
    const res = await applyPlan({ reviewedPlanBytes: bytes, planSha: sha256(bytes), lev1Rows: lev1, lev2: runner });
    expect(res.insertedIds).toEqual(['dbtest-0', 'dbtest-1']);
    const back = await runner.transaction((tx) => readSide(tx, { books: false }), { readOnly: true });
    expect(back.rows.filter((r) => r.id.startsWith('dbtest-'))).toEqual(lev1);
    const viaModel = await raw.documentRegisterEntry.findUnique({ where: { id: 'dbtest-0' } });
    expect(viaModel?.createdAt.toISOString()).toBe('2025-01-02T03:04:05.006Z');
    expect(viaModel?.updatedAt.toISOString()).toBe('2025-01-03T03:04:05.007Z');
    // Re-run is all SKIP_IDENTICAL.
    const again = buildPlan({ lev1, lev2: back.rows, lev2BookNumbers: [] });
    expect(again.summary.SKIP_IDENTICAL).toBe(2);
    expect(again.summary.INSERT).toBe(0);
  });
});
