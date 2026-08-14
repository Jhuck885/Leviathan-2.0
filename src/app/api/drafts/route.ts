import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { isDatabaseConfigured } from '@/lib/prisma';
import { getPrismaOmManualRepository } from '@/repositories/implementations/prisma-om-manual-repository';
import {
  isNeonDraftOwner,
  NEON_DRAFT_OWNER_EMAIL,
} from '@/lib/neon-draft-policy';

export const runtime = 'nodejs';

/** GET /api/drafts — purge non-owner rows, then list */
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
    // Free Neon: automatically drop anyone else's O&M drafts
    const purged = await repo.purgeDraftsNotOwnedBy(NEON_DRAFT_OWNER_EMAIL);
    const drafts = await repo.listSummaries(100);
    return NextResponse.json({
      drafts,
      database: true,
      purged,
      neonOwner: NEON_DRAFT_OWNER_EMAIL,
    });
  } catch (err) {
    console.error('GET /api/drafts', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to list drafts' },
      { status: 500 }
    );
  }
}

/** POST /api/drafts — only the Neon owner may write O&M drafts to Postgres */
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

  const email = session.user.email;

  // Hard lock: only owner consumes Neon storage for O&M drafts
  if (!isNeonDraftOwner(email)) {
    return NextResponse.json(
      {
        error: 'Neon draft storage is limited to the primary writer',
        message: `Only ${NEON_DRAFT_OWNER_EMAIL} can Save Draft to the server on the free Neon plan. Your work stays in this browser only until the internal Windows database is online.`,
        database: true,
        localOnly: true,
        neonOwner: NEON_DRAFT_OWNER_EMAIL,
      },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const documentNumber = String(body.documentNumber || '').trim();
    if (!documentNumber) {
      return NextResponse.json({ error: 'documentNumber required' }, { status: 400 });
    }

    const repo = getPrismaOmManualRepository();
    // Also sweep junk rows on every save
    await repo.purgeDraftsNotOwnedBy(NEON_DRAFT_OWNER_EMAIL);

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
