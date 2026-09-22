import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { DRIVE_DRAFTS_FOLDER_ID, DRIVE_DRAFTS_FOLDER_URL, draftFileName } from '@/lib/drive-cabinet';
import { driveDraftsConfigured, listDraftsFromDrive, saveDraftToDrive } from '@/lib/drive-drafts';

export const runtime = 'nodejs';

function driveNotReady() {
  return NextResponse.json(
    {
      drafts: [],
      database: false,
      source: 'none',
      driveConfigured: false,
      driveFolderId: DRIVE_DRAFTS_FOLDER_ID,
      driveFolderUrl: DRIVE_DRAFTS_FOLDER_URL,
      message:
        'Google Drive is not connected. Set GOOGLE_SERVICE_ACCOUNT_JSON on Vercel and share Leviathan/Drafts with the service account.',
    },
    { status: 503 }
  );
}

/** GET /api/drafts — list Drive drafts only. */
export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  if (!driveDraftsConfigured()) {
    return driveNotReady();
  }

  try {
    const drafts = await listDraftsFromDrive();
    return NextResponse.json({
      drafts,
      database: true,
      source: 'drive',
      driveConfigured: true,
      driveFolderId: DRIVE_DRAFTS_FOLDER_ID,
      driveFolderUrl: DRIVE_DRAFTS_FOLDER_URL,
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

  if (!driveDraftsConfigured()) {
    return driveNotReady();
  }

  try {
    const body = await req.json();
    const documentNumber = String(body.documentNumber || '').trim();
    if (!documentNumber) {
      return NextResponse.json({ error: 'documentNumber required' }, { status: 400 });
    }

    const drive = await saveDraftToDrive({
      documentNumber,
      body: {
        ...body,
        documentNumber,
        savedAt: new Date().toISOString(),
        savedBy: session.user.email,
        fileName: draftFileName(documentNumber),
      },
    });

    return NextResponse.json({
      ok: true,
      draft: body,
      database: true,
      source: 'drive',
      drive,
      driveConfigured: true,
      driveFolderId: DRIVE_DRAFTS_FOLDER_ID,
      driveFolderUrl: DRIVE_DRAFTS_FOLDER_URL,
    });
  } catch (err) {
    console.error('POST /api/drafts', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to save draft' },
      { status: 500 }
    );
  }
}
