import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { CLIENT_ERROR_EVENT, CLIENT_ERROR_LIMITS, CLIENT_ERROR_PER_MINUTE, cleanClientError } from '@/lib/client-error';
import { allowClientError, userIdFor } from '@/lib/client-error-user';

export const runtime = 'nodejs';

/**
 * A page crashed: one structured console.error line, which the host's runtime logs keep. Signed-in
 * pages only (middleware). Nothing is stored. The line has the user id, never the email.
 */
export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  const email = String(session?.user?.email || '').trim().toLowerCase();
  if (!email) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const declared = Number(req.headers.get('content-length') || 0);
  if (declared > CLIENT_ERROR_LIMITS.body) return NextResponse.json({ error: 'Too large' }, { status: 413 });
  const text = await req.text().catch(() => '');
  if (text.length > CLIENT_ERROR_LIMITS.body) return NextResponse.json({ error: 'Too large' }, { status: 413 });
  let body: unknown = null;
  try {
    body = JSON.parse(text);
  } catch {
    body = null;
  }
  const report = cleanClientError(body);
  if (!report) return NextResponse.json({ error: 'Bad report' }, { status: 400 });
  if (!allowClientError(email, CLIENT_ERROR_PER_MINUTE)) return NextResponse.json({ error: 'Too many reports' }, { status: 429 });
  const userId = await userIdFor(email);
  console.error(JSON.stringify({ event: CLIENT_ERROR_EVENT, side: 'client', at: new Date().toISOString(), userId, ...report }));
  return NextResponse.json({ ok: true });
}
