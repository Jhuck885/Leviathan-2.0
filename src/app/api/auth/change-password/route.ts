import { NextRequest, NextResponse } from 'next/server';
import { encode, getToken } from 'next-auth/jwt';
import { authOptions, isTokenStale } from '@/lib/auth';
import { getPasswordChangedAt } from '@/lib/auth-users';
import { clientIpFromHeaders } from '@/lib/auth-throttle';
import { CHANGE_SIGNED_OUT_ERROR, changePassword } from '@/lib/password-change';
import { logSafe } from '@/lib/password-reset';
import { isSameOriginRequest } from '@/lib/same-origin';

export const runtime = 'nodejs';

const FALLBACK_MAX_AGE = 15 * 24 * 60 * 60;

/** Same rule next-auth's getToken uses to pick the session cookie name. */
function sessionCookieName(): string {
  const secure = process.env.NEXTAUTH_URL?.startsWith('https://') ?? !!process.env.VERCEL;
  return `${secure ? '__Secure-' : ''}next-auth.session-token`;
}

export async function POST(req: NextRequest) {
  const secret = process.env.NEXTAUTH_SECRET;
  const signedOut = () => NextResponse.json({ error: CHANGE_SIGNED_OUT_ERROR }, { status: 401 });
  if (!isSameOriginRequest(req.headers)) {
    return NextResponse.json({ error: 'Request refused.' }, { status: 403 });
  }
  if (!(req.headers.get('content-type') || '').toLowerCase().startsWith('application/json')) {
    return NextResponse.json({ error: 'Expected JSON.' }, { status: 415 });
  }
  try {
    const token = await getToken({ req, secret });
    if (!token?.email) return signedOut();
    // A session from before the last password change cannot change it again.
    const account = await getPasswordChangedAt(token.email);
    if (!account.exists || isTokenStale(token, account.changedAtMs)) return signedOut();

    const body = await req.json().catch(() => ({}));
    const str = (v: unknown) => (typeof v === 'string' ? v : '');
    const result = await changePassword({
      email: token.email,
      currentPassword: str(body?.currentPassword),
      newPassword: str(body?.newPassword),
      confirmPassword: typeof body?.confirmPassword === 'string' ? body.confirmPassword : undefined,
      ip: clientIpFromHeaders(req.headers),
    });
    if (!result.ok) {
      const { status, error, unmet, field, retryAfterMinutes } = result;
      return NextResponse.json({ error, unmet, field, retryAfterMinutes }, { status });
    }

    // Re-issue this browser's session, signed in just after the change, so it stays valid
    // while every session from before the change ends.
    const res = NextResponse.json({ ok: true });
    const name = sessionCookieName();
    if (secret && req.cookies.has(name)) {
      const maxAge = authOptions.session?.maxAge ?? FALLBACK_MAX_AGE;
      const fresh = await encode({ token: { ...token, authAt: result.changedAt.getTime() + 1 }, secret, maxAge });
      res.cookies.set(name, fresh, {
        httpOnly: true,
        sameSite: 'lax',
        path: '/',
        secure: name.startsWith('__Secure-'),
        maxAge,
      });
    }
    return res;
  } catch (err) {
    console.error('password change failed', logSafe(err));
    return NextResponse.json({ error: 'Password change failed. Try again.' }, { status: 500 });
  }
}
