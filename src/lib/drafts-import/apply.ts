/**
 * Apply step for the Lev1 -> Lev2 O&M book import. Insert-only, one transaction that takes the table
 * lock first, gated on a byte-equal re-plan of live data against the reviewed plan file and its
 * sha256. The SQL is fixed here so tests can assert it never updates or deletes.
 */
import { spawnSync } from 'node:child_process';
import { closeSync, openSync, readSync, statSync } from 'node:fs';
import { ApplyRefusedError, pgRestoreList, type ArchiveLister, type SqlTx, type TxRunner } from '@/lib/register-import/apply';
import { bookKey, DRAFT_COLUMNS, DRAFT_JSON_COLUMNS, normalizeDraftRow, sha256, type ColumnInfo, type DraftRow } from './check';
import {
  buildDraftPlan,
  draftBlockingCount,
  lev2IdentityHash,
  serializeDraftPlan,
  type DraftPlan,
  type Lev1Draft,
  type Lev2Draft,
  type Rulings,
} from './plan';

export { ApplyRefusedError, type SqlTx, type TxRunner };

const q = (c: string) => `"${c}"`;
export const DRAFT_TABLE = '"OmManualDraft"';

/**
 * Server-side fingerprint of a whole row, computed the same way on both databases. JSON columns are
 * embedded as their jsonb text, so an inserted row has the same fingerprint as its Lev1 source.
 */
export const FINGERPRINT_SQL = `md5(json_build_array(${DRAFT_COLUMNS.map(q).join(', ')})::text)`;

/** Lev1: every column (JSON as text) plus the fingerprint. */
export const SELECT_LEV1_DRAFTS_SQL =
  `SELECT ${DRAFT_COLUMNS.map((c) => ((DRAFT_JSON_COLUMNS as readonly string[]).includes(c) ? `${q(c)}::text AS ${q(c)}` : q(c))).join(', ')}, ` +
  `${FINGERPRINT_SQL} AS "fingerprint" FROM ${DRAFT_TABLE} ORDER BY "id"`;

/** Lev2: identity and fingerprint only. The import never reads a Lev2 book's content. */
export const SELECT_LEV2_DRAFTS_SQL = `SELECT "id", "documentNumber", "status", "updatedAt", ${FINGERPRINT_SQL} AS "fingerprint" FROM ${DRAFT_TABLE} ORDER BY "id"`;

export const SELECT_REGISTER_NUMBERS_SQL = `SELECT "documentNumber" FROM "DocumentRegisterEntry" ORDER BY "documentNumber"`;

/** Live column list of OmManualDraft (name, SQL type, NOT NULL) for the column contract. */
export const SELECT_DRAFT_COLUMNS_SQL =
  `SELECT a.attname AS "name", format_type(a.atttypid, a.atttypmod) AS "type", a.attnotnull AS "notNull" ` +
  `FROM pg_attribute a WHERE a.attrelid = 'public."OmManualDraft"'::regclass AND a.attnum > 0 AND NOT a.attisdropped ORDER BY a.attnum`;

/** One INSERT per book. No ON CONFLICT: a clash since the re-plan is a unique violation that rolls everything back. */
export const INSERT_DRAFT_SQL =
  `INSERT INTO ${DRAFT_TABLE} (${DRAFT_COLUMNS.map(q).join(', ')}) VALUES (` +
  DRAFT_COLUMNS.map((c, i) =>
    c === 'createdAt' || c === 'updatedAt'
      ? `($${i + 1}::timestamptz AT TIME ZONE 'UTC')`
      : (DRAFT_JSON_COLUMNS as readonly string[]).includes(c)
        ? `$${i + 1}::jsonb`
        : `$${i + 1}`
  ).join(', ') +
  ')';

export const VERIFY_INSERTED_DRAFTS_SQL = `SELECT "id", ${FINGERPRINT_SQL} AS "fingerprint" FROM ${DRAFT_TABLE} WHERE "id" = ANY($1::text[]) ORDER BY "id"`;

/** First statement of the apply transaction. Blocks the app's draft saves until commit. */
export const LOCK_DRAFTS_SQL = `LOCK TABLE ${DRAFT_TABLE} IN SHARE ROW EXCLUSIVE MODE`;

export const DRAFT_BACKUP_REMINDER =
  'REMINDER: take a manual pg_dump of the Lev2 OmManualDraft table before --apply:\n' +
  '  pg_dump "$LEV2_ADMIN_DATABASE_URL" -Fc -t \'"OmManualDraft"\' --file=/path/outside/repo/lev2-drafts-before-import.dump\n' +
  'and pass it with --backup=<that file>. It is checked with pg_restore --list and against the reviewed plan\'s Lev2 books.\n' +
  'Keep Lev2 quiet (nobody saving books in Leviathan 2.0) from the pg_dump until --verify passes.';

export function insertDraftParams(row: DraftRow): unknown[] {
  return DRAFT_COLUMNS.map((c) => row[c]);
}

const ts = (v: unknown) => (v instanceof Date ? v.toISOString() : new Date(Date.parse(String(v))).toISOString());

export async function readLev1(tx: SqlTx): Promise<{ rows: Lev1Draft[]; columns: ColumnInfo[] }> {
  const rows = (await tx.query<Record<string, unknown>>(SELECT_LEV1_DRAFTS_SQL)).map((r) => ({ ...normalizeDraftRow(r), fingerprint: String(r.fingerprint) }));
  return { rows, columns: await readColumns(tx) };
}

export async function readLev2(tx: SqlTx): Promise<{ rows: Lev2Draft[]; register: string[]; columns: ColumnInfo[] }> {
  const rows = (await tx.query<Record<string, unknown>>(SELECT_LEV2_DRAFTS_SQL)).map((r) => ({
    id: String(r.id),
    documentNumber: String(r.documentNumber),
    status: String(r.status),
    updatedAt: ts(r.updatedAt),
    fingerprint: String(r.fingerprint),
  }));
  const register = (await tx.query<{ documentNumber: string }>(SELECT_REGISTER_NUMBERS_SQL)).map((r) => String(r.documentNumber));
  return { rows, register, columns: await readColumns(tx) };
}

async function readColumns(tx: SqlTx): Promise<ColumnInfo[]> {
  return (await tx.query<Record<string, unknown>>(SELECT_DRAFT_COLUMNS_SQL)).map((c) => ({ name: String(c.name), type: String(c.type), notNull: c.notNull === true || c.notNull === 't' }));
}

export interface DraftApplyArgs {
  reviewedPlanBytes: string;
  planSha: string;
  lev1: { rows: Lev1Draft[]; columns: ColumnInfo[] };
  lev2: TxRunner;
}

/** Gate checks that need no database. Throws ApplyRefusedError. */
export function preflightDrafts(reviewedPlanBytes: string, planSha: string): DraftPlan {
  if (!/^[0-9a-f]{64}$/.test(planSha) || sha256(reviewedPlanBytes) !== planSha) {
    throw new ApplyRefusedError('--plan-sha does not match the sha256 of the reviewed plan file.');
  }
  const plan = JSON.parse(reviewedPlanBytes) as DraftPlan;
  if (draftBlockingCount(plan) > 0) {
    throw new ApplyRefusedError(`the reviewed plan has ${draftBlockingCount(plan)} blocking rows or problems; VERT must rule (--rulings) and the dry-run be re-reviewed.`);
  }
  if (plan.summary.INSERT === 0) throw new ApplyRefusedError('the reviewed plan has nothing to insert.');
  return plan;
}

async function freshPlanBytes(tx: SqlTx, lev1: DraftApplyArgs['lev1'], rulings: Rulings): Promise<string> {
  const live = await readLev2(tx);
  return serializeDraftPlan(
    buildDraftPlan({ lev1: lev1.rows, lev2: live.rows, lev2RegisterNumbers: live.register, columns: { lev1: lev1.columns, lev2: live.columns }, rulings })
  );
}

const DRIFT_MESSAGE = 'a fresh plan of live data differs from the reviewed plan; run the dry-run again and re-review.';

/** Read-only re-plan before anything is written. Throws ApplyRefusedError. */
export async function checkFreshDraftPlanReadOnly(args: DraftApplyArgs): Promise<void> {
  const reviewed = preflightDrafts(args.reviewedPlanBytes, args.planSha);
  const fresh = await args.lev2.transaction((tx) => freshPlanBytes(tx, args.lev1, reviewed.rulings ?? {}), { readOnly: true });
  if (fresh !== args.reviewedPlanBytes) throw new ApplyRefusedError(DRIFT_MESSAGE);
}

/** The INSERT ids of a reviewed plan, for the pre-transaction intent file. */
export function plannedDraftInsertIds(reviewedPlanBytes: string): string[] {
  return (JSON.parse(reviewedPlanBytes) as DraftPlan).items.filter((i) => i.disposition === 'INSERT').map((i) => i.id);
}

/**
 * Lock first, re-plan live, refuse unless byte-equal, insert the INSERT books (from the fresh Lev1 read,
 * whose content sha the byte-equal plan pins), then check every inserted row's fingerprint. Any error
 * rolls everything back.
 */
export async function applyDraftPlan(args: DraftApplyArgs): Promise<{ insertedIds: string[]; planSha: string }> {
  const reviewed = preflightDrafts(args.reviewedPlanBytes, args.planSha);
  return args.lev2.transaction(
    async (tx) => {
      const fresh = await freshPlanBytes(tx, args.lev1, reviewed.rulings ?? {});
      if (fresh !== args.reviewedPlanBytes) throw new ApplyRefusedError(DRIFT_MESSAGE);
      const plan = JSON.parse(fresh) as DraftPlan;
      const inserts = plan.items.filter((i) => i.disposition === 'INSERT');
      const source = new Map(args.lev1.rows.map((r) => [r.id, r]));
      for (const item of inserts) {
        const row = source.get(item.id)!;
        const n = await tx.execute(INSERT_DRAFT_SQL, insertDraftParams(row));
        if (n !== 1) throw new Error(`insert of ${item.id} affected ${n} rows`);
      }
      const ids = inserts.map((i) => i.id);
      const back = await tx.query<{ id: string; fingerprint: string }>(VERIFY_INSERTED_DRAFTS_SQL, [ids]);
      const want = new Map(inserts.map((i) => [i.id, i.fingerprint]));
      if (back.length !== ids.length || back.some((b) => want.get(String(b.id)) !== String(b.fingerprint))) {
        throw new Error(`verify found ${back.length} of ${ids.length} inserted books with matching content`);
      }
      return { insertedIds: ids, planSha: args.planSha };
    },
    { readOnly: false, lockFirst: LOCK_DRAFTS_SQL }
  );
}

/**
 * Post-commit re-check (READ ONLY): every inserted book present with its Lev1 fingerprint, every guarded
 * Lev2 row (protected, WET master, templates) unchanged, and no drafts-list key twin for an inserted book.
 */
export function postCommitDraftProblems(live: Lev2Draft[], plan: DraftPlan): string[] {
  const problems: string[] = [];
  const byId = new Map(live.map((r) => [r.id, r]));
  const inserted = plan.items.filter((i) => i.disposition === 'INSERT');
  for (const i of inserted) {
    const r = byId.get(i.id);
    if (!r) problems.push(`missing inserted book ${i.id}`);
    else if (r.fingerprint !== i.fingerprint) problems.push(`inserted book ${i.id} content differs from Lev1`);
  }
  for (const g of plan.lev2Guard) {
    const r = byId.get(g.id);
    if (!r || r.fingerprint !== g.fingerprint || r.documentNumber !== g.documentNumber) problems.push(`guarded Lev2 row ${g.id} changed or missing`);
  }
  for (const i of inserted) {
    const twins = live.filter((r) => bookKey(r.documentNumber) === bookKey(i.documentNumber));
    if (twins.length > 1) problems.push(`drafts-list key twins: ${twins.map((t) => t.id).join(', ')}`);
  }
  return problems;
}

/** Book identity rows from pg_restore COPY text of OmManualDraft (id, number, status, updatedAt). */
export function parseDraftCopyIdentity(text: string): Pick<Lev2Draft, 'id' | 'documentNumber' | 'status' | 'updatedAt'>[] {
  const lines = text.split('\n');
  const start = lines.findIndex((l) => /^COPY public\."OmManualDraft" \((.*)\) FROM stdin;$/.test(l));
  if (start < 0) throw new Error('no COPY block for public."OmManualDraft"');
  const cols = lines[start].match(/\((.*)\) FROM stdin;$/)![1].split(', ').map((c) => c.replace(/^"|"$/g, ''));
  const at = (c: string) => {
    const i = cols.indexOf(c);
    if (i < 0) throw new Error(`backup has no ${c} column`);
    return i;
  };
  const [iId, iNum, iStatus, iUpd] = [at('id'), at('documentNumber'), at('status'), at('updatedAt')];
  const out: Pick<Lev2Draft, 'id' | 'documentNumber' | 'status' | 'updatedAt'>[] = [];
  for (let i = start + 1; i < lines.length; i++) {
    if (lines[i] === '\\.') return out;
    const f = lines[i].split('\t');
    if (f.length !== cols.length) throw new Error('malformed COPY line in the backup');
    out.push({ id: unescapeCopy(f[iId]), documentNumber: unescapeCopy(f[iNum]), status: unescapeCopy(f[iStatus]), updatedAt: new Date(unescapeCopy(f[iUpd]).replace(' ', 'T') + 'Z').toISOString() });
  }
  throw new Error('unterminated COPY block in the backup');
}

function unescapeCopy(field: string): string {
  return field.replace(/\\(x[0-9a-fA-F]{1,2}|[0-7]{1,3}|.)/g, (_m, e: string) => {
    if (e[0] === 'x') return String.fromCharCode(parseInt(e.slice(1), 16));
    if (/^[0-7]/.test(e)) return String.fromCharCode(parseInt(e, 8));
    return ({ b: '\b', f: '\f', n: '\n', r: '\r', t: '\t', v: '\v' } as Record<string, string>)[e] ?? e;
  });
}

export const pgRestoreDraftData: ArchiveLister = (path) => {
  const r = spawnSync('pg_restore', ['--data-only', '--table=OmManualDraft', '--file=-', path], { encoding: 'utf8', timeout: 300_000, maxBuffer: 2 * 1024 * 1024 * 1024 });
  if (r.error) return { ok: false, output: `pg_restore could not run: ${r.error.message}` };
  return { ok: r.status === 0, output: r.status === 0 ? r.stdout : String(r.stderr || '').trim() };
};

const TABLE_DATA_RE = /^\d+; \d+ \d+ TABLE DATA public "?OmManualDraft"? /m;

/** The --backup file: fresh custom-format pg_dump of OmManualDraft whose books match the plan's Lev2 books. */
export function checkDraftBackupFile(
  path: string | undefined,
  opts: { notOlderThanMs: number; expectedDbName?: string; expectedLev2?: { rows: number; sha256: string }; list?: ArchiveLister; readData?: ArchiveLister }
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
  const n = readSync(fd, buf, 0, 5, 0);
  closeSync(fd);
  if (buf.subarray(0, n).toString('latin1') !== 'PGDMP') return [...problems, 'backup file is not a custom-format pg_dump (use pg_dump -Fc).'];
  const listed = (opts.list ?? pgRestoreList)(path);
  if (!listed.ok) return [...problems, `pg_restore --list rejected the backup: ${listed.output.split('\n')[0]}`];
  if (!TABLE_DATA_RE.test(listed.output)) problems.push('backup has no TABLE DATA entry for public "OmManualDraft".');
  const db = listed.output.match(/^;\s+dbname: (.*)$/m)?.[1]?.trim();
  if (opts.expectedDbName && db !== opts.expectedDbName) problems.push('backup was dumped from a different database name than LEV2_ADMIN_DATABASE_URL.');
  if (opts.expectedLev2 && !problems.length) {
    const data = (opts.readData ?? pgRestoreDraftData)(path);
    if (!data.ok) return [...problems, `pg_restore could not read the book data: ${data.output.split('\n')[0]}`];
    let rows;
    try {
      rows = parseDraftCopyIdentity(data.output);
    } catch (e) {
      return [...problems, `backup book data unreadable: ${(e as Error).message}`];
    }
    if (rows.length !== opts.expectedLev2.rows) problems.push(`backup holds ${rows.length} books; the reviewed plan read ${opts.expectedLev2.rows} from Lev2.`);
    else if (lev2IdentityHash(rows) !== opts.expectedLev2.sha256) problems.push('backup books differ from the Lev2 books the reviewed plan read (sha256 mismatch).');
  }
  return problems;
}
