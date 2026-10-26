'use client';

import { FormEvent, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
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
  PRIMARY_BTN,
  PasswordField,
  PrimaryButton,
  rememberAuthEmail,
} from '@/components/auth-ui';
import { PasswordRules } from '@/components/PasswordRules';
import { validatePassword } from '@/lib/password-policy';

/** One screen for a bad, expired or used link. The h1 says it; no error box. */
function BadLink() {
  return (
    <div className={CARD_CLS}>
      <AuthHeading className="mb-2">This link has expired or was already used</AuthHeading>
      <Muted>Reset links work once and expire after 30 minutes.</Muted>
      <Link href="/forgot-password" className={PRIMARY_BTN + ' w-full'}>
        Send a new link
      </Link>
      <p className="text-center mt-5">
        <Link href="/login" className={LINK_CLS}>
          Back to sign in
        </Link>
      </p>
    </div>
  );
}

function ResetForm() {
  const router = useRouter();
  // The token arrives only in the emailed link. It is taken out of the address bar at once,
  // kept in memory, and only ever sent in a POST body.
  const tokenRef = useRef<string | null>(null);
  const [state, setState] = useState<'checking' | 'ready' | 'bad'>('checking');
  const [account, setAccount] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [rulesShown, setRulesShown] = useState(false);
  // The confirm value as of its last blur or submit: mismatch shows then, never while typing.
  const [checkedConfirm, setCheckedConfirm] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [lockout, setLockout] = useState('');
  const [busy, setBusy] = useState(false);
  const [submits, setSubmits] = useState(0);
  const newRef = useRef<HTMLInputElement>(null);
  const confirmRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (tokenRef.current === null) {
      // Read from the fragment only (never sent to the server), then wipe it from the address bar.
      tokenRef.current = new URLSearchParams(window.location.hash.slice(1)).get('token') || '';
      window.history.replaceState(null, '', '/reset-password');
    }
    const token = tokenRef.current;
    if (!token) {
      setState('bad');
      return;
    }
    fetch('/api/auth/reset-password/check', {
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

  const matches = confirm.length > 0 && confirm === password;
  const mismatch = !matches && checkedConfirm !== null && checkedConfirm.length > 0 && checkedConfirm !== password;

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setLockout('');
    if (!validatePassword(password).ok) {
      setRulesShown(true);
      newRef.current?.focus();
      return;
    }
    if (confirm !== password) {
      setCheckedConfirm(confirm || ' ');
      confirmRef.current?.focus();
      return;
    }
    setBusy(true);
    setSubmits((n) => n + 1);
    try {
      const res = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: tokenRef.current || '', password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (data.invalidToken) setState('bad');
        else if (res.status === 429) setLockout(data.error || 'Too many attempts. Try again later.');
        else setError(data.error || 'Password reset failed. Try again.');
        setBusy(false);
        return;
      }
      tokenRef.current = '';
      rememberAuthEmail(account);
      // Sign in fresh; never signed in automatically.
      router.replace('/login?reset=1');
    } catch {
      setError('Could not reach the server. Try again.');
      setBusy(false);
    }
  };

  if (state === 'checking') return <p className="text-sm text-[#4A4A4A]">Checking link…</p>;
  if (state === 'bad') return <BadLink />;

  return (
    <form onSubmit={onSubmit} noValidate className={CARD_CLS}>
      <AuthHeading>Set a new password</AuthHeading>
      <Muted>{account ? `For ${account}` : 'For your account'}</Muted>

      <label htmlFor="new-password" className={LABEL_CLS}>
        New password
      </label>
      <PasswordField
        ref={newRef}
        id="new-password"
        autoComplete="new-password"
        value={password}
        onFocus={() => setRulesShown(true)}
        onChange={(e) => setPassword(e.target.value)}
        aria-describedby="password-rules"
        resetKey={submits}
      />
      {rulesShown || password ? <PasswordRules id="password-rules" password={password} /> : null}

      <label htmlFor="confirm-password" className={LABEL_CLS}>
        Confirm password
      </label>
      <PasswordField
        ref={confirmRef}
        id="confirm-password"
        autoComplete="new-password"
        value={confirm}
        onChange={(e) => setConfirm(e.target.value)}
        onBlur={() => setCheckedConfirm(confirm)}
        invalid={mismatch}
        aria-describedby={mismatch ? 'confirm-password-error' : matches ? 'confirm-password-match' : undefined}
        resetKey={submits}
      />
      {mismatch ? <FieldError id="confirm-password-error">Passwords don&apos;t match</FieldError> : null}
      {matches ? (
        <p id="confirm-password-match" className="-mt-3 mb-4 text-[12px] text-[#166534]">
          <span aria-hidden="true" className="mr-1">✓</span>Passwords match
        </p>
      ) : null}

      {lockout ? <LockoutNotice>{lockout}</LockoutNotice> : null}
      {error ? <FormError>{error}</FormError> : null}

      <PrimaryButton busy={busy} label="Set password" busyLabel="Setting password…" />
    </form>
  );
}

export default function ResetPasswordPage() {
  return (
    <AuthPage>
      <ResetForm />
    </AuthPage>
  );
}
