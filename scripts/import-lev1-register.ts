/**
 * One-time Lev1 (Neon) -> Lev2 (Supabase) document register import. CLI only; no app route.
 *
 *   npm run register:import -- --dry-run --out=/abs/dir/outside/repo [--rulings=file.json]
 *   npm run register:import -- --apply --plan=<dir>/plan.json --plan-sha=<sha256> --backup=<pg_dump file>
 *
 * Env (read by name only, never printed):
 *   LEV1_DATABASE_URL        Lev1, read-only role (both modes; READ ONLY transaction)
 *   LEV2_RO_DATABASE_URL     Lev2, read-only role (dry-run; READ ONLY transaction)
 *   LEV2_ADMIN_DATABASE_URL  Lev2, insert rights (apply only)
 *
 * Exit codes: 0 ok, 1 error, 2 dry-run has blocking rows, 3 apply refused, 4 same database suspected.
 */
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, isAbsolute } from 'node:path';
import {
  ApplyRefusedError,
  applyPlan,
  BACKUP_REMINDER,
  checkBackupFile,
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
  preflight(reviewedPlanBytes, args['plan-sha']);
  const problems = checkBackupFile(typeof args.backup === 'string' ? args.backup : undefined, { notOlderThanMs: statSync(args.plan).mtimeMs });
  if (problems.length) throw new ApplyRefusedError(problems.join(' '));
  const lev1 = env(ENV_LEV1);
  const admin = env(ENV_LEV2_ADMIN);
  if (dbIdentity(lev1) === dbIdentity(admin)) throw new ApplyRefusedError(`${ENV_LEV1} and ${ENV_LEV2_ADMIN} point at the same host and database.`);
  const a = await readReadOnly(lev1, false);
  const runner = prismaRunner(admin);
  try {
    const result = await applyPlan({ reviewedPlanBytes, planSha: args['plan-sha'], lev1Rows: a.rows, lev2: runner });
    const manifest = join(dirname(resolve(args.plan)), `apply-manifest-${Date.now()}.json`);
    writeFileSync(manifest, JSON.stringify({ appliedAt: central(), planSha: result.planSha, insertedIds: result.insertedIds }, null, 2) + '\n');
    console.log(`Committed: inserted ${result.insertedIds.length} rows in one transaction. Manifest: ${manifest}`);
    return 0;
  } finally {
    await runner.close();
  }
}

async function main(): Promise<number> {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log(readFileSync(new URL(import.meta.url), 'utf8').split('*/')[0]);
    return 0;
  }
  if (args.apply && args['dry-run']) throw new ApplyRefusedError('choose --dry-run or --apply, not both.');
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
    console.error(err instanceof ApplyRefusedError ? `REFUSED: ${msg}` : `ERROR (any transaction was rolled back): ${msg}`);
    process.exit(err instanceof ApplyRefusedError ? 3 : 1);
  }
);
