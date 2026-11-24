import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { deleteBook, loadBook, supersededOnOpen } from '@/lib/draft-cabinet';
import { deleteLinkedBook } from '@/lib/om-master-ops';
import { isPlaceholderDocNumber } from '@/lib/om-unnumbered';
import { deleteDraftFromDrive, driveDraftsConfigured } from '@/lib/drive-drafts';
import { BOOK_DELETE_FORBIDDEN_MESSAGE, isOwner } from '@/lib/owner';
import { bookAccess, MISSING_BOOK_BODY } from '@/lib/book-access';
import { masterPublicView, needsMasterPublicView } from '@/lib/master-public-view';
import { BookMatchAmbiguousError } from '@/repositories/implementations/prisma-om-manual-repository';
import { errorResponse } from '@/lib/api-errors';

export const runtime = 'nodejs';

type Params = { params: Promise<{ documentNumber: string }> };

export async function GET(_req: NextRequest, { params }: Params) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { documentNumber: raw } = await params;
  const documentNumber = decodeURIComponent(raw || '').trim();
  if (!documentNumber) {
    return NextResponse.json({ error: 'documentNumber required' }, { status: 400 });
  }

  try {
    const draft = await loadBook(documentNumber);
    // Non-owner Working (and any other denied read) matches a missing book exactly — PLAN D1/G2.
    // Working-unavailable UX is driven from the client's own context, never from this body.
    if (!draft || !bookAccess(session.user.email, documentNumber, draft, 'read').ok) {
      return NextResponse.json(MISSING_BOOK_BODY, { status: 404 });
    }
    if (needsMasterPublicView(session.user.email, documentNumber, draft as Record<string, unknown>)) {
      return NextResponse.json({
        draft: masterPublicView(draft as Record<string, unknown>),
        database: true,
      });
    }
    // A superseded revision says so on open, so the builder shows it read-only before any save.
    const superseded = await supersededOnOpen(documentNumber);
    return NextResponse.json({ draft, database: true, ...(superseded ? { superseded } : {}) });
  } catch (err) {
    return errorResponse('GET /api/drafts/[id]', err, 'Failed to load draft');
  }
}


export async function DELETE(_req: NextRequest, { params }: Params) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  // Deleting a book (and its register row) is owner-only, the same check as removing a register row.
  if (!isOwner(session.user.email)) {
    return NextResponse.json({ error: BOOK_DELETE_FORBIDDEN_MESSAGE }, { status: 403 });
  }

  const { documentNumber: raw } = await params;
  const documentNumber = decodeURIComponent(raw || '').trim();
  if (!documentNumber) {
    return NextResponse.json({ error: 'documentNumber required' }, { status: 400 });
  }

  try {
    // Placeholder Master/Working deletes take the Master advisory lock so they
    // don't race Publish or Make Working copy. Drive mirror is cleared after.
    let ok = false;
    if (isPlaceholderDocNumber(documentNumber)) {
      ok = await deleteLinkedBook(session.user.email, documentNumber);
      if (ok && driveDraftsConfigured()) {
        try {
          await deleteDraftFromDrive(documentNumber);
        } catch (err) {
          console.error('DELETE Drive after linked book', err);
        }
      }
    } else {
      ok = await deleteBook(documentNumber);
    }
    if (!ok) {
      return NextResponse.json({ error: `No saved book for ${documentNumber}` }, { status: 404 });
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    if (err instanceof BookMatchAmbiguousError) return NextResponse.json({ error: err.message }, { status: 409 });
    return errorResponse('DELETE /api/drafts/[id]', err, 'Failed to delete draft');
  }
}
