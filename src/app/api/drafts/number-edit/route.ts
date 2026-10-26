import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { isOwner } from '@/lib/owner';
import { NUMBER_EDIT_FORBIDDEN_MESSAGE } from '@/lib/admin-number-edit';
import { editBookNumber, NumberEditError } from '@/lib/admin-number-edit-db';
import { DRIVE_CHECK_MESSAGE, DriveCheckError } from '@/lib/draft-number-guard';

export const runtime = 'nodejs';

/**
 * Owner-only: correct a saved book's number in place, with its register row.
 * Body: { from, to, dryRun? }. dryRun returns the checks and the plan without writing.
 */
export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  const email = session?.user?.email;
  if (!email) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (!isOwner(email)) return NextResponse.json({ error: NUMBER_EDIT_FORBIDDEN_MESSAGE }, { status: 403 });

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request.' }, { status: 400 });
  }
  const from = typeof body.from === 'string' ? body.from : '';
  const to = typeof body.to === 'string' ? body.to : '';
  if (!from.trim() || !to.trim()) {
    return NextResponse.json({ error: 'Both the current and the new number are required.' }, { status: 400 });
  }
  try {
    const result = await editBookNumber({ from, to, email: email.trim().toLowerCase(), dryRun: body.dryRun === true });
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    if (err instanceof NumberEditError) {
      return NextResponse.json({ error: err.message, ...(err.code ? { code: err.code } : {}) }, { status: err.status });
    }
    if (err instanceof DriveCheckError) return NextResponse.json({ error: DRIVE_CHECK_MESSAGE }, { status: 503 });
    console.error('number edit', err);
    return NextResponse.json({ error: 'The number could not be changed. Nothing was saved.' }, { status: 500 });
  }
}
