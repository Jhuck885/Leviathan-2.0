import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { listBooks, saveBook } from '@/lib/draft-cabinet';

export const runtime = 'nodejs';

/** GET /api/drafts — books you can reopen, by document number. */
export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const listed = await listBooks();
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
    const saved = await saveBook(session.user.email, body);
    return NextResponse.json({ draft: body, ...saved });
  } catch (err) {
    console.error('POST /api/drafts', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to save draft' },
      { status: 500 }
    );
  }
}
