import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { isDatabaseConfigured } from '@/lib/prisma';
import { getPrismaOmManualRepository } from '@/repositories/implementations/prisma-om-manual-repository';
import {
  isNeonDraftOwner,
  NEON_DRAFT_OWNER_EMAIL,
} from '@/lib/neon-draft-policy';
import { DRIVE_DRAFTS_FOLDER_ID, draftFileName } from '@/lib/drive-cabinet';
import { driveDraftsConfigured, saveDraftToDrive } from '@/lib/drive-drafts';

export const runtime = 'nodejs';

/** GET /api/drafts — list only. Never delete rows here. */
export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  if (!isDatabaseConfigured()) {
    return NextResponse.json({
      drafts: [],
      database: false,
      driveFolderId: DRIVE_DRAFTS_FOLDER_ID,
      message: 'Live books belong in Drive/Drafts.',
    });
  }

  try {
    const repo = getPrismaOmManualRepository();
    const drafts = await repo.listSummaries(100);
    return NextResponse.json({
      drafts,
      database: true,
      purged: 0,
      neonOwner: NEON_DRAFT_OWNER_EMAIL,
      driveFolderId: DRIVE_DRAFTS_FOLDER_ID,
    });
  } catch (err) {
    console.error('GET /api/drafts', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to list drafts' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const email = session.user.email;

  try {
    const body = await req.json();
    const documentNumber = String(body.documentNumber || '').trim();
    if (!documentNumber) {
      return NextResponse.json({ error: 'documentNumber required' }, { status: 400 });
    }

    let drive: { fileId: string; name: string; folderId: string } | null = null;
    let driveError = '';
    if (driveDraftsConfigured()) {
      try {
        drive = await saveDraftToDrive({
          documentNumber,
          body: {
            ...body,
            savedAt: new Date().toISOString(),
            savedBy: email,
            fileName: draftFileName(documentNumber),
          },
        });
      } catch (err) {
        driveError = err instanceof Error ? err.message : 'Drive save failed';
      }
    } else {
      driveError = 'GOOGLE_SERVICE_ACCOUNT_JSON is not set on Vercel';
    }

    let saved = null;
    let neonError = '';
    if (isDatabaseConfigured() && isNeonDraftOwner(email)) {
      try {
        const repo = getPrismaOmManualRepository();
        const ctxIn = body.ctx && typeof body.ctx === 'object' ? { ...body.ctx } : {};
        if (body.sectionOverrides && typeof body.sectionOverrides === 'object') {
          (ctxIn as Record<string, unknown>).sectionOverrides = body.sectionOverrides;
        }
        saved = await repo.saveFull({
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
      } catch (err) {
        neonError = err instanceof Error ? err.message : 'Neon save failed';
      }
    }

    const ok = !!(drive || saved);
    return NextResponse.json({
      draft: saved || body,
      database: ok,
      source: drive ? 'drive' : saved ? 'neon' : 'none',
      drive,
      driveConfigured: driveDraftsConfigured(),
      driveFolderId: DRIVE_DRAFTS_FOLDER_ID,
      driveFolderUrl: 'https://drive.google.com/drive/folders/' + DRIVE_DRAFTS_FOLDER_ID,
      driveError: driveError || undefined,
      neonError: neonError || undefined,
    });
  } catch (err) {
    console.error('POST /api/drafts', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to save draft' },
      { status: 500 }
    );
  }
}
