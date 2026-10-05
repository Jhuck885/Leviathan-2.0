import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { parseDocumentNumber } from '@/domain/document-number';
import { copyBookToNewNumber } from '@/lib/draft-cabinet';

export const runtime = 'nodejs';

/** POST /api/drafts/copy — second draft. The source number stays Current. */
export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await req.json();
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
    console.error('POST /api/drafts/copy', err);
    const message = err instanceof Error ? err.message : 'Could not copy the book.';
    const status = /already/i.test(message) ? 409 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
