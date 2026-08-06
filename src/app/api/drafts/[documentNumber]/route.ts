import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { isDatabaseConfigured } from '@/lib/prisma';
import { getPrismaOmManualRepository } from '@/repositories/implementations/prisma-om-manual-repository';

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

  if (!isDatabaseConfigured()) {
    return NextResponse.json({ draft: null, database: false });
  }

  try {
    const repo = getPrismaOmManualRepository();
    const draft = await repo.getFull(documentNumber);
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

  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: 'DATABASE_URL not configured' }, { status: 503 });
  }

  try {
    const repo = getPrismaOmManualRepository();
    await repo.delete(documentNumber);
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error('DELETE /api/drafts/[id]', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to delete draft' },
      { status: 500 }
    );
  }
}
