import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { deleteBook, loadBook } from '@/lib/draft-cabinet';
import { deleteLinkedBook } from '@/lib/om-master-ops';
import { isPlaceholderDocNumber } from '@/lib/om-unnumbered';
import { deleteDraftFromDrive, driveDraftsConfigured } from '@/lib/drive-drafts';
import { BOOK_DELETE_FORBIDDEN_MESSAGE, isOwner, OWNER_EMAIL } from '@/lib/owner';
import { bookAccess, MISSING_BOOK_BODY } from '@/lib/book-access';
import { bookRole } from '@/lib/om-book-role';
import { workingOf } from '@/lib/om-master-link';
import { masterPublicView, needsMasterPublicView } from '@/lib/master-public-view';
import { BookMatchAmbiguousError } from '@/repositories/implementations/prisma-om-manual-repository';

export const runtime = 'nodejs';

type Params = { params: Promise<{ documentNumber: string }> };

function ownerDisplayName(): string {
  const local = OWNER_EMAIL.split('@')[0] || 'the owner';
  return local;
}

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
    // A Working book is the owner's: anyone else gets the same answer as for a missing book,
    // plus workingUnavailable so the UI can offer Open Master (Designer #131 follow-up 3).
    if (!draft || !bookAccess(session.user.email, documentNumber, draft, 'read').ok) {
      if (draft && bookRole(documentNumber, draft) === 'working') {
        const ctx =
          draft.ctx && typeof draft.ctx === 'object' ? (draft.ctx as Record<string, unknown>) : {};
        const masterNumber = workingOf(ctx);
        return NextResponse.json(
          {
            ...MISSING_BOOK_BODY,
            workingUnavailable: {
              owner: ownerDisplayName(),
              ...(masterNumber ? { masterNumber } : {}),
            },
          },
          { status: 404 }
        );
      }
      return NextResponse.json(MISSING_BOOK_BODY, { status: 404 });
    }
    if (needsMasterPublicView(session.user.email, documentNumber, draft as Record<string, unknown>)) {
      return NextResponse.json({
        draft: masterPublicView(draft as Record<string, unknown>),
        database: true,
      });
    }
    return NextResponse.json({ draft, database: true });
  } catch (err) {
    console.error('GET /api/drafts/[id]', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to load draft' },
      { status: 500 }
    );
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
    console.error('DELETE /api/drafts/[id]', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to delete draft' },
      { status: err instanceof BookMatchAmbiguousError ? 409 : 500 }
    );
  }
}
