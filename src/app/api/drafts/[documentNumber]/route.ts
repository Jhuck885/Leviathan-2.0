import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { deleteBook, loadBook } from '@/lib/draft-cabinet';

export const runtime = 'nodejs';

type Params = { params: Promise<{ documentNumber: string }> };

/** GET /api/drafts/[documentNumber] */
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
    if (!draft) {
      return NextResponse.json({ draft: null, database: true }, { status: 404 });
    }
    return NextResponse.json({ draft, database: true });
  } catch (err) {
    console.error('GET /api/drafts/[id]', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to load draft' },
      { status: 500 }
    );
  }
}

/** DELETE /api/drafts/[documentNumber] */
export async function DELETE(_req: NextRequest, { params }: Params) {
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
    const ok = await deleteBook(documentNumber);
    if (!ok) {
      return NextResponse.json({ error: `No saved book for ${documentNumber}` }, { status: 404 });
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error('DELETE /api/drafts/[id]', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to delete draft' },
      { status: 500 }
    );
  }
}
