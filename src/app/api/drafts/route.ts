import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { listBooks, saveBook } from '@/lib/draft-cabinet';
import { SupersededBookError, UnregisteredBookError } from '@/lib/draft-number-guard';
import { RegisterGateError } from '@/lib/register-new-book';
import { BookAccessError, BookDeletedError, BookStaleError, MasterStaleError } from '@/lib/book-access';
import { BodyFontSizeError } from '@/lib/om-body-typo';
import { BookIdentityError } from '@/lib/om-book-identity';
import { errorResponse, readJsonBody } from '@/lib/api-errors';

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
    return errorResponse('GET /api/drafts', err, 'Failed to load drafts');
  }
}

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const body = await readJsonBody(req);
    const saved = await saveBook(session.user.email, body, { requireRegisterRow: true });
    return NextResponse.json({ draft: body, ...saved });
  } catch (err) {
    if (err instanceof BodyFontSizeError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    if (err instanceof BookIdentityError) {
      return NextResponse.json({ error: err.message, code: err.code, stored: err.stored, incoming: err.incoming }, { status: 409 });
    }
    if (err instanceof BookDeletedError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: 404 });
    }
    if (err instanceof BookStaleError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: 409 });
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
    return errorResponse('POST /api/drafts', err, 'Failed to save draft');
  }
}
