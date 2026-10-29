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
import { bookMatchAmbiguousResponse } from '@/lib/book-match-ambiguous';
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
    const asked = String(body.documentNumber || '').trim();
    if (!asked) {
      return NextResponse.json({ error: 'documentNumber required' }, { status: 400 });
    }
    const owner = isOwner(session.user.email);
    const stored = await loadBook(asked);
    // Write under the stored spelling when loose match found one row (same rule as saveBook).
    const documentNumber = String(stored?.documentNumber ?? '').trim() || asked;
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
    const driveBody = {
      ...body,
      documentNumber,
      ...(ctx === undefined
        ? {}
        : {
            ctx:
              ctx && typeof ctx === 'object' && !Array.isArray(ctx)
                ? { ...(ctx as Record<string, unknown>), documentNumber, num: documentNumber }
                : ctx,
          }),
      savedAt: new Date().toISOString(),
      savedBy: session.user.email,
      fileName: draftFileName(documentNumber),
    };
    const saved = await saveDraftToDrive({
      documentNumber,
      body: driveBody,
    });
    return NextResponse.json({ ok: true, configured: true, documentNumber, ...saved });
  } catch (err) {
    const ambiguous = bookMatchAmbiguousResponse(err);
    if (ambiguous) return ambiguous;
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
