'use client';

import { FormEvent, useEffect, useRef, useState, Suspense } from 'react';
import { signIn } from 'next-auth/react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { safeCallbackPath } from '@/lib/safe-callback';
import {
  AuthHeading,
  AuthPage,
  CARD_CLS,
  FieldError,
  FormError,
  LABEL_CLS,
  LINK_CLS,
  LOCKED_PREFIX,
  LockoutNotice,
  Muted,
  PasswordField,
  PrimaryButton,
  SuccessNotice,
  inputCls,
  lockoutText,
  recallAuthEmail,
  rememberAuthEmail,
} from '@/components/auth-ui';

type FieldErrors = { email?: string; password?: string };

function LoginForm() {
  const router = useRouter();
  const search = useSearchParams();
  const callbackUrl = safeCallbackPath(search.get('callbackUrl'));
  const justRegistered = search.get('registered') === '1';
  const justReset = search.get('reset') === '1';
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [lockedMinutes, setLockedMinutes] = useState<number | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [busy, setBusy] = useState(false);
  const [submits, setSubmits] = useState(0);
  const passwordRef = useRef<HTMLInputElement>(null);

  // After a reset, the email is filled in and focus goes to the password.
  useEffect(() => {
    if (!justReset) return;
    const remembered = recallAuthEmail();
    if (remembered) setEmail(remembered);
    const t = window.setTimeout(() => passwordRef.current?.focus(), 0);
    return () => window.clearTimeout(t);
  }, [justReset]);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setLockedMinutes(null);
    const errs: FieldErrors = {};
    if (!email.trim()) errs.email = 'Enter your email';
    if (!password) errs.password = 'Enter your password';
    setFieldErrors(errs);
    if (errs.email || errs.password) return;
    setBusy(true);
    setSubmits((n) => n + 1);
    try {
      const res = await signIn('credentials', {
        email: email.trim().toLowerCase(),
        password,
        redirect: false,
        callbackUrl,
      });
      if (res?.error) {
        if (res.error.startsWith(LOCKED_PREFIX)) {
          const n = parseInt(res.error.slice(LOCKED_PREFIX.length), 10);
          setLockedMinutes(Number.isFinite(n) && n > 0 ? n : 15);
        } else {
          setError('Email or password is incorrect.');
        }
        setBusy(false);
        return;
      }
      router.replace(callbackUrl);
      router.refresh();
    } catch {
      setError('Sign-in failed. Try again.');
      setBusy(false);
    }
  };

  return (
    <AuthPage>
      <form onSubmit={onSubmit} noValidate className={CARD_CLS}>
        <AuthHeading>Sign in</AuthHeading>
        <Muted>Internal use only. @motorcontrols.com accounts.</Muted>

        {justRegistered ? <SuccessNotice>Account created. Sign in with your email and password.</SuccessNotice> : null}
        {justReset ? <SuccessNotice>Password updated. Sign in with your new password.</SuccessNotice> : null}

        <label htmlFor="login-email" className={LABEL_CLS}>
          Email
        </label>
        <input
          id="login-email"
          type="email"
          autoComplete="username"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@motorcontrols.com"
          aria-invalid={fieldErrors.email ? true : undefined}
          aria-describedby={fieldErrors.email ? 'login-email-error' : undefined}
          className={inputCls(!!fieldErrors.email) + ' mb-4'}
        />
        {fieldErrors.email ? <FieldError id="login-email-error">{fieldErrors.email}</FieldError> : null}

        {/* The link sits on the label row but comes after the field in Tab order. */}
        <div className="relative">
          <label htmlFor="login-password" className={LABEL_CLS}>
            Password
          </label>
          <PasswordField
            ref={passwordRef}
            id="login-password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            invalid={!!fieldErrors.password}
            aria-describedby={fieldErrors.password ? 'login-password-error' : undefined}
            resetKey={submits}
          />
          <Link
            href="/forgot-password"
            onClick={() => rememberAuthEmail(email.trim())}
            className={LINK_CLS + ' !text-[12px] absolute right-0 top-0 leading-[16px]'}
          >
            Forgot password?
          </Link>
        </div>
        {fieldErrors.password ? <FieldError id="login-password-error">{fieldErrors.password}</FieldError> : null}

        {lockedMinutes !== null ? <LockoutNotice>{lockoutText(lockedMinutes)}</LockoutNotice> : null}
        {error ? <FormError>{error}</FormError> : null}

        <PrimaryButton busy={busy} label="Sign in" busyLabel="Signing in…" />

        <p className="text-[13px] text-[#4A4A4A] mt-5 text-center">
          First time?{' '}
          <Link href="/register" className={LINK_CLS}>
            Create an account
          </Link>
        </p>
      </form>
    </AuthPage>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#F0F2F5] flex items-center justify-center text-sm text-[#4A4A4A]">Loading…</div>
      }
    >
      <LoginForm />
    </Suspense>
  );
}
