import { after, NextResponse } from 'next/server';
import { clientIpFromHeaders } from '@/lib/auth-throttle';
import { processVerificationResend } from '@/lib/email-verification';
import { VERIFY_RESEND_COOLDOWN_SECONDS, VERIFY_RESEND_MESSAGE } from '@/lib/email-verification-shared';

export const runtime = 'nodejs';

// Always the same answer, sent before any lookup runs.
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const email = typeof body?.email === 'string' ? body.email : '';
  const ip = clientIpFromHeaders(req.headers);
  if (email) after(() => processVerificationResend(email, ip));
  return NextResponse.json({ message: VERIFY_RESEND_MESSAGE, resendAfterSeconds: VERIFY_RESEND_COOLDOWN_SECONDS });
}
