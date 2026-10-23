'use client';

import { FormEvent, useState } from 'react';
import Link from 'next/link';
import { AuthHeader } from '@/components/AuthHeader';

const GENERIC = "If that email has an account, we've sent a link.";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim().toLowerCase() }),
      });
      setSent(true);
    } catch {
      setError('Could not reach the server. Try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#f0f2f5] flex flex-col">
      <AuthHeader />
      <main className="flex-1 flex items-center justify-center p-6">
        {sent ? (
          <div className="w-full max-w-md bg-white border border-mci-border rounded-lg shadow-sm p-8">
            <h1 className="text-lg font-bold text-mci-charcoal mb-3">Check your email</h1>
            <p role="status" className="text-sm text-green-700 bg-green-50 border border-green-200 rounded px-3 py-2 mb-4">
              {GENERIC}
            </p>
            <p className="text-sm text-gray-500 mb-5">
              The link works once and expires in 30 minutes. Nothing arrived? Check spam, or ask again in a few minutes.
            </p>
            <p className="text-sm text-center">
              <Link href="/login" className="text-mci-red font-semibold hover:underline">
                Back to sign in
              </Link>
            </p>
          </div>
        ) : (
          <form onSubmit={onSubmit} className="w-full max-w-md bg-white border border-mci-border rounded-lg shadow-sm p-8">
            <h1 className="text-lg font-bold text-mci-charcoal mb-1">Forgot password</h1>
            <p className="text-sm text-gray-500 mb-6">Enter your work email and we will send a reset link.</p>

            <label htmlFor="forgot-email" className="block text-[11px] font-bold uppercase tracking-wider text-gray-400 mb-1">
              Email
            </label>
            <input
              id="forgot-email"
              type="email"
              autoComplete="username"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@motorcontrols.com"
              className="w-full border border-gray-300 rounded px-3 py-2 text-sm mb-4 focus:outline-none focus:ring-2 focus:ring-mci-red/40 focus:border-mci-red"
            />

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
              {busy ? 'Sending…' : 'Send reset link'}
            </button>

            <p className="text-sm text-gray-500 mt-5 text-center">
              <Link href="/login" className="text-mci-red font-semibold hover:underline">
                Back to sign in
              </Link>
            </p>
          </form>
        )}
      </main>
    </div>
  );
}
