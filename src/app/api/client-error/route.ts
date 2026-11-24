import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { CLIENT_ERROR_EVENT, CLIENT_ERROR_LIMITS, cleanClientError } from '@/lib/client-error';
import { allowClientError, storeClientError } from '@/lib/client-error-store';

export const runtime = 'nodejs';

/**
 * A page crashed: one structured console.error line (the host's runtime logs keep it) and, when the
 * ClientErrorLog table is set up, a capped row for /errors. Signed-in pages only (middleware).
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
  if (!report) return NextResponse.json({ error: 'message required' }, { status: 400 });
  if (!allowClientError(email)) return NextResponse.json({ error: 'Too many reports' }, { status: 429 });
  console.error(JSON.stringify({ event: CLIENT_ERROR_EVENT, at: new Date().toISOString(), email, ...report }));
  const stored = await storeClientError(report, email);
  return NextResponse.json({ ok: true, stored });
}
