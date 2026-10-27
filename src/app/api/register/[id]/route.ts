import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { REGISTER_REMOVE_FORBIDDEN_MESSAGE, isOwner } from '@/lib/owner';
import { isDatabaseConfigured } from '@/lib/prisma';
import { getPrismaDocumentRegisterRepository } from '@/repositories/implementations/prisma-document-register-repository';
import { BookMatchAmbiguousError } from '@/repositories/implementations/prisma-om-manual-repository';
import { deleteBook } from '@/lib/draft-cabinet';

export const runtime = 'nodejs';

type Ctx = { params: Promise<{ id: string }> };


export async function DELETE(_req: NextRequest, context: Ctx) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  // Deleting a register row is owner-only, the same check as Edit number.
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
    const row = await getPrismaDocumentRegisterRepository().getById(id);
    if (!row) {
      return NextResponse.json({ error: 'That register entry no longer exists.' }, { status: 404 });
    }
    // The same delete as the book's own Delete: its saved book goes too, so the number is free.
    await deleteBook(row.documentNumber, { rowId: row.id });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error('DELETE /api/register/[id]', err);
    const status = err instanceof BookMatchAmbiguousError ? 409 : 500;
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to delete' },
      { status }
    );
  }
}
