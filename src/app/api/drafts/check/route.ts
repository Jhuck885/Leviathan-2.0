import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { isTemplateNumber, loadBook } from '@/lib/draft-cabinet';
import { looksPlaceholder } from '@/lib/om-book-role';
import { SAVE_FIRST_CODE, SAVE_FIRST_MESSAGE, checkBook, checkPasses, sameSaveStamp } from '@/lib/om-issue-check';
import { seededAbcPhrases } from '@/lib/om-template-placeholders';
import { bookMatchAmbiguousResponse } from '@/lib/book-match-ambiguous';

export const runtime = 'nodejs';

/**
 * Check: GET /api/drafts/check?n=<number>&savedAt=<the save the page holds>. Read-only. Runs on the
 * stored book only, and only when it is the save the page holds (else 409 "Save Draft first").
 */
export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const url = new URL(req.url);
  const documentNumber = String(url.searchParams.get('n') || '').trim();
  if (!documentNumber) {
    return NextResponse.json({ error: 'n required' }, { status: 400 });
  }
  if (looksPlaceholder(documentNumber) || isTemplateNumber(documentNumber)) {
    return NextResponse.json(
      { error: 'Check runs on numbered books only. Give this book a document number first.' },
      { status: 400 }
    );
  }
  try {
    const book = await loadBook(documentNumber);
    if (!book) {
      return NextResponse.json({ error: 'This book has no saved copy. Save Draft first.', code: SAVE_FIRST_CODE }, { status: 404 });
    }
    const pageSave = url.searchParams.get('savedAt');
    if (!sameSaveStamp(pageSave, book.savedAt) && !sameSaveStamp(pageSave, book.updatedAt)) {
      return NextResponse.json({ error: SAVE_FIRST_MESSAGE, code: SAVE_FIRST_CODE }, { status: 409 });
    }
    const findings = checkBook({ ...book, documentNumber }, { abcPhrases: await seededAbcPhrases() });
    return NextResponse.json({ ok: checkPasses(findings), findings, savedAt: book.savedAt });
  } catch (err) {
    const ambiguous = bookMatchAmbiguousResponse(err);
    if (ambiguous) return ambiguous;
    console.error('GET /api/drafts/check', err);
    return NextResponse.json({ error: 'Check failed. Try again.' }, { status: 500 });
  }
}
