import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { storeNewNumberedBook } from '@/lib/draft-cabinet';
import { SupersededBookError } from '@/lib/draft-number-guard';
import { RegisterGateError } from '@/lib/register-new-book';
import { BodyFontSizeError } from '@/lib/om-body-typo';
import { errorResponse, readJsonBody } from '@/lib/api-errors';

export const runtime = 'nodejs';

/**
 * Register & Open: adds the number's Current row and stores its book together. With ?row=existing
 * (a register row's O&M button) the number's Current row must already be on the register.
 */
export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const body = await readJsonBody(req);
    const existingRow = new URL(req.url).searchParams.get('row') === 'existing';
    const saved = await storeNewNumberedBook(session.user.email, body && typeof body === 'object' ? body : {}, { existingRow });
    return NextResponse.json(saved);
  } catch (err) {
    if (err instanceof BodyFontSizeError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    if (err instanceof RegisterGateError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    if (err instanceof SupersededBookError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: 409 });
    }
    return errorResponse('POST /api/drafts/open-new', err, 'The book was not stored. Try again.');
  }
}
