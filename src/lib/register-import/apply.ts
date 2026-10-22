/**
 * Apply step for the Lev1 -> Lev2 register import. Insert-only, one SERIALIZABLE transaction,
 * gated on a byte-equal re-plan of live data against the reviewed plan file and its sha256.
 * The SQL is fixed here so tests can assert it never updates or deletes.
 */
import { statSync, openSync, readSync, closeSync } from 'node:fs';
import { REGISTER_COLUMNS, normalizeRow, type RegisterRow } from './check';
import { blockingCount, buildPlan, serializePlan, sha256, type Plan, type Rulings } from './plan';

const q = (c: string) => `"${c}"`;
export const TABLE = '"DocumentRegisterEntry"';

export const SELECT_REGISTER_SQL = `SELECT ${REGISTER_COLUMNS.map(q).join(', ')} FROM ${TABLE} ORDER BY "id"`;
/** Book numbers only, never book content; placeholder and template keys are never selected. */
export const SELECT_BOOK_NUMBERS_SQL =
  `SELECT "documentNumber" FROM "OmManualDraft" WHERE "documentNumber" NOT LIKE 'UNNUMBERED-%' AND "documentNumber" NOT LIKE 'TEMPLATE::%' ORDER BY "documentNumber"`;

/**
 * One INSERT per row. No ON CONFLICT: an id or number that appeared since the re-plan is a unique
 * violation, which rolls the whole transaction back. Timestamps are stored as naive UTC, as Prisma does.
 */
export const INSERT_REGISTER_SQL =
  `INSERT INTO ${TABLE} (${REGISTER_COLUMNS.map(q).join(', ')}) VALUES (` +
  REGISTER_COLUMNS.map((c, i) =>
    c === 'createdAt' || c === 'updatedAt' ? `($${i + 1}::timestamptz AT TIME ZONE 'UTC')` : `$${i + 1}`
  ).join(', ') +
  ')';
export const VERIFY_INSERTED_SQL = `SELECT count(*)::int AS n FROM ${TABLE} WHERE "id" = ANY($1::text[])`;

export function insertParams(row: RegisterRow): unknown[] {
  return REGISTER_COLUMNS.map((c) => row[c]);
}

/** A connection pinned to one open transaction. */
export interface SqlTx {
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>;
  execute(sql: string, params?: unknown[]): Promise<number>;
}

/** Runs fn in one transaction: commit when it resolves, roll back when it throws. */
export interface TxRunner {
  transaction<T>(fn: (tx: SqlTx) => Promise<T>, opts: { readOnly: boolean }): Promise<T>;
}

export class ApplyRefusedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ApplyRefusedError';
  }
}

export const BACKUP_REMINDER =
  'REMINDER: Supabase free has no backups. Take a manual pg_dump of Lev2 before --apply, for example\n' +
  '  pg_dump "$LEV2_ADMIN_DATABASE_URL" --format=custom --file=/path/outside/repo/lev2-before-register-import.dump\n' +
  'and pass it with --backup=<that file>.';

/** Reads every register row and book number inside a transaction (READ ONLY when asked). */
export async function readSide(tx: SqlTx, opts: { books: boolean }): Promise<{ rows: RegisterRow[]; books: string[] }> {
  const rows = (await tx.query<Record<string, unknown>>(SELECT_REGISTER_SQL)).map(normalizeRow);
  const books = opts.books
    ? (await tx.query<{ documentNumber: string }>(SELECT_BOOK_NUMBERS_SQL)).map((b) => String(b.documentNumber))
    : [];
  return { rows, books };
}

/** Checks the --backup file looks like a fresh pg_dump. Returns problems; empty means OK. */
export function checkBackupFile(path: string | undefined, opts: { notOlderThanMs: number }): string[] {
  if (!path) return ['--backup=<pg_dump file> is required for --apply.'];
  let st;
  try {
    st = statSync(path);
  } catch {
    return [`backup file not found: ${path}`];
  }
  if (!st.isFile() || st.size === 0) return [`backup file is empty or not a file: ${path}`];
  const problems: string[] = [];
  if (st.mtimeMs < opts.notOlderThanMs) problems.push('backup file is older than the reviewed plan; take a fresh pg_dump after review.');
  const fd = openSync(path, 'r');
  const buf = Buffer.alloc(4096);
  const n = readSync(fd, buf, 0, buf.length, 0);
  closeSync(fd);
  const head = buf.subarray(0, n).toString('latin1');
  if (!head.startsWith('PGDMP') && !head.includes('PostgreSQL database dump')) {
    problems.push('backup file is not a pg_dump (custom-format PGDMP header or plain "PostgreSQL database dump" text).');
  }
  return problems;
}

export interface ApplyArgs {
  reviewedPlanBytes: string;
  planSha: string;
  lev1Rows: RegisterRow[];
  lev2: TxRunner;
}

export interface ApplyResult {
  insertedIds: string[];
  planSha: string;
}

/** Gate checks that need no database. Throws ApplyRefusedError. */
export function preflight(reviewedPlanBytes: string, planSha: string): Plan {
  const actual = sha256(reviewedPlanBytes);
  if (!/^[0-9a-f]{64}$/.test(planSha) || actual !== planSha) {
    throw new ApplyRefusedError('--plan-sha does not match the sha256 of the reviewed plan file.');
  }
  const plan = JSON.parse(reviewedPlanBytes) as Plan;
  if (blockingCount(plan) > 0) {
    throw new ApplyRefusedError(`the reviewed plan has ${blockingCount(plan)} CONFLICT/INVALID rows; VERT must rule on each (--rulings) and the dry-run be re-reviewed.`);
  }
  if (plan.summary.INSERT === 0) throw new ApplyRefusedError('the reviewed plan has nothing to insert.');
  return plan;
}

/**
 * Re-plans inside one SERIALIZABLE read-write transaction on Lev2, refuses unless the fresh plan is
 * byte-equal to the reviewed one, then inserts the INSERT rows only. Any error rolls everything back.
 */
export async function applyPlan(args: ApplyArgs): Promise<ApplyResult> {
  const reviewed = preflight(args.reviewedPlanBytes, args.planSha);
  const rulings: Rulings = reviewed.rulings ?? {};
  return args.lev2.transaction(
    async (tx) => {
      const live = await readSide(tx, { books: true });
      const fresh = serializePlan(buildPlan({ lev1: args.lev1Rows, lev2: live.rows, lev2BookNumbers: live.books, rulings }));
      if (fresh !== args.reviewedPlanBytes) {
        throw new ApplyRefusedError('a fresh plan of live data differs from the reviewed plan; run the dry-run again and re-review.');
      }
      const plan = JSON.parse(fresh) as Plan;
      const rows = plan.items.filter((i) => i.disposition === 'INSERT').map((i) => i.row as RegisterRow);
      for (const row of rows) {
        const n = await tx.execute(INSERT_REGISTER_SQL, insertParams(row));
        if (n !== 1) throw new Error(`insert of ${row.id} affected ${n} rows`);
      }
      const ids = rows.map((r) => r.id);
      const [{ n }] = await tx.query<{ n: number }>(VERIFY_INSERTED_SQL, [ids]);
      if (Number(n) !== ids.length) throw new Error(`verify found ${n} of ${ids.length} inserted rows`);
      return { insertedIds: ids, planSha: args.planSha };
    },
    { readOnly: false }
  );
}
