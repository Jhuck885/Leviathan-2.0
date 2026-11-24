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
  // Content-Length can be missing or wrong: the read itself stops past the limit.
  const text = await readCapped(req, CLIENT_ERROR_LIMITS.body);
  if (text === null) return NextResponse.json({ error: 'Too large' }, { status: 413 });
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

/** The body as text, or null once it passes `limit` bytes (the rest is not read). */
async function readCapped(req: NextRequest, limit: number): Promise<string | null> {
  if (!req.body) return '';
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) {
        await reader.cancel().catch(() => undefined);
        return null;
      }
      chunks.push(value);
    }
  } catch {
    return '';
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    all.set(c, at);
    at += c.byteLength;
  }
  return new TextDecoder().decode(all);
}
