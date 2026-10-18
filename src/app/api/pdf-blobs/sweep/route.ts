import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { del, list } from '@vercel/blob';
import { authOptions } from '@/lib/auth';
import { prisma, isDatabaseConfigured } from '@/lib/prisma';
import { isRegisterAdmin } from '@/lib/register-admin';
import { PDF_BLOB_NOT_CONFIGURED, pdfBlobConfigured } from '@/lib/pdf-blob-config';
import { SWEEP_CONFIRM, SWEEP_PREFIX, cronAuthorized, runSweep, type SweepDeps } from '@/lib/pdf-blob-sweep';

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
  log: (msg) => console.info(msg),
};

async function sweep(dryRun: boolean, force: boolean) {
  if (!pdfBlobConfigured()) return NextResponse.json({ error: PDF_BLOB_NOT_CONFIGURED }, { status: 503 });
  try {
    const report = await runSweep(deps, { dryRun, force });
    return NextResponse.json(report, { status: report.aborted ? 409 : 200 });
  } catch (err) {
    console.error('om-pdfs sweep failed:', err instanceof Error ? err.message : 'error');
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
