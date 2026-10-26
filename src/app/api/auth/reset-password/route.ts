import { NextResponse } from 'next/server';
import { clientIpFromHeaders } from '@/lib/auth-throttle';
import { logSafe, resetPasswordWithToken } from '@/lib/password-reset';

export const runtime = 'nodejs';

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const token = typeof body?.token === 'string' ? body.token : '';
  const password = typeof body?.password === 'string' ? body.password : '';
  try {
    const result = await resetPasswordWithToken(token, password, clientIpFromHeaders(req.headers));
    if (result.ok) return NextResponse.json({ ok: true });
    const { status, error, unmet, invalidToken, retryAfterMinutes } = result;
    return NextResponse.json({ error, unmet, invalidToken, retryAfterMinutes }, { status });
  } catch (err) {
    console.error('password reset failed', logSafe(err));
    return NextResponse.json({ error: 'Password reset failed. Try again.' }, { status: 500 });
  }
}
