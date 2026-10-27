import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { storeNewNumberedBook } from '@/lib/draft-cabinet';
import { SupersededBookError } from '@/lib/draft-number-guard';
import { RegisterGateError } from '@/lib/register-new-book';

export const runtime = 'nodejs';

/** Register & Open on an official template: adds the number's Current row and stores its book together. */
export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const body = await req.json();
    const saved = await storeNewNumberedBook(session.user.email, body && typeof body === 'object' ? body : {});
    return NextResponse.json(saved);
  } catch (err) {
    if (err instanceof RegisterGateError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    if (err instanceof SupersededBookError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: 409 });
    }
    console.error('POST /api/drafts/open-new', err);
    return NextResponse.json({ error: err instanceof Error ? err.message : 'The book was not stored.' }, { status: 500 });
  }
}
