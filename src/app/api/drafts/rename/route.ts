import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { loadBook, renameBook } from '@/lib/draft-cabinet';
import { checkNumberTarget, NumberTargetError } from '@/lib/om-number-target';
import { bookRole } from '@/lib/om-book-role';
import {
  BOOK_EXISTS_CODE,
  BOOK_EXISTS_MESSAGE,
  CURRENT_NUMBER_MESSAGE,
  CurrentNumberError,
  DRIVE_CHECK_MESSAGE,
  DriveCheckError,
  SupersededBookError,
  isBookExists,
  NoSavedBookError,
  REGISTER_CHECK_MESSAGE,
  RegisterCheckError,
} from '@/lib/draft-number-guard';
import { getPrismaDocumentRegisterRepository } from '@/repositories/implementations/prisma-document-register-repository';
import { RegisterGateError } from '@/lib/register-new-book';
import { assertBookAccess, BookAccessError, MasterKeepsKeyError, MasterStaleError } from '@/lib/book-access';
import { BodyFontSizeError } from '@/lib/om-body-typo';
import { BookIdentityError } from '@/lib/om-book-identity';
import { errorResponse, readJsonBody } from '@/lib/api-errors';

export const runtime = 'nodejs';


export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await readJsonBody(req);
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
    // Master keeps its key: decide before target-shape checks so the owner gets 409
    // (MASTER_KEEPS_KEY), not a 400 about the destination spelling.
    if (from !== to) {
      const current = await loadBook(from);
      if (current && bookRole(from, current) === 'master') {
        try {
          assertBookAccess(session.user.email, from, current, 'write');
        } catch (err) {
          if (err instanceof BookAccessError) return NextResponse.json(err.body, { status: err.status });
          throw err;
        }
        const keep = new MasterKeepsKeyError();
        return NextResponse.json({ error: keep.message, code: keep.code }, { status: 409 });
      }
    }
    const target = checkNumberTarget(from, to);
    if (!target.ok) {
      return NextResponse.json({ error: target.error }, { status: 400 });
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
          return NextResponse.json({ error: CURRENT_NUMBER_MESSAGE }, { status: 409 });
        }
      } catch (err) {
        console.error('POST /api/drafts/rename register check', err);
        return NextResponse.json({ error: REGISTER_CHECK_MESSAGE }, { status: 503 });
      }
    }

    const saved = await renameBook({ from, to, ctxPatch, email: session.user.email });
    return NextResponse.json({ ...saved, from, to });
  } catch (err) {
    if (err instanceof BodyFontSizeError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    if (err instanceof BookIdentityError) {
      return NextResponse.json({ error: err.message, code: err.code, stored: err.stored, incoming: err.incoming }, { status: 409 });
    }
    if (err instanceof BookAccessError) return NextResponse.json(err.body, { status: err.status });
    if (err instanceof MasterKeepsKeyError) return NextResponse.json({ error: err.message, code: err.code }, { status: 409 });
    if (err instanceof MasterStaleError) return NextResponse.json({ error: err.message, code: err.code }, { status: 409 });
    if (err instanceof NumberTargetError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    if (err instanceof NoSavedBookError) {
      return NextResponse.json({ error: err.message }, { status: 404 });
    }
    if (err instanceof CurrentNumberError) {
      return NextResponse.json({ error: CURRENT_NUMBER_MESSAGE }, { status: 409 });
    }
    if (err instanceof RegisterCheckError) {
      return NextResponse.json({ error: REGISTER_CHECK_MESSAGE }, { status: 503 });
    }
    if (isBookExists(err)) {
      return NextResponse.json({ error: BOOK_EXISTS_MESSAGE, code: BOOK_EXISTS_CODE }, { status: 409 });
    }
    if (err instanceof DriveCheckError) {
      return NextResponse.json({ error: DRIVE_CHECK_MESSAGE }, { status: 503 });
    }
    if (err instanceof SupersededBookError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: 409 });
    }
    // The new number could not get its register row: the book was not moved.
    if (err instanceof RegisterGateError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return errorResponse('POST /api/drafts/rename', err, 'Rename failed');
  }
}