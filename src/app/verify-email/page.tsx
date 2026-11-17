'use client';

import { FormEvent, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { signIn } from 'next-auth/react';
import {
  AuthHeading,
  AuthPage,
  CARD_CLS,
  FieldError,
  FormError,
  LABEL_CLS,
  LINK_CLS,
  LockoutNotice,
  Muted,
  PasswordField,
  PrimaryButton,
  SuccessNotice,
  Spinner,
  inputCls,
  rememberAuthEmail,
} from '@/components/auth-ui';
import { ResendVerifyButton } from '@/components/VerifyEmailResend';
import { VERIFY_TOKEN_TTL_HOURS, VERIFY_WRONG_PASSWORD_MESSAGE } from '@/lib/email-verification-shared';

/** Bad, expired or used link: ask for a new one by email. */
function BadLink() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const value = email.trim().toLowerCase();
  return (
    <div className={CARD_CLS}>
      <AuthHeading className="mb-2">This link has expired or was already used</AuthHeading>
      <Muted>
        {sent
          ? 'If this email has an account waiting to be confirmed, a new link is on its way. Check your inbox.'
          : (
            <>
              Confirmation links work once and expire after {VERIFY_TOKEN_TTL_HOURS} hours. Already confirmed?{' '}
              {/* Underlined: inside running text, colour alone would not set it apart. */}
              <Link href="/login" className={LINK_CLS + ' underline'}>
                Sign in
              </Link>
              .
            </>
          )}
      </Muted>
      <label htmlFor="verify-resend-email" className={LABEL_CLS}>
        Work email
      </label>
      <input
        id="verify-resend-email"
        type="email"
        autoComplete="username"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        placeholder="you@motorcontrols.com"
        className={inputCls() + ' mb-4'}
      />
      <ResendVerifyButton email={value.includes('@') ? value : ''} initialWait={0} label="Send a new link" onSent={() => setSent(true)} />
      <p className="text-center mt-5">
        <Link href="/login" className={LINK_CLS}>
          Back to sign in
        </Link>
      </p>
    </div>
  );
}

function ConfirmForm() {
  const router = useRouter();
  // The token arrives only in the emailed link. It is taken out of the address bar at once,
  // kept in memory, and only ever sent in a POST body.
  const tokenRef = useRef<string | null>(null);
  const [state, setState] = useState<'checking' | 'ready' | 'bad' | 'done'>('checking');
  const [account, setAccount] = useState('');
  const [password, setPassword] = useState('');
  const [fieldError, setFieldError] = useState('');
  const [error, setError] = useState('');
  const [lockout, setLockout] = useState('');
  const [busy, setBusy] = useState(false);
  const [submits, setSubmits] = useState(0);
  const passwordRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (tokenRef.current === null) {
      tokenRef.current = new URLSearchParams(window.location.hash.slice(1)).get('token') || '';
      window.history.replaceState(null, '', '/verify-email');
    }
    const token = tokenRef.current;
    if (!token) {
      setState('bad');
      return;
    }
    fetch('/api/auth/verify-email/check', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token }),
    })
      .then((r) => r.json())
      .then((d) => {
        if (d?.usable) {
          setAccount(typeof d.email === 'string' ? d.email : '');
          setState('ready');
        } else setState('bad');
      })
      .catch(() => setState('bad'));
  }, []);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setLockout('');
    if (!password) {
      setFieldError('Enter your password');
      passwordRef.current?.focus();
      return;
    }
    setFieldError('');
    setBusy(true);
    setSubmits((n) => n + 1);
    try {
      const res = await fetch('/api/auth/verify-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: tokenRef.current || '', password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (data.invalidToken) setState('bad');
        else if (res.status === 429) setLockout(data.error || 'Too many attempts. Try again later.');
        else if (data.wrongPassword) {
          setFieldError(VERIFY_WRONG_PASSWORD_MESSAGE);
          passwordRef.current?.focus();
        }
        else setError(data.error || 'Could not confirm your email. Try again.');
        setBusy(false);
        return;
      }
      tokenRef.current = '';
      rememberAuthEmail(account);
      setState('done');
      // Same password, so sign straight in; the sign-in page is the fallback.
      const signed = await signIn('credentials', { email: account, password, redirect: false, callbackUrl: '/dashboard' }).catch(
        () => null
      );
      setPassword('');
      if (signed && !signed.error) {
        router.replace('/dashboard');
        router.refresh();
      } else {
        router.replace('/login?verified=1');
      }
    } catch {
      setError('Could not reach the server. Try again.');
      setBusy(false);
    }
  };

  if (state === 'checking') return <p className="text-sm text-[#4A4A4A]">Checking link…</p>;
  if (state === 'bad') return <BadLink />;
  if (state === 'done') {
    return (
      <div className={CARD_CLS}>
        <AuthHeading className="mb-3">Email confirmed</AuthHeading>
        <SuccessNotice>Your account is ready.</SuccessNotice>
        <p role="status" className="flex items-center gap-2 text-[13px] text-[#4A4A4A]">
          <Spinner />
          Signing you in…
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate className={CARD_CLS}>
      <AuthHeading>Confirm your email</AuthHeading>
      <Muted>{account ? `For ${account}. Enter the password you chose to finish.` : 'Enter the password you chose to finish.'}</Muted>

      {/* For password managers: the account this password belongs to. */}
      <input type="email" autoComplete="username" value={account} readOnly hidden />

      <label htmlFor="verify-password" className={LABEL_CLS}>
        Password
      </label>
      <PasswordField
        ref={passwordRef}
        id="verify-password"
        autoComplete="current-password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        invalid={!!fieldError}
        aria-describedby={fieldError ? 'verify-password-error' : undefined}
        resetKey={submits}
      />
      {fieldError ? <FieldError id="verify-password-error">{fieldError}</FieldError> : null}

      {lockout ? <LockoutNotice>{lockout}</LockoutNotice> : null}
      {error ? <FormError>{error}</FormError> : null}

      <PrimaryButton busy={busy} label="Confirm and sign in" busyLabel="Confirming…" />

      <p className="text-center mt-5">
        <Link href="/forgot-password" onClick={() => rememberAuthEmail(account)} className={LINK_CLS}>
          Forgot password?
        </Link>
      </p>
    </form>
  );
}

export default function VerifyEmailPage() {
  return (
    <AuthPage>
      <ConfirmForm />
    </AuthPage>
  );
}
