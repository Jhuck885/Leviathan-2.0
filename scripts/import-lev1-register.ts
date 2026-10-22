/**
 * One-time Lev1 (Neon) -> Lev2 (Supabase) document register import. CLI only; no app route.
 *
 *   npm run register:import -- --dry-run --out=/abs/dir/outside/repo [--rulings=file.json]
 *   pg_dump "$LEV2_ADMIN_DATABASE_URL" -Fc -t '"DocumentRegisterEntry"' --file=<dump>
 *   npm run register:import -- --apply --plan=<dir>/plan.json --plan-sha=<sha256 from the approved report> --backup=<dump>
 *   npm run register:import -- --verify --plan=<dir>/plan.json      (read-only post-commit checks, rerunnable)
 *
 * Env (read by name only, never printed):
 *   LEV1_DATABASE_URL        Lev1, read-only role (both modes; READ ONLY transaction)
 *   LEV2_RO_DATABASE_URL     Lev2, read-only role (dry-run and --verify; READ ONLY transaction)
 *   LEV2_ADMIN_DATABASE_URL  Lev2, SELECT + INSERT + MAINTAIN (PG17) or UPDATE (PG15/16) on the register (apply only)
 *
 * Exit codes: 0 ok, 1 error, 2 dry-run has blocking rows, 3 apply refused, 4 same database suspected,
 * 5 the post-commit check (apply or --verify) found a twin, a second Current or a missing row.
 */
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, isAbsolute } from 'node:path';
import {
  ApplyRefusedError,
  applyPlan,
  BACKUP_REMINDER,
  checkBackupFile,
  checkFreshPlanReadOnly,
  plannedInsertIds,
  postCommitProblems,
  preflight,
  readSide,
} from '@/lib/register-import/apply';
import { blockingCount, buildPlan, serializePlan, sha256, validateRulings } from '@/lib/register-import/plan';
import { renderReport } from '@/lib/register-import/report';
import { prismaRunner } from '@/lib/register-import/prisma-runner';
import { dbIdentity, ENV_LEV1, ENV_LEV2_ADMIN, ENV_LEV2_RO, redact } from '@/lib/register-import/db-url';

type Args = Record<string, string | true>;

function parseArgs(argv: string[]): Args {
  const out: Args = {};
  for (const a of argv) {
    if (a === '--') continue;
    const m = a.match(/^--([a-z-]+)(?:=(.*))?$/);
    if (!m) throw new Error(`unknown argument: ${a}`);
    out[m[1]] = m[2] ?? true;
  }
  return out;
}

function env(name: string): string {
  const v = process.env[name];
  if (!v || !v.trim()) throw new ApplyRefusedError(`${name} is not set.`);
  return v.trim();
}

async function readReadOnly(url: string, books: boolean) {
  const r = prismaRunner(url);
  try {
    return await r.transaction((tx) => readSide(tx, { books }), { readOnly: true });
  } finally {
    await r.close();
  }
}

function outDir(raw: string | true | undefined): string {
  if (typeof raw !== 'string' || !isAbsolute(raw)) throw new ApplyRefusedError('--out=<absolute dir> is required (outside the repo; the report holds client names).');
  const rel = relative(process.cwd(), resolve(raw));
  if (existsSync(join(process.cwd(), 'prisma', 'schema.prisma')) && !rel.startsWith('..')) {
    throw new ApplyRefusedError('--out must be outside the repo.');
  }
  mkdirSync(raw, { recursive: true });
  return raw;
}

const central = () =>
  new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', dateStyle: 'medium', timeStyle: 'short' }).format(new Date()) + ' CT';

async function dryRun(args: Args): Promise<number> {
  const lev1 = env(ENV_LEV1);
  const lev2 = env(ENV_LEV2_RO);
  if (dbIdentity(lev1) === dbIdentity(lev2)) throw new ApplyRefusedError(`${ENV_LEV1} and ${ENV_LEV2_RO} point at the same host and database.`);
  const dir = outDir(args.out);
  const rulings = typeof args.rulings === 'string' ? validateRulings(JSON.parse(readFileSync(args.rulings, 'utf8'))) : {};
  const a = await readReadOnly(lev1, false);
  const b = await readReadOnly(lev2, true);
  const plan = buildPlan({ lev1: a.rows, lev2: b.rows, lev2BookNumbers: b.books, rulings });
  const bytes = serializePlan(plan);
  const planSha = sha256(bytes);
  const generatedAt = central();
  writeFileSync(join(dir, 'plan.json'), bytes);
  writeFileSync(join(dir, 'plan.sha256'), `${planSha}  plan.json\n`);
  writeFileSync(join(dir, 'report.md'), renderReport(plan, { planSha, generatedAt }));
  writeFileSync(join(dir, 'report.json'), JSON.stringify({ generatedAt, planSha, sources: plan.sources, summary: plan.summary, sameDatabaseSuspected: plan.sameDatabaseSuspected, blocking: blockingCount(plan) }, null, 2) + '\n');
  console.log(`Dry run only; nothing written to either database.`);
  console.log(`Lev1 rows ${plan.sources.lev1.rows}, Lev2 rows ${plan.sources.lev2.rows}, Lev2 numbered books ${plan.sources.lev2Books.count}`);
  console.log(Object.entries(plan.summary).map(([k, v]) => `${k} ${v}`).join(' | '));
  console.log(`plan:   ${join(dir, 'plan.json')}\nsha256: ${planSha}\nreport: ${join(dir, 'report.md')}`);
  console.log(BACKUP_REMINDER);
  if (plan.sameDatabaseSuspected) {
    console.log('STOP: Lev1 and Lev2 register rows are identical; they may be the same database.');
    return 4;
  }
  if (blockingCount(plan) > 0) {
    console.log(`${blockingCount(plan)} CONFLICT/INVALID rows need VERT's ruling before apply.`);
    return 2;
  }
  return 0;
}

async function apply(args: Args): Promise<number> {
  console.log(BACKUP_REMINDER);
  if (typeof args.plan !== 'string') throw new ApplyRefusedError('--plan=<reviewed plan.json> is required.');
  if (typeof args['plan-sha'] !== 'string') throw new ApplyRefusedError('--plan-sha=<sha256 of the reviewed plan.json> is required.');
  const reviewedPlanBytes = readFileSync(args.plan, 'utf8');
  const reviewed = preflight(reviewedPlanBytes, args['plan-sha']);
  const lev1 = env(ENV_LEV1);
  const admin = env(ENV_LEV2_ADMIN);
  const problems = checkBackupFile(typeof args.backup === 'string' ? args.backup : undefined, {
    notOlderThanMs: statSync(args.plan).mtimeMs,
    expectedDbName: dbName(admin),
    expectedLev2: reviewed.sources.lev2,
  });
  if (problems.length) throw new ApplyRefusedError(problems.join(' '));
  if (dbIdentity(lev1) === dbIdentity(admin)) throw new ApplyRefusedError(`${ENV_LEV1} and ${ENV_LEV2_ADMIN} point at the same host and database.`);
  const a = await readReadOnly(lev1, false);
  const stamp = Date.now();
  const planDir = dirname(resolve(args.plan));
  const runner = prismaRunner(admin);
  try {
    const applyArgs = { reviewedPlanBytes, planSha: args['plan-sha'], lev1Rows: a.rows, lev2: runner };
    // Read-only re-plan first, so a stale plan is refused before anything is written.
    await checkFreshPlanReadOnly(applyArgs);
    // Written before the write transaction, so the ids are on disk whatever happens next.
    const intent = join(planDir, `apply-intent-${stamp}.json`);
    writeFileSync(intent, JSON.stringify({ startedAt: central(), planSha: args['plan-sha'], plannedInsertIds: plannedInsertIds(reviewedPlanBytes) }, null, 2) + '\n');
    console.log(`Planned insert ids written to ${intent}`);
    const result = await applyPlan(applyArgs);
    const manifest = join(planDir, `apply-manifest-${stamp}.json`);
    writeFileSync(manifest, JSON.stringify({ appliedAt: central(), planSha: result.planSha, insertedIds: result.insertedIds }, null, 2) + '\n');
    console.log(`Committed: inserted ${result.insertedIds.length} rows in one transaction. Manifest: ${manifest}`);
    // Read-only re-check of the touched documents after commit (the app may have written since).
    const live = await runner.transaction((tx) => readSide(tx, { books: false }), { readOnly: true });
    return reportPostCommit(postCommitProblems(live.rows, result.insertedIds));
  } finally {
    await runner.close();
  }
}

function reportPostCommit(problems: string[]): number {
  if (problems.length) {
    console.error(`POST-COMMIT CHECK FAILED (see the runbook: quiet window, rollback SQL):\n- ${problems.join('\n- ')}`);
    return 5;
  }
  console.log('Post-commit check: no twins and one Current per touched document.');
  return 0;
}

/** --verify: read-only re-run of the post-commit checks for a plan's INSERT ids, on demand. */
async function verify(args: Args): Promise<number> {
  if (typeof args.plan !== 'string') throw new ApplyRefusedError('--plan=<applied plan.json> is required for --verify.');
  const ids = plannedInsertIds(readFileSync(args.plan, 'utf8'));
  const live = await readReadOnly(env(ENV_LEV2_RO), false);
  console.log(`Verify (read-only) of ${ids.length} planned rows against ${live.rows.length} Lev2 rows.`);
  return reportPostCommit(postCommitProblems(live.rows, ids));
}

function dbName(url: string): string {
  return decodeURIComponent(new URL(url).pathname.replace(/^\//, ''));
}

async function main(): Promise<number> {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log(readFileSync(new URL(import.meta.url), 'utf8').split('*/')[0]);
    return 0;
  }
  const modes = ['dry-run', 'apply', 'verify'].filter((m) => args[m]);
  if (modes.length > 1) throw new ApplyRefusedError('choose one of --dry-run, --apply or --verify.');
  if (args.verify === true) return verify(args);
  return args.apply === true ? apply(args) : dryRun(args);
}

main().then(
  (code) => process.exit(code),
  (err: unknown) => {
    const msg = redact(err instanceof Error ? err.message : String(err), [
      process.env[ENV_LEV1],
      process.env[ENV_LEV2_RO],
      process.env[ENV_LEV2_ADMIN],
    ]);
    console.error(err instanceof ApplyRefusedError ? `REFUSED: ${msg}` : `ERROR: ${msg}\nRe-run the dry-run to see the state.`);
    process.exit(err instanceof ApplyRefusedError ? 3 : 1);
  }
);
