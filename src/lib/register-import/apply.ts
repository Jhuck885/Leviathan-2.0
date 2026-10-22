/**
 * Apply step for the Lev1 -> Lev2 register import. Insert-only, one SERIALIZABLE transaction,
 * gated on a byte-equal re-plan of live data against the reviewed plan file and its sha256.
 * The SQL is fixed here so tests can assert it never updates or deletes.
 */
import { spawnSync } from 'node:child_process';
import { statSync, openSync, readSync, closeSync } from 'node:fs';
import { looseNumberKey } from '@/lib/loose-number';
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
  /** lockFirst, when set, must be the transaction's first statement, before any snapshot is taken. */
  transaction<T>(fn: (tx: SqlTx) => Promise<T>, opts: { readOnly: boolean; lockFirst?: string }): Promise<T>;
}

export class ApplyRefusedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ApplyRefusedError';
  }
}

export const BACKUP_REMINDER =
  'REMINDER: Supabase free has no backups. Take a manual pg_dump of the Lev2 register table before --apply:\n' +
  '  pg_dump "$LEV2_ADMIN_DATABASE_URL" -Fc -t \'"DocumentRegisterEntry"\' --file=/path/outside/repo/lev2-register-before-import.dump\n' +
  'and pass it with --backup=<that file>. It is checked with pg_restore --list.';

/** First statement of the apply transaction, before anything takes a snapshot. Blocks the app's writes to the table until commit. */
export const LOCK_REGISTER_SQL = `LOCK TABLE ${TABLE} IN SHARE ROW EXCLUSIVE MODE`;

/** Reads every register row and book number inside a transaction (READ ONLY when asked). */
export async function readSide(tx: SqlTx, opts: { books: boolean }): Promise<{ rows: RegisterRow[]; books: string[] }> {
  const rows = (await tx.query<Record<string, unknown>>(SELECT_REGISTER_SQL)).map(normalizeRow);
  const books = opts.books
    ? (await tx.query<{ documentNumber: string }>(SELECT_BOOK_NUMBERS_SQL)).map((b) => String(b.documentNumber))
    : [];
  return { rows, books };
}

export type ArchiveLister = (path: string) => { ok: boolean; output: string };

/** `pg_restore --list` of a custom-format archive; ok is false when pg_restore rejects the file. */
export const pgRestoreList: ArchiveLister = (path) => {
  const r = spawnSync('pg_restore', ['--list', path], { encoding: 'utf8', timeout: 60_000 });
  if (r.error) return { ok: false, output: `pg_restore could not run: ${r.error.message}` };
  return { ok: r.status === 0, output: r.status === 0 ? r.stdout : String(r.stderr || '').trim() };
};

const TABLE_DATA_RE = /^\d+; \d+ \d+ TABLE DATA public "?DocumentRegisterEntry"? /m;

/**
 * Checks the --backup file is a fresh custom-format pg_dump that holds the register table's data:
 * PGDMP header, newer than the reviewed plan, readable by `pg_restore --list` with a
 * `TABLE DATA public DocumentRegisterEntry` entry, and dumped from the expected database name.
 * Returns problems; empty means OK.
 */
export function checkBackupFile(
  path: string | undefined,
  opts: { notOlderThanMs: number; expectedDbName?: string; list?: ArchiveLister }
): string[] {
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
  const buf = Buffer.alloc(5);
  const n = readSync(fd, buf, 0, buf.length, 0);
  closeSync(fd);
  if (buf.subarray(0, n).toString('latin1') !== 'PGDMP') {
    problems.push('backup file is not a custom-format pg_dump (use pg_dump -Fc).');
    return problems;
  }
  const listed = (opts.list ?? pgRestoreList)(path);
  if (!listed.ok) {
    problems.push(`pg_restore --list rejected the backup: ${listed.output.split('\n')[0]}`);
    return problems;
  }
  if (!TABLE_DATA_RE.test(listed.output)) problems.push('backup has no TABLE DATA entry for public "DocumentRegisterEntry".');
  const db = listed.output.match(/^;\s+dbname: (.*)$/m)?.[1]?.trim();
  if (opts.expectedDbName && db !== opts.expectedDbName) problems.push('backup was dumped from a different database name than LEV2_ADMIN_DATABASE_URL.');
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
    { readOnly: false, lockFirst: LOCK_REGISTER_SQL }
  );
}

/** The INSERT rows of a reviewed plan, for the pre-transaction intent file. */
export function plannedInsertIds(reviewedPlanBytes: string): string[] {
  return (JSON.parse(reviewedPlanBytes) as Plan).items.filter((i) => i.disposition === 'INSERT').map((i) => i.id);
}

/**
 * Post-commit re-check on live rows (run in a READ ONLY transaction). For the documents the import
 * touched: any case or dash twin of an inserted number, and more than one Current per baseKey.
 * Returns problems; empty means OK.
 */
export function postCommitProblems(live: RegisterRow[], insertedIds: string[]): string[] {
  const ids = new Set(insertedIds);
  const inserted = live.filter((r) => ids.has(r.id));
  const problems: string[] = [];
  if (inserted.length !== ids.size) problems.push(`found ${inserted.length} of ${ids.size} inserted rows`);
  const keys = new Set(inserted.map((r) => looseNumberKey(r.documentNumber)));
  const bases = new Set(inserted.map((r) => r.baseKey.trim().toUpperCase()));
  for (const k of keys) {
    const hits = live.filter((r) => looseNumberKey(r.documentNumber) === k);
    if (hits.length > 1) problems.push(`twin numbers: ${hits.map((h) => h.id).join(', ')}`);
  }
  for (const b of bases) {
    const cur = live.filter((r) => r.status === 'Current' && r.baseKey.trim().toUpperCase() === b);
    if (cur.length > 1) problems.push(`more than one Current for ${b}: ${cur.map((c) => c.id).join(', ')}`);
  }
  return problems;
}
