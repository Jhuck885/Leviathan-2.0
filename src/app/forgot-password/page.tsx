'use client';

import { FormEvent, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  AuthHeading,
  AuthPage,
  CARD_CLS,
  FieldError,
  FormError,
  LABEL_CLS,
  LINK_CLS,
  Muted,
  PrimaryButton,
  SECONDARY_BTN,
  Spinner,
  inputCls,
  recallAuthEmail,
  rememberAuthEmail,
} from '@/components/auth-ui';

const DOMAIN = '@motorcontrols.com';
const FALLBACK_COOLDOWN = 60;

function formatWait(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

/** Ask for a link. Every email gets the same answer and the same resend wait from the server. */
async function requestLink(email: string): Promise<number> {
  const res = await fetch('/api/auth/forgot-password', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email }),
  });
  if (!res.ok) throw new Error('request failed');
  const data = await res.json().catch(() => ({}));
  const wait = Number(data?.resendAfterSeconds);
  return Number.isFinite(wait) && wait >= 0 ? Math.floor(wait) : FALLBACK_COOLDOWN;
}

function EnvelopeBadge() {
  return (
    <div aria-hidden="true" className="h-10 w-10 rounded-full bg-[#EEF4FA] text-[#1565A3] flex items-center justify-center mb-3">
      <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <rect x="3" y="5" width="18" height="14" rx="2" />
        <path d="M3 7l9 6 9-6" />
      </svg>
    </div>
  );
}

function CheckEmail({ email, initialWait, onDifferent }: { email: string; initialWait: number; onDifferent: () => void }) {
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
      setWait(await requestLink(email));
      setAnnounce('Link sent again');
    } catch {
      setError('Could not reach the server. Try again.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className={CARD_CLS}>
      <EnvelopeBadge />
      <AuthHeading className="mb-2">Check your email</AuthHeading>
      <p role="status" className="text-[14px] text-[#1C1C1C] mb-2">
        If that email has an account, a reset link is on its way. Check your inbox.
      </p>
      <Muted>The link works once and expires in 30 minutes. Check your spam folder if it doesn&apos;t arrive.</Muted>
      {error ? <FormError>{error}</FormError> : null}
      <button type="button" onClick={resend} disabled={wait > 0 || sending} className={SECONDARY_BTN + ' w-full'}>
        {sending ? <Spinner /> : null}
        {sending ? 'Sending…' : wait > 0 ? `Resend in ${formatWait(wait)}` : 'Resend link'}
      </button>
      <p className="sr-only" aria-live="polite">
        {announce}
      </p>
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

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [fieldError, setFieldError] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<{ wait: number } | null>(null);

  useEffect(() => {
    setEmail(recallAuthEmail());
  }, []);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    const value = email.trim().toLowerCase();
    if (!value || !value.endsWith(DOMAIN) || value.length <= DOMAIN.length) {
      setFieldError('Enter your @motorcontrols.com email');
      return;
    }
    setFieldError('');
    setBusy(true);
    try {
      const wait = await requestLink(value);
      rememberAuthEmail(value);
      setSent({ wait });
    } catch {
      setError('Could not reach the server. Try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthPage>
      {sent ? (
        <CheckEmail key="sent" email={email.trim().toLowerCase()} initialWait={sent.wait} onDifferent={() => setSent(null)} />
      ) : (
        <form key="request" onSubmit={onSubmit} noValidate className={CARD_CLS}>
          <AuthHeading>Reset your password</AuthHeading>
          <Muted>Enter your work email and we&apos;ll send you a link to set a new password.</Muted>

          <label htmlFor="forgot-email" className={LABEL_CLS}>
            Work email
          </label>
          <input
            id="forgot-email"
            type="email"
            autoComplete="username"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@motorcontrols.com"
            aria-invalid={fieldError ? true : undefined}
            aria-describedby={fieldError ? 'forgot-email-error' : undefined}
            className={inputCls(!!fieldError) + ' mb-4'}
          />
          {fieldError ? <FieldError id="forgot-email-error">{fieldError}</FieldError> : null}
          {error ? <FormError>{error}</FormError> : null}

          <PrimaryButton busy={busy} label="Send reset link" busyLabel="Sending…" />

          <p className="text-center mt-5">
            <Link href="/login" className={LINK_CLS}>
              Back to sign in
            </Link>
          </p>
        </form>
      )}
    </AuthPage>
  );
}
