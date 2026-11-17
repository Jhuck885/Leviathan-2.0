import { after, NextRequest, NextResponse } from 'next/server';
import { InvalidJsonError, readJsonBody } from '@/lib/api-errors';
import { isCompanyEmail, REGISTER_REFUSED_MESSAGE } from '@/lib/auth-users';
import { processRegistration } from '@/lib/email-verification';
import { REGISTER_GENERIC_MESSAGE, VERIFY_RESEND_COOLDOWN_SECONDS } from '@/lib/email-verification-shared';
import { validatePassword } from '@/lib/password-policy';
import { isDatabaseConfigured } from '@/lib/prisma';
import {
  clientIpFromHeaders,
  hashKey,
  lockMinutes,
  lockoutMessage,
  REGISTER_IP_POLICY,
  reserveAttemptDetailed,
} from '@/lib/auth-throttle';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      {
        error: 'DATABASE_URL not configured',
        message: 'Connect Neon/Postgres on Vercel before registering accounts.',
      },
      { status: 503 }
    );
  }

  try {
    const body = await readJsonBody(req);
    const email = String(body.email || '').trim();
    const password = String(body.password || '');
    const name = body.name ? String(body.name).trim() : undefined;

    if (!email || !password) {
      return NextResponse.json({ error: 'Email and password are required.' }, { status: 400 });
    }
    const ip = clientIpFromHeaders(req.headers);
    if (ip) {
      const reservation = await reserveAttemptDetailed([[hashKey('registerip', ip), REGISTER_IP_POLICY]]);
      if (!reservation.ok) {
        return NextResponse.json({ error: lockoutMessage(lockMinutes(reservation.retryAfterMs)) }, { status: 429 });
      }
    }
    // Password rules first, so the answer never depends on which email was typed.
    const policy = validatePassword(password);
    if (!policy.ok) {
      return NextResponse.json({ error: policy.message, unmet: policy.unmet }, { status: 400 });
    }
    if (!isCompanyEmail(email)) {
      return NextResponse.json(
        { error: 'Only @motorcontrols.com email addresses can register.' },
        { status: 400 }
      );
    }
    // Approval, existing accounts and the email itself are handled after the answer,
    // so every address that passes the checks above gets the same reply.
    after(() => processRegistration({ email, password, name }, ip));

    return NextResponse.json({
      ok: true,
      message: REGISTER_GENERIC_MESSAGE,
      resendAfterSeconds: VERIFY_RESEND_COOLDOWN_SECONDS,
    });
  } catch (err) {
    if (err instanceof InvalidJsonError) return NextResponse.json({ error: err.message }, { status: 400 });
    const msg = err instanceof Error ? err.message : '';
    const known =
      msg === REGISTER_REFUSED_MESSAGE || msg.startsWith('Password must') || msg.startsWith('Email must');
    if (!known) console.error('register failed', err);
    return NextResponse.json(
      { error: known ? msg : 'Registration failed. Try again.' },
      { status: known ? 400 : 500 }
    );
  }
}
