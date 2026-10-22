/**
 * One-time Lev1 (Neon) -> Lev2 (Supabase) O&M book import (OmManualDraft). CLI only; no app route.
 *
 *   npm run drafts:import -- --dry-run --out=/abs/dir/outside/repo [--rulings=file.json]
 *   pg_dump "$LEV2_ADMIN_DATABASE_URL" -Fc -t '"OmManualDraft"' --file=<dump>
 *   npm run drafts:import -- --apply --plan=<dir>/plan.json --plan-sha=<sha256 from the approved report> --backup=<dump>
 *   npm run drafts:import -- --verify --plan=<dir>/plan.json        (read-only post-commit checks, rerunnable)
 *   npm run drafts:import -- --open-check --plan=<dir>/plan.json    (read-only: open each imported book via Lev2's load path)
 *
 * Env (read by name only, never printed):
 *   LEV1_DATABASE_URL        Lev1, read-only role (READ ONLY transaction)
 *   LEV2_RO_DATABASE_URL     Lev2, read-only role (dry-run, --verify, --open-check)
 *   LEV2_ADMIN_DATABASE_URL  Lev2 role that may SELECT, INSERT and lock "OmManualDraft" (apply only)
 *
 * Exit codes: 0 ok, 1 error, 2 dry-run has blocking rows, 3 refused, 4 same database suspected,
 * 5 post-commit check (apply or --verify) or --open-check found a problem.
 */
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import {
  ApplyRefusedError,
  applyDraftPlan,
  checkDraftBackupFile,
  checkFreshDraftPlanReadOnly,
  DRAFT_BACKUP_REMINDER,
  plannedDraftInsertIds,
  postCommitDraftProblems,
  preflightDrafts,
  readLev1,
  readLev2,
} from '@/lib/drafts-import/apply';
import { buildDraftPlan, draftBlockingCount, serializeDraftPlan, validateRulings, type DraftPlan } from '@/lib/drafts-import/plan';
import { renderDraftReport } from '@/lib/drafts-import/report';
import { openCheck, type LoadedBook } from '@/lib/drafts-import/open-check';
import { sha256 } from '@/lib/drafts-import/check';
import { prismaRunner } from '@/lib/register-import/prisma-runner';
import { dbIdentity, ENV_LEV1, ENV_LEV2_ADMIN, ENV_LEV2_RO, poolerSafeUrl, redact } from '@/lib/register-import/db-url';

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

async function readOnly<T>(url: string, fn: Parameters<ReturnType<typeof prismaRunner>['transaction']>[0]): Promise<T> {
  const r = prismaRunner(url);
  try {
    return (await r.transaction(fn, { readOnly: true })) as T;
  } finally {
    await r.close();
  }
}

function outDir(raw: string | true | undefined): string {
  if (typeof raw !== 'string' || !isAbsolute(raw)) throw new ApplyRefusedError('--out=<absolute dir> is required (outside the repo; the report holds client names).');
  const rel = relative(process.cwd(), resolve(raw));
  if (existsSync(join(process.cwd(), 'prisma', 'schema.prisma')) && !rel.startsWith('..')) throw new ApplyRefusedError('--out must be outside the repo.');
  mkdirSync(raw, { recursive: true });
  return raw;
}

const central = () =>
  new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', dateStyle: 'medium', timeStyle: 'short' }).format(new Date()) + ' CT';

async function dryRun(args: Args): Promise<number> {
  const lev1Url = env(ENV_LEV1);
  const lev2Url = env(ENV_LEV2_RO);
  if (dbIdentity(lev1Url) === dbIdentity(lev2Url)) throw new ApplyRefusedError(`${ENV_LEV1} and ${ENV_LEV2_RO} point at the same host and database.`);
  const dir = outDir(args.out);
  const rulings = typeof args.rulings === 'string' ? validateRulings(JSON.parse(readFileSync(args.rulings, 'utf8'))) : {};
  const a = await readOnly<Awaited<ReturnType<typeof readLev1>>>(lev1Url, (tx) => readLev1(tx));
  const b = await readOnly<Awaited<ReturnType<typeof readLev2>>>(lev2Url, (tx) => readLev2(tx));
  const plan = buildDraftPlan({ lev1: a.rows, lev2: b.rows, lev2RegisterNumbers: b.register, columns: { lev1: a.columns, lev2: b.columns }, rulings });
  const bytes = serializeDraftPlan(plan);
  const planSha = sha256(bytes);
  const generatedAt = central();
  writeFileSync(join(dir, 'plan.json'), bytes);
  writeFileSync(join(dir, 'plan.sha256'), `${planSha}  plan.json\n`);
  writeFileSync(join(dir, 'report.md'), renderDraftReport(plan, { planSha, generatedAt }));
  writeFileSync(
    join(dir, 'report.json'),
    JSON.stringify({ generatedAt, planSha, sources: plan.sources, summary: plan.summary, columns: plan.columns, sameDatabaseSuspected: plan.sameDatabaseSuspected, blocking: draftBlockingCount(plan) }, null, 2) + '\n'
  );
  console.log('Dry run only; nothing written to either database.');
  console.log(`Lev1 books ${plan.sources.lev1.rows}, Lev2 books ${plan.sources.lev2.rows}, Lev2 register numbers ${plan.sources.lev2Register.count}, guarded Lev2 rows ${plan.lev2Guard.length}`);
  console.log(Object.entries(plan.summary).map(([k, v]) => `${k} ${v}`).join(' | '));
  if (plan.columns.mismatches.length) console.log(`Column mismatches: ${plan.columns.mismatches.join('; ')}`);
  console.log(`plan:   ${join(dir, 'plan.json')}\nsha256: ${planSha}\nreport: ${join(dir, 'report.md')}`);
  console.log(DRAFT_BACKUP_REMINDER);
  if (plan.sameDatabaseSuspected) {
    console.log('STOP: Lev1 and Lev2 books are identical; they may be the same database.');
    return 4;
  }
  if (draftBlockingCount(plan) > 0) {
    console.log(`${draftBlockingCount(plan)} blocking rows or problems need VERT's ruling or a fix before apply.`);
    return 2;
  }
  return 0;
}

async function apply(args: Args): Promise<number> {
  console.log(DRAFT_BACKUP_REMINDER);
  if (typeof args.plan !== 'string') throw new ApplyRefusedError('--plan=<reviewed plan.json> is required.');
  if (typeof args['plan-sha'] !== 'string') throw new ApplyRefusedError('--plan-sha=<sha256 of the reviewed plan.json> is required.');
  const reviewedPlanBytes = readFileSync(args.plan, 'utf8');
  const reviewed = preflightDrafts(reviewedPlanBytes, args['plan-sha']);
  const lev1Url = env(ENV_LEV1);
  const admin = env(ENV_LEV2_ADMIN);
  const problems = checkDraftBackupFile(typeof args.backup === 'string' ? args.backup : undefined, {
    notOlderThanMs: statSync(args.plan).mtimeMs,
    expectedDbName: decodeURIComponent(new URL(admin).pathname.replace(/^\//, '')),
    expectedLev2: reviewed.sources.lev2,
  });
  if (problems.length) throw new ApplyRefusedError(problems.join(' '));
  if (dbIdentity(lev1Url) === dbIdentity(admin)) throw new ApplyRefusedError(`${ENV_LEV1} and ${ENV_LEV2_ADMIN} point at the same host and database.`);
  const lev1 = await readOnly<Awaited<ReturnType<typeof readLev1>>>(lev1Url, (tx) => readLev1(tx));
  const stamp = Date.now();
  const planDir = dirname(resolve(args.plan));
  const runner = prismaRunner(admin);
  try {
    const applyArgs = { reviewedPlanBytes, planSha: args['plan-sha'], lev1, lev2: runner };
    await checkFreshDraftPlanReadOnly(applyArgs);
    const intent = join(planDir, `apply-intent-${stamp}.json`);
    writeFileSync(intent, JSON.stringify({ startedAt: central(), planSha: args['plan-sha'], plannedInsertIds: plannedDraftInsertIds(reviewedPlanBytes) }, null, 2) + '\n');
    console.log(`Planned insert ids written to ${intent}`);
    const result = await applyDraftPlan(applyArgs);
    const manifest = join(planDir, `apply-manifest-${stamp}.json`);
    writeFileSync(manifest, JSON.stringify({ appliedAt: central(), planSha: result.planSha, insertedIds: result.insertedIds }, null, 2) + '\n');
    console.log(`Committed: inserted ${result.insertedIds.length} books in one transaction. Manifest: ${manifest}`);
    const live = await runner.transaction((tx) => readLev2(tx), { readOnly: true });
    return reportPostCommit(postCommitDraftProblems(live.rows, reviewed));
  } finally {
    await runner.close();
  }
}

function reportPostCommit(problems: string[]): number {
  if (problems.length) {
    console.error(`POST-COMMIT CHECK FAILED (see the runbook: quiet window, rollback SQL):\n- ${problems.join('\n- ')}`);
    return 5;
  }
  console.log('Post-commit check: every imported book matches Lev1, guarded Lev2 rows unchanged, no drafts-list twins.');
  return 0;
}

async function verify(args: Args): Promise<number> {
  if (typeof args.plan !== 'string') throw new ApplyRefusedError('--plan=<applied plan.json> is required for --verify.');
  const plan = JSON.parse(readFileSync(args.plan, 'utf8')) as DraftPlan;
  const live = await readOnly<Awaited<ReturnType<typeof readLev2>>>(env(ENV_LEV2_RO), (tx) => readLev2(tx));
  console.log(`Verify (read-only) of ${plan.items.filter((i) => i.disposition === 'INSERT').length} planned books and ${plan.lev2Guard.length} guarded rows against ${live.rows.length} Lev2 books.`);
  return reportPostCommit(postCommitDraftProblems(live.rows, plan));
}

/** Read-only: Lev2's own load path over the RO role, then the builder's print HTML. Never saves. */
async function openCheckMode(args: Args): Promise<number> {
  if (typeof args.plan !== 'string') throw new ApplyRefusedError('--plan=<applied plan.json> is required for --open-check.');
  const plan = JSON.parse(readFileSync(args.plan, 'utf8')) as DraftPlan;
  process.env.DATABASE_URL = poolerSafeUrl(env(ENV_LEV2_RO));
  delete process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
  delete process.env.LEVIATHAN_DRIVE_SA_JSON;
  const { loadBook } = await import('@/lib/draft-cabinet');
  const { renderLoadedBook } = await import('@/lib/drafts-import/open-render');
  const { prisma } = await import('@/lib/prisma');
  try {
    const results = await openCheck(plan, { loadBook: (n) => loadBook(n) as Promise<LoadedBook>, render: renderLoadedBook });
    for (const r of results) console.log(`${r.ok ? 'OK  ' : 'FAIL'} ${r.documentNumber} (${r.id}) html ${r.htmlBytes} bytes${r.problem ? ` - ${r.problem}` : ''}`);
    const bad = results.filter((r) => !r.ok).length;
    console.log(`Open check: ${results.length - bad} of ${results.length} imported books opened and rendered.`);
    return bad ? 5 : 0;
  } finally {
    await prisma.$disconnect();
  }
}

async function main(): Promise<number> {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log(readFileSync(new URL(import.meta.url), 'utf8').split('*/')[0]);
    return 0;
  }
  const modes = ['dry-run', 'apply', 'verify', 'open-check'].filter((m) => args[m]);
  if (modes.length > 1) throw new ApplyRefusedError('choose one of --dry-run, --apply, --verify or --open-check.');
  if (args.verify === true) return verify(args);
  if (args['open-check'] === true) return openCheckMode(args);
  return args.apply === true ? apply(args) : dryRun(args);
}

main().then(
  (code) => process.exit(code),
  (err: unknown) => {
    const msg = redact(err instanceof Error ? err.message : String(err), [process.env[ENV_LEV1], process.env[ENV_LEV2_RO], process.env[ENV_LEV2_ADMIN], process.env.DATABASE_URL]);
    console.error(err instanceof ApplyRefusedError ? `REFUSED: ${msg}` : `ERROR: ${msg}\nRe-run the dry-run to see the state.`);
    process.exit(err instanceof ApplyRefusedError ? 3 : 1);
  }
);
