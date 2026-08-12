import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { isDatabaseConfigured } from '@/lib/prisma';
import { getPrismaOmManualRepository } from '@/repositories/implementations/prisma-om-manual-repository';

export const runtime = 'nodejs';

/** GET /api/drafts — list recent drafts for all authenticated writers */
export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  if (!isDatabaseConfigured()) {
    return NextResponse.json({
      drafts: [],
      database: false,
      message: 'DATABASE_URL not set — drafts are local-only until Postgres is connected.',
    });
  }

  try {
    const repo = getPrismaOmManualRepository();
    const drafts = await repo.listSummaries(100);
    return NextResponse.json({ drafts, database: true });
  } catch (err) {
    console.error('GET /api/drafts', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to list drafts' },
      { status: 500 }
    );
  }
}

/** POST /api/drafts — upsert full draft payload (always editable draft) */
export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      {
        error: 'DATABASE_URL not configured',
        message: 'Add Neon/Vercel Postgres DATABASE_URL, then run prisma db push.',
      },
      { status: 503 }
    );
  }

  try {
    const body = await req.json();
    const documentNumber = String(body.documentNumber || '').trim();
    if (!documentNumber) {
      return NextResponse.json({ error: 'documentNumber required' }, { status: 400 });
    }

    const email = session.user.email;
    const repo = getPrismaOmManualRepository();

    // Persist sectionOverrides on the draft root if provided (also keep nested under ctx for older loaders)
    const ctxIn = body.ctx && typeof body.ctx === 'object' ? { ...body.ctx } : {};
    if (body.sectionOverrides && typeof body.sectionOverrides === 'object') {
      (ctxIn as Record<string, unknown>).sectionOverrides = body.sectionOverrides;
    }

    const saved = await repo.saveFull({
      documentNumber,
      templateId: body.templateId || 'flowtronex-ps-standard',
      ctx: ctxIn,
      fields: body.fields || {},
      customSections: body.customSections || {},
      mediaMap: body.mediaMap || {},
      cover: body.cover || {},
      revisionRows: Array.isArray(body.revisionRows) ? body.revisionRows : [],
      // Always draft — writers can always re-open and edit. No lock/final mode yet.
      status: 'draft',
      createdBy: email,
      updatedBy: email,
    });

    return NextResponse.json({ draft: saved, database: true });
  } catch (err) {
    console.error('POST /api/drafts', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to save draft' },
      { status: 500 }
    );
  }
}
