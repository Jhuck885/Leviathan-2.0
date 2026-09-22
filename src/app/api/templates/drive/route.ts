import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { canRegisterOrSignIn } from '@/lib/auth-users';
import {
  DRIVE_TEMPLATES_FOLDER_ID,
  DRIVE_TEMPLATES_FOLDER_URL,
  driveTemplatesConfigured,
  listTemplatesFromDrive,
  saveTemplateToDrive,
  templateFileName,
} from '@/lib/drive-templates';

export const runtime = 'nodejs';

export async function GET() {
  const configured = driveTemplatesConfigured();
  if (!configured) {
    return NextResponse.json({
      configured: false,
      folderId: DRIVE_TEMPLATES_FOLDER_ID,
      folderUrl: DRIVE_TEMPLATES_FOLDER_URL,
      templates: [],
    });
  }
  try {
    const templates = await listTemplatesFromDrive();
    return NextResponse.json({
      configured: true,
      folderId: DRIVE_TEMPLATES_FOLDER_ID,
      folderUrl: DRIVE_TEMPLATES_FOLDER_URL,
      templates,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Drive list failed', configured: true },
      { status: 500 }
    );
  }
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
  if (!driveTemplatesConfigured()) {
    return NextResponse.json(
      {
        configured: false,
        folderId: DRIVE_TEMPLATES_FOLDER_ID,
        folderUrl: DRIVE_TEMPLATES_FOLDER_URL,
        message:
          'Share Leviathan/Templates with the service account and set GOOGLE_SERVICE_ACCOUNT_JSON.',
      },
      { status: 503 }
    );
  }
  try {
    const body = await req.json();
    const name = String(body.name || '').trim();
    const documentNumber = String(body.sourceDocumentNumber || body.documentNumber || '').trim();
    if (!name && !documentNumber) {
      return NextResponse.json({ error: 'name required' }, { status: 400 });
    }
    const fileName = templateFileName(name || documentNumber, documentNumber);
    const saved = await saveTemplateToDrive({
      fileName,
      body: {
        ...body,
        name,
        sourceDocumentNumber: documentNumber,
        savedAt: new Date().toISOString(),
        savedBy: session.user.email,
        fileName,
      },
    });
    return NextResponse.json({ ok: true, configured: true, ...saved });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Drive template save failed' },
      { status: 500 }
    );
  }
}
