import { NextResponse } from 'next/server';
import { clientIpFromHeaders } from '@/lib/auth-throttle';
import { isResetTokenUsable, resetPasswordWithToken } from '@/lib/password-reset';

export const runtime = 'nodejs';

export async function GET(req: Request) {
  const token = new URL(req.url).searchParams.get('token') || '';
  try {
    return NextResponse.json({ usable: await isResetTokenUsable(token) });
  } catch (err) {
    console.error('reset link check failed', err);
    return NextResponse.json({ usable: false });
  }
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const token = typeof body?.token === 'string' ? body.token : '';
  const password = typeof body?.password === 'string' ? body.password : '';
  try {
    const result = await resetPasswordWithToken(token, password, clientIpFromHeaders(req.headers));
    if (result.ok) return NextResponse.json({ ok: true });
    const { error, unmet, invalidToken } = result;
    return NextResponse.json({ error, unmet, invalidToken }, { status: 400 });
  } catch (err) {
    console.error('password reset failed', err);
    return NextResponse.json({ error: 'Password reset failed. Try again.' }, { status: 500 });
  }
}
