import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { listBooks, saveBook } from '@/lib/draft-cabinet';
import { SupersededBookError, UnregisteredBookError } from '@/lib/draft-number-guard';
import { RegisterGateError } from '@/lib/register-new-book';
import { BookAccessError, MasterStaleError } from '@/lib/book-access';
import { bookMatchAmbiguousResponse } from '@/lib/book-match-ambiguous';

export const runtime = 'nodejs';


export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const listed = await listBooks(session.user.email);
    return NextResponse.json(listed);
  } catch (err) {
    console.error('GET /api/drafts', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to load drafts' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const body = await req.json();
    const saved = await saveBook(session.user.email, body, { requireRegisterRow: true });
    // draft mirrors the key saveBook wrote (stored spelling after loose resolve).
    const draft: Record<string, unknown> = { ...body, documentNumber: saved.documentNumber };
    if (draft.ctx && typeof draft.ctx === 'object' && !Array.isArray(draft.ctx)) {
      draft.ctx = {
        ...(draft.ctx as Record<string, unknown>),
        documentNumber: saved.documentNumber,
        num: saved.documentNumber,
      };
    }
    return NextResponse.json({ draft, ...saved });
  } catch (err) {
    const ambiguous = bookMatchAmbiguousResponse(err);
    if (ambiguous) return ambiguous;
    if (err instanceof MasterStaleError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: 409 });
    }
    if (err instanceof BookAccessError) return NextResponse.json(err.body, { status: err.status });
    if (err instanceof SupersededBookError) {
      return NextResponse.json(
        {
          error: err.message,
          code: err.code,
          currentRevision: err.currentRevision,
          ...(err.currentDocumentNumber ? { currentDocumentNumber: err.currentDocumentNumber } : {}),
        },
        { status: 409 }
      );
    }
    if (err instanceof UnregisteredBookError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: 409 });
    }
    if (err instanceof RegisterGateError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error('POST /api/drafts', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to save draft' },
      { status: 500 }
    );
  }
}
