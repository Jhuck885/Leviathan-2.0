import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { renameBook } from '@/lib/draft-cabinet';
import { parseDocumentNumber } from '@/domain/document-number';
import { isPlaceholderDocNumber } from '@/lib/om-unnumbered';
import { ASSIGN_INVALID_MESSAGE } from '@/lib/om-assign-number';
import { BOOK_EXISTS_CODE, BOOK_EXISTS_MESSAGE, DRIVE_CHECK_MESSAGE, DriveCheckError, isBookExists } from '@/lib/draft-number-guard';
import { getPrismaDocumentRegisterRepository } from '@/repositories/implementations/prisma-document-register-repository';

export const runtime = 'nodejs';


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
    if (from !== to && isPlaceholderDocNumber(to)) {
      return NextResponse.json(
        { error: 'A book cannot be moved to an unnumbered key.' },
        { status: 400 }
      );
    }
    if (from !== to && isPlaceholderDocNumber(from) && !parseDocumentNumber(to)) {
      return NextResponse.json({ error: ASSIGN_INVALID_MESSAGE }, { status: 400 });
    }
    if (from === to && Object.keys(ctxPatch).length === 0) {
      return NextResponse.json(
        { error: 'New document number is the same as the current one.' },
        { status: 400 }
      );
    }

    if (from !== to) {
      try {
        const row = await getPrismaDocumentRegisterRepository().getByDocumentNumber(from);
        if (row?.status === 'Current') {
          return NextResponse.json(
            {
              error:
                'This number is Current. Issue the next revision. Correcting the number is only for a draft that was never issued.',
            },
            { status: 409 }
          );
        }
      } catch (err) {
        console.error('POST /api/drafts/rename register check', err);
        return NextResponse.json(
          { error: 'Could not check the register. The number was not changed.' },
          { status: 503 }
        );
      }
    }

    const saved = await renameBook({ from, to, ctxPatch, email: session.user.email });
    return NextResponse.json({ ...saved, from, to });
  } catch (err) {
    if (isBookExists(err)) {
      return NextResponse.json({ error: BOOK_EXISTS_MESSAGE, code: BOOK_EXISTS_CODE }, { status: 409 });
    }
    if (err instanceof DriveCheckError) {
      return NextResponse.json({ error: DRIVE_CHECK_MESSAGE }, { status: 503 });
    }
    console.error('POST /api/drafts/rename', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Rename failed' },
      { status: 500 }
    );
  }
}