'use client';

// "Send a new link" for a sign-up that has not been confirmed yet. Every email gets
// the same answer and the same wait from the server.
import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  AuthHeading,
  CARD_CLS,
  EnvelopeBadge,
  FormError,
  LINK_CLS,
  Muted,
  SECONDARY_BTN,
  Spinner,
  formatWait,
} from './auth-ui';
import {
  REGISTER_GENERIC_MESSAGE,
  VERIFY_RESEND_COOLDOWN_SECONDS,
  VERIFY_TOKEN_TTL_HOURS,
} from '@/lib/email-verification-shared';

export async function requestVerifyLink(email: string): Promise<number> {
  const res = await fetch('/api/auth/verify-email/resend', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email }),
  });
  if (!res.ok) throw new Error('request failed');
  const data = await res.json().catch(() => ({}));
  const wait = Number(data?.resendAfterSeconds);
  return Number.isFinite(wait) && wait >= 0 ? Math.floor(wait) : VERIFY_RESEND_COOLDOWN_SECONDS;
}

/** Secondary button with the resend wait. `initialWait` 0 means it can be pressed now. */
export function ResendVerifyButton({
  email,
  initialWait,
  label = 'Resend link',
  onSent,
}: {
  email: string;
  initialWait: number;
  label?: string;
  onSent?: () => void;
}) {
  const [wait, setWait] = useState(initialWait);
  const [sending, setSending] = useState(false);
  const [announce, setAnnounce] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (wait <= 0) return;
    const t = window.setTimeout(() => setWait((w) => w - 1), 1000);
    return () => window.clearTimeout(t);
  }, [wait]);

  const resend = async () => {
    setError('');
    setAnnounce('');
    setSending(true);
    try {
      setWait(await requestVerifyLink(email));
      setAnnounce('Link sent again');
      onSent?.();
    } catch {
      setError('Could not reach the server. Try again.');
    } finally {
      setSending(false);
    }
  };

  return (
    <>
      {error ? <FormError>{error}</FormError> : null}
      <button type="button" onClick={resend} disabled={!email || wait > 0 || sending} className={SECONDARY_BTN + ' w-full'}>
        {sending ? <Spinner /> : null}
        {sending ? 'Sending…' : wait > 0 ? `Resend in ${formatWait(wait)}` : label}
      </button>
      <p className="sr-only" aria-live="polite">
        {announce}
      </p>
    </>
  );
}

/** After sign-up: the account works once the emailed link is opened. */
export function CheckEmailToFinish({ email, initialWait, onDifferent }: { email: string; initialWait: number; onDifferent: () => void }) {
  return (
    <div className={CARD_CLS}>
      <EnvelopeBadge />
      <AuthHeading className="mb-2">Check your email</AuthHeading>
      <p role="status" className="text-[14px] text-[#1C1C1C] mb-2">
        {REGISTER_GENERIC_MESSAGE}
      </p>
      <Muted>
        Open the link and enter your password to finish. The link works once and expires in {VERIFY_TOKEN_TTL_HOURS} hours.
        Check your spam folder if it doesn&apos;t arrive.
      </Muted>
      <ResendVerifyButton email={email} initialWait={initialWait} />
      <p className="text-center mt-4">
        <button type="button" onClick={onDifferent} className={LINK_CLS}>
          Use a different email
        </button>
      </p>
      <p className="text-center mt-3">
        <Link href="/login" className={LINK_CLS}>
          Back to sign in
        </Link>
      </p>
    </div>
  );
}
