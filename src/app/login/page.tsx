'use client';

import { FormEvent, useState, Suspense } from 'react';
import { signIn } from 'next-auth/react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { AuthHeader } from '@/components/AuthHeader';

function LoginForm() {
  const router = useRouter();
  const search = useSearchParams();
  const callbackUrl = search.get('callbackUrl') || '/dashboard';
  const justRegistered = search.get('registered') === '1';
  const justReset = search.get('reset') === '1';
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const res = await signIn('credentials', {
        email: email.trim().toLowerCase(),
        password,
        redirect: false,
        callbackUrl,
      });
      if (res?.error) {
        setError('Email or password is incorrect.');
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
    <div className="min-h-screen bg-[#f0f2f5] flex flex-col">
      <AuthHeader />

      <main className="flex-1 flex items-center justify-center p-6">
        <form
          onSubmit={onSubmit}
          className="w-full max-w-md bg-white border border-mci-border rounded-lg shadow-sm p-8"
        >
          <h1 className="text-lg font-bold text-mci-charcoal mb-1">Sign in</h1>
          <p className="text-sm text-gray-500 mb-6">
            Internal use only. @motorcontrols.com accounts.
          </p>

          {justRegistered ? (
            <p className="text-sm text-green-700 bg-green-50 border border-green-200 rounded px-3 py-2 mb-4">
              Account created. Sign in with your email and password.
            </p>
          ) : null}

          {justReset ? (
            <p className="text-sm text-green-700 bg-green-50 border border-green-200 rounded px-3 py-2 mb-4">
              Password updated. Sign in with your new password.
            </p>
          ) : null}

          <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-400 mb-1">
            Email
          </label>
          <input
            type="email"
            autoComplete="username"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@motorcontrols.com"
            className="w-full border border-gray-300 rounded px-3 py-2 text-sm mb-4 focus:outline-none focus:ring-2 focus:ring-mci-red/40 focus:border-mci-red"
          />

          <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-400 mb-1">
            Password
          </label>
          <input
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="w-full border border-gray-300 rounded px-3 py-2 text-sm mb-2 focus:outline-none focus:ring-2 focus:ring-mci-red/40 focus:border-mci-red"
          />
          <p className="text-right mb-4">
            <Link href="/forgot-password" className="text-sm text-mci-red font-semibold hover:underline">
              Forgot password?
            </Link>
          </p>

          {error ? (
            <p role="alert" className="text-sm text-[#C41230] mb-4 bg-red-50 border border-red-200 rounded px-3 py-2">
              {error}
            </p>
          ) : null}

          <button
            type="submit"
            disabled={busy}
            className="w-full bg-mci-red text-white text-sm font-semibold uppercase tracking-wide py-2.5 rounded hover:bg-mci-red-dark disabled:opacity-60"
          >
            {busy ? 'Signing in…' : 'Sign in'}
          </button>

          <p className="text-sm text-gray-500 mt-5 text-center">
            First time?{' '}
            <Link href="/register" className="text-mci-red font-semibold hover:underline">
              Create an account
            </Link>
          </p>
        </form>
      </main>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#f0f2f5] flex items-center justify-center text-sm text-gray-400">
          Loading…
        </div>
      }
    >
      <LoginForm />
    </Suspense>
  );
}
