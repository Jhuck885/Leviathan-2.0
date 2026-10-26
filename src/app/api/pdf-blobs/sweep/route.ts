import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { del, list } from '@vercel/blob';
import { authOptions } from '@/lib/auth';
import { prisma, isDatabaseConfigured } from '@/lib/prisma';
import { isRegisterAdmin } from '@/lib/register-admin';
import { PDF_BLOB_NOT_CONFIGURED, pdfBlobConfigured } from '@/lib/pdf-blob-config';
import {
  SWEEP_CONFIRM,
  SWEEP_PREFIX,
  cronAuthorized,
  redactAuditText,
  runSweep,
  sweepAuditRecord,
  type SweepDeps,
} from '@/lib/pdf-blob-sweep';

export const runtime = 'nodejs';
export const maxDuration = 60;

async function loadDrafts(): Promise<unknown[]> {
  if (!isDatabaseConfigured()) throw new Error('Database is not configured');
  const out: unknown[] = [];
  let cursor: string | undefined;
  for (;;) {
    const rows = await prisma.omManualDraft.findMany({
      select: { id: true, ctx: true, fields: true, customSections: true, mediaMap: true, cover: true, revisionRows: true },
      orderBy: { id: 'asc' },
      take: 200,
      ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
    });
    out.push(...rows);
    if (rows.length < 200) return out;
    cursor = rows[rows.length - 1].id;
  }
}

const deps: SweepDeps = {
  listPage: async (cursor) => {
    const res = await list({ prefix: SWEEP_PREFIX, cursor, limit: 1000 });
    return { blobs: res.blobs, cursor: res.cursor, hasMore: res.hasMore };
  },
  loadDrafts,
  del: (paths) => del(paths),
  // Throws when the database or the SweepAudit table is missing; runSweep then refuses real deletes.
  audit: {
    write: async (rec) => {
      if (!isDatabaseConfigured()) throw new Error('Database is not configured');
      return (await prisma.sweepAudit.create({ data: rec, select: { id: true } })).id;
    },
    finish: async (id, rec) => {
      await prisma.sweepAudit.update({ where: { id }, data: rec });
    },
  },
  log: (msg) => console.info(msg),
};

async function sweep(dryRun: boolean, force: boolean) {
  if (!pdfBlobConfigured()) return NextResponse.json({ error: PDF_BLOB_NOT_CONFIGURED }, { status: 503 });
  const startedAt = new Date();
  try {
    const report = await runSweep(deps, { dryRun, force });
    return NextResponse.json(report, { status: report.aborted ? 409 : 200 });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'error';
    console.error('om-pdfs sweep failed:', message);
    const empty = { dryRun, scanned: 0, referenced: 0, tooNew: 0, outsidePrefix: 0, draftRows: 0, orphans: [], deleted: [] };
    const failed = sweepAuditRecord({ ...empty, errors: ['sweep failed: ' + message] }, { dryRun, force }, startedAt, new Date());
    await deps.audit.write(failed).catch((e) =>
      console.error('om-pdfs sweep audit write failed:', redactAuditText(e instanceof Error ? e.message : 'error'))
    );
    return NextResponse.json({ error: 'Sweep failed; nothing was deleted after the error.' }, { status: 500 });
  }
}

async function adminCheck(): Promise<NextResponse | null> {
  const session = await getServerSession(authOptions);
  const email = session?.user?.email;
  if (!email) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (!isRegisterAdmin(email)) return NextResponse.json({ error: 'Admins only' }, { status: 403 });
  return null;
}

/** Vercel Cron (Bearer CRON_SECRET) runs the sweep; an admin session GET is always a dry run. */
export async function GET(req: NextRequest) {
  const auth = req.headers.get('authorization');
  if (auth !== null) {
    if (!cronAuthorized(auth)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    return sweep(req.nextUrl.searchParams.get('dry') === '1', false);
  }
  const denied = await adminCheck();
  if (denied) return denied;
  return sweep(true, false);
}

/** Admin only. Deletes only with { dry: false, confirm: 'SWEEP' }; force skips the breaker. */
export async function POST(req: NextRequest) {
  const denied = await adminCheck();
  if (denied) return denied;
  let body: { dry?: unknown; confirm?: unknown; force?: unknown } = {};
  try {
    body = await req.json();
  } catch {
    body = {};
  }
  const live = body.dry === false && body.confirm === SWEEP_CONFIRM;
  return sweep(!live, live && body.force === true);
}
