import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { parseDocumentNumber } from '@/domain/document-number';
import { copyBookToNewNumber } from '@/lib/draft-cabinet';
import { NumberTargetError } from '@/lib/om-number-target';
import { RegisterGateError } from '@/lib/register-new-book';
import { BookAccessError } from '@/lib/book-access';
import { BodyFontSizeError } from '@/lib/om-body-typo';
import { errorResponse, readJsonBody, PublicError } from '@/lib/api-errors';

export const runtime = 'nodejs';


export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await readJsonBody(req);
    const from = String(body.from || '').trim();
    const to = String(body.to || '').trim();
    if (!parseDocumentNumber(to)) {
      return NextResponse.json(
        { error: 'Enter a full MCI document number for the copy.' },
        { status: 400 }
      );
    }
    const saved = await copyBookToNewNumber({
      from,
      to,
      email: session.user.email,
    });
    return NextResponse.json({ ...saved, from, to });
  } catch (err) {
    if (err instanceof BodyFontSizeError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    if (err instanceof BookAccessError) return NextResponse.json(err.body, { status: err.status });
    if (err instanceof NumberTargetError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    // The new number could not get its register row: no copy was stored.
    if (err instanceof RegisterGateError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    if (err instanceof PublicError && /already/i.test(err.message)) {
      return NextResponse.json({ error: err.message }, { status: 409 });
    }
    return errorResponse('POST /api/drafts/copy', err, 'Could not copy the book.');
  }
}
