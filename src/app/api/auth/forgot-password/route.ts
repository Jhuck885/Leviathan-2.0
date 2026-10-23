import { after, NextResponse } from 'next/server';
import { clientIpFromHeaders } from '@/lib/auth-throttle';
import { processResetRequest, RESET_GENERIC_MESSAGE, RESET_RESEND_COOLDOWN_SECONDS } from '@/lib/password-reset';

export const runtime = 'nodejs';

// Always the same answer, sent before any lookup runs, so neither the body nor
// the timing says whether the email has an account.
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const email = typeof body?.email === 'string' ? body.email : '';
  const ip = clientIpFromHeaders(req.headers);
  if (email) after(() => processResetRequest(email, ip));
  return NextResponse.json({ message: RESET_GENERIC_MESSAGE, resendAfterSeconds: RESET_RESEND_COOLDOWN_SECONDS });
}
