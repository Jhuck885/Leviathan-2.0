import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { listBooks, saveBookFromEditor } from '@/lib/draft-cabinet';
import { NumberMovedError } from '@/lib/admin-number-edit';

export const runtime = 'nodejs';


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
    const saved = await saveBookFromEditor(session.user.email, body);
    return NextResponse.json({ draft: body, ...saved });
  } catch (err) {
    if (err instanceof NumberMovedError) {
      return NextResponse.json({ error: err.message, code: err.code, movedTo: err.to }, { status: 409 });
    }
    console.error('POST /api/drafts', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to save draft' },
      { status: 500 }
    );
  }
}
