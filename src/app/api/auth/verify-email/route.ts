import { NextResponse } from 'next/server';
import { clientIpFromHeaders } from '@/lib/auth-throttle';
import { confirmEmailWithToken } from '@/lib/email-verification';
import { logSafe } from '@/lib/password-reset';

export const runtime = 'nodejs';

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const token = typeof body?.token === 'string' ? body.token : '';
  const password = typeof body?.password === 'string' ? body.password : '';
  try {
    const result = await confirmEmailWithToken(token, password, clientIpFromHeaders(req.headers));
    if (result.ok) return NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } });
    const { status, error, invalidToken, wrongPassword, retryAfterMinutes } = result;
    return NextResponse.json({ error, invalidToken, wrongPassword, retryAfterMinutes }, { status });
  } catch (err) {
    console.error('email confirm failed', logSafe(err));
    return NextResponse.json({ error: 'Could not confirm your email. Try again.' }, { status: 500 });
  }
}
