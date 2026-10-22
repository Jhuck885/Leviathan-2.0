/**
 * DB-level check of the Prisma runner against a throwaway Postgres. Skipped unless
 * REGISTER_IMPORT_TEST_PG_URL points at a disposable local database whose schema came from
 * `prisma db push`, e.g. postgresql://user@127.0.0.1:55439/regimport?sslmode=disable (a local server
 * has no TLS, so pass sslmode=disable; the runner otherwise adds sslmode=require). Non-local hosts
 * are refused before anything is deleted. Never point it at Lev1 or Lev2.
 */
import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { RegisterRow } from '@/lib/register-import/check';
import { applyPlan, postCommitProblems, readSide, SELECT_REGISTER_SQL, type TxRunner } from '@/lib/register-import/apply';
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
    const host = new URL(URL_!).hostname;
    if (!['127.0.0.1', 'localhost', '::1', '[::1]'].includes(host)) throw new Error('REGISTER_IMPORT_TEST_PG_URL must be a local throwaway database');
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
  it('an app-style READ COMMITTED insert during a paused apply blocks until the apply commits', async () => {
    await raw.$executeRawUnsafe(`DELETE FROM "DocumentRegisterEntry" WHERE "id" LIKE 'dbtest-%'`);
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    let paused!: () => void;
    const isPaused = new Promise<void>((r) => (paused = r));
    const pausing: TxRunner = {
      transaction: (fn, opts) =>
        runner.transaction(
          (tx) =>
            fn({
              query: async (sql, p) => {
                if (sql === SELECT_REGISTER_SQL) {
                  paused();
                  await gate;
                }
                return tx.query(sql, p);
              },
              execute: tx.execute,
            }),
          opts
        ),
    };
    const bytes = serializePlan(buildPlan({ lev1, lev2: [], lev2BookNumbers: [] }));
    const applying = applyPlan({ reviewedPlanBytes: bytes, planSha: sha256(bytes), lev1Rows: lev1, lev2: pausing });
    await isPaused;
    // The app's add(): a lower-case twin of the Current row the import is about to insert.
    let appDone = false;
    const twin = row('1', { id: 'dbtest-app', documentNumber: row('1').documentNumber.toLowerCase() });
    const appInsert = raw
      .$executeRawUnsafe(
        `INSERT INTO "DocumentRegisterEntry" ("id","documentNumber","baseKey","projectType","projectTypeName","projectNumber","client","description","category","docType","docTypeName","revision","revisionType","revisionLabel","status","createdAt","updatedAt") VALUES ($1,$2,'PS|9999997|OMM','PS','Pump Station','9999997','','','om','OMM','O&M Manual','1','review','1','Current',now(),now())`,
        twin.id,
        twin.documentNumber
      )
      .then(() => (appDone = true));
    await new Promise((r) => setTimeout(r, 600));
    expect(appDone).toBe(false);
    release();
    const res = await applying;
    await appInsert;
    expect(appDone).toBe(true);
    // The app's write landed after the commit; the post-commit re-check catches the twin and second Current.
    const live = await runner.transaction((tx) => readSide(tx, { books: false }), { readOnly: true });
    const problems = postCommitProblems(live.rows, res.insertedIds).join(' ');
    expect(problems).toMatch(/twin numbers/);
    expect(problems).toMatch(/more than one Current/);
  });
});
