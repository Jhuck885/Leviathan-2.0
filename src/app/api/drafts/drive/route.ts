import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { canRegisterOrSignIn } from '@/lib/auth-users';
import { DRIVE_DRAFTS_FOLDER_ID, draftFileName } from '@/lib/drive-cabinet';
import { driveDraftsConfigured, saveDraftToDrive } from '@/lib/drive-drafts';

export const runtime = 'nodejs';

export async function GET() {
  return NextResponse.json({
    configured: driveDraftsConfigured(),
    folderId: DRIVE_DRAFTS_FOLDER_ID,
    folderUrl: 'https://drive.google.com/drive/folders/' + DRIVE_DRAFTS_FOLDER_ID,
  });
}

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const gate = canRegisterOrSignIn(session.user.email);
  if (!gate.ok) {
    return NextResponse.json({ error: gate.reason }, { status: 403 });
  }
  if (!driveDraftsConfigured()) {
    return NextResponse.json(
      {
        configured: false,
        folderId: DRIVE_DRAFTS_FOLDER_ID,
        folderUrl: 'https://drive.google.com/drive/folders/' + DRIVE_DRAFTS_FOLDER_ID,
        message:
          'Drive cabinet is Leviathan/Drafts. Add GOOGLE_SERVICE_ACCOUNT_JSON on Vercel and share that folder with the service account.',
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
    const saved = await saveDraftToDrive({
      documentNumber,
      body: {
        ...body,
        savedAt: new Date().toISOString(),
        savedBy: session.user.email,
        fileName: draftFileName(documentNumber),
      },
    });
    return NextResponse.json({ ok: true, configured: true, ...saved });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Drive save failed' },
      { status: 500 }
    );
  }
}
