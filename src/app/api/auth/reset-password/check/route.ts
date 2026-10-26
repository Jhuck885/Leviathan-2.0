import { NextResponse } from 'next/server';
import { checkResetToken, logSafe } from '@/lib/password-reset';

export const runtime = 'nodejs';

// POST so the token never sits in a URL, a log line or a Referer.
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const token = typeof body?.token === 'string' ? body.token : '';
  try {
    return NextResponse.json(await checkResetToken(token), { headers: { 'Cache-Control': 'no-store' } });
  } catch (err) {
    console.error('reset link check failed', logSafe(err));
    return NextResponse.json({ usable: false });
  }
}
