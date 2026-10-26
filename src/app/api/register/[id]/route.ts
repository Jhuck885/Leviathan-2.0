import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { REGISTER_REMOVE_FORBIDDEN_MESSAGE, isOwner } from '@/lib/owner';
import { isDatabaseConfigured } from '@/lib/prisma';
import { getPrismaDocumentRegisterRepository } from '@/repositories/implementations/prisma-document-register-repository';

export const runtime = 'nodejs';

type Ctx = { params: Promise<{ id: string }> };


export async function DELETE(_req: NextRequest, context: Ctx) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  // Removing a register row is owner-only, the same check as Edit number.
  if (!isOwner(session.user.email)) {
    return NextResponse.json({ error: REGISTER_REMOVE_FORBIDDEN_MESSAGE }, { status: 403 });
  }

  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: 'DATABASE_URL not configured' }, { status: 503 });
  }

  try {
    const { id } = await context.params;
    if (!id) {
      return NextResponse.json({ error: 'id required' }, { status: 400 });
    }
    const repo = getPrismaDocumentRegisterRepository();
    await repo.remove(id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error('DELETE /api/register/[id]', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to remove' },
      { status: 500 }
    );
  }
}
