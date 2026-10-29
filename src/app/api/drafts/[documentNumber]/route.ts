import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { deleteBook, isTemplateNumber, loadBook, revisionAfter } from '@/lib/draft-cabinet';
import { deleteLinkedBook } from '@/lib/om-master-ops';
import { isPlaceholderDocNumber } from '@/lib/om-unnumbered';
import { deleteDraftFromDrive, driveDraftsConfigured } from '@/lib/drive-drafts';
import { BOOK_DELETE_FORBIDDEN_MESSAGE, isOwner } from '@/lib/owner';
import { bookAccess, MISSING_BOOK_BODY } from '@/lib/book-access';
import { masterPublicView, needsMasterPublicView } from '@/lib/master-public-view';
import { bookMatchAmbiguousResponse } from '@/lib/book-match-ambiguous';
import { getPrismaDocumentRegisterRepository } from '@/repositories/implementations/prisma-document-register-repository';
import { isDatabaseConfigured } from '@/lib/prisma';
import { supersededMessage } from '@/lib/draft-number-guard';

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
    // Numbered books: tell the builder when the register row is Superseded so it can open
    // read-only (AutoSave off, no save attempts) before any POST fires.
    let register: { status: string; currentRevision?: string; currentDocumentNumber?: string; message?: string } | null =
      null;
    if (
      isDatabaseConfigured() &&
      !isPlaceholderDocNumber(documentNumber) &&
      !isTemplateNumber(documentNumber)
    ) {
      try {
        const entry = await getPrismaDocumentRegisterRepository().getByDocumentNumber(documentNumber);
        if (entry?.status === 'Superseded') {
          const currentRevision = await revisionAfter(entry);
          const current = entry.baseKey
            ? await getPrismaDocumentRegisterRepository().getCurrentByBaseKey(entry.baseKey)
            : null;
          register = {
            status: 'Superseded',
            currentRevision: currentRevision || undefined,
            currentDocumentNumber: current?.documentNumber || entry.supersededBy || undefined,
            message: supersededMessage(currentRevision),
          };
        } else if (entry) {
          register = { status: entry.status };
        }
      } catch (err) {
        console.error('GET /api/drafts/[id] register', err);
      }
    }
    if (needsMasterPublicView(session.user.email, documentNumber, draft as Record<string, unknown>)) {
      return NextResponse.json({
        draft: masterPublicView(draft as Record<string, unknown>),
        database: true,
        ...(register ? { register } : {}),
      });
    }
    return NextResponse.json({ draft, database: true, ...(register ? { register } : {}) });
  } catch (err) {
    const ambiguous = bookMatchAmbiguousResponse(err);
    if (ambiguous) return ambiguous;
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
    const ambiguous = bookMatchAmbiguousResponse(err);
    if (ambiguous) return ambiguous;
    console.error('DELETE /api/drafts/[id]', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to delete draft' },
      { status: 500 }
    );
  }
}
