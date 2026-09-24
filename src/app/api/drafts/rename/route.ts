import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { renameBook } from '@/lib/draft-cabinet';

export const runtime = 'nodejs';

/** POST /api/drafts/rename — new document number, same book. */
export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await req.json();
    const from = String(body.from || '').trim();
    const to = String(body.to || '').trim();
    const ctxPatch =
      body.ctx && typeof body.ctx === 'object' ? (body.ctx as Record<string, unknown>) : {};

    if (!from || !to) {
      return NextResponse.json(
        { error: 'Both "from" and "to" document numbers are required.' },
        { status: 400 }
      );
    }
    if (from === to && Object.keys(ctxPatch).length === 0) {
      return NextResponse.json(
        { error: 'New document number is the same as the current one.' },
        { status: 400 }
      );
    }

    const saved = await renameBook({ from, to, ctxPatch, email: session.user.email });
    return NextResponse.json({ ...saved, from, to });
  } catch (err) {
    console.error('POST /api/drafts/rename', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Rename failed' },
      { status: 500 }
    );
  }
}
