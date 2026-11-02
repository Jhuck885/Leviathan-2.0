import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { canRegisterOrSignIn } from '@/lib/auth-users';
import { DRIVE_DRAFTS_FOLDER_ID, draftFileName } from '@/lib/drive-cabinet';
import { driveDraftsConfigured, saveDraftToDrive } from '@/lib/drive-drafts';
import { checkRegisterBeforeStore, loadBook, nonOwnerCtx } from '@/lib/draft-cabinet';
import { isOwner } from '@/lib/owner';
import { SupersededBookError, UnregisteredBookError } from '@/lib/draft-number-guard';
import { RegisterGateError } from '@/lib/register-new-book';
import { assertBookAccess, BookAccessError, MasterStaleError } from '@/lib/book-access';
import { applyBodyFontSizeOnWrite, BodyFontSizeError } from '@/lib/om-body-typo';
import { bookRole, looksPlaceholder } from '@/lib/om-book-role';
import { preserveLinkCtx, WORKING_OF_KEY } from '@/lib/om-master-link';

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
    const owner = isOwner(session.user.email);
    const stored = await loadBook(documentNumber);
    // As in Save Draft: Working books are the owner's, Masters read-only, new unnumbered keys owner-only.
    if (!owner && looksPlaceholder(documentNumber)) assertBookAccess(session.user.email, documentNumber, stored, 'write');
    // The same register rules as Save Draft: no book on a number that is not on the register.
    await checkRegisterBeforeStore(documentNumber);
    // Master is the owner's label, as in Save Draft: anyone else keeps the stored label.
    // Leaving ctx out, or sending one that is not an object, cannot clear a stored label either.
    // Owner placeholder: link keys are server-owned (Publish / Make Working copy), same as saveBook.
    let ctx = body.ctx;
    if (!owner) {
      ctx = nonOwnerCtx(documentNumber, body.ctx, stored);
    } else if (looksPlaceholder(documentNumber)) {
      const rawCtx =
        body.ctx && typeof body.ctx === 'object' && !Array.isArray(body.ctx)
          ? { ...(body.ctx as Record<string, unknown>) }
          : {};
      const storedCtx =
        stored?.ctx && typeof stored.ctx === 'object' ? (stored.ctx as Record<string, unknown>) : null;
      const nextCtx = preserveLinkCtx(rawCtx, storedCtx);
      if (bookRole(documentNumber, stored) === 'master' || storedCtx?.manualStatus === 'Master') {
        nextCtx.manualStatus = 'Master';
        delete nextCtx[WORKING_OF_KEY];
      }
      ctx = nextCtx;
    }
    if (ctx && typeof ctx === 'object' && !Array.isArray(ctx)) {
      applyBodyFontSizeOnWrite(ctx as Record<string, unknown>);
    }
    const saved = await saveDraftToDrive({
      documentNumber,
      body: {
        ...body,
        ...(ctx === undefined ? {} : { ctx }),
        savedAt: new Date().toISOString(),
        savedBy: session.user.email,
        fileName: draftFileName(documentNumber),
      },
    });
    return NextResponse.json({ ok: true, configured: true, ...saved });
  } catch (err) {
    if (err instanceof BodyFontSizeError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    if (err instanceof MasterStaleError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: 409 });
    }
    if (err instanceof BookAccessError) return NextResponse.json(err.body, { status: err.status });
    if (err instanceof SupersededBookError || err instanceof UnregisteredBookError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: 409 });
    }
    if (err instanceof RegisterGateError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Drive save failed' },
      { status: 500 }
    );
  }
}
