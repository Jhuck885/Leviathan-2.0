'use client';

import { FormEvent, useState } from 'react';
import Link from 'next/link';
import { AuthHeader } from '@/components/AuthHeader';
import { PasswordRules } from '@/components/PasswordRules';
import { FormError } from '@/components/auth-ui';
import { CheckEmailToFinish } from '@/components/VerifyEmailResend';
import { validatePassword } from '@/lib/password-policy';

export default function RegisterPage() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<{ email: string; wait: number } | null>(null);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');

    if (password !== confirm) {
      setError('Passwords do not match.');
      return;
    }
    if (!validatePassword(password).ok) {
      setError('Password does not meet every rule yet.');
      return;
    }

    setBusy(true);
    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: email.trim().toLowerCase(),
          password,
          name: name.trim() || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Registration failed.');
        setBusy(false);
        return;
      }
      const wait = Number(data?.resendAfterSeconds);
      setSent({ email: email.trim().toLowerCase(), wait: Number.isFinite(wait) && wait >= 0 ? Math.floor(wait) : 60 });
      setPassword('');
      setConfirm('');
      setBusy(false);
    } catch {
      setError('Could not reach the server. Try again.');
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#f0f2f5] flex flex-col">
      <AuthHeader />

      <main className="flex-1 flex items-center justify-center p-6">
        {sent ? (
          <CheckEmailToFinish key="sent" email={sent.email} initialWait={sent.wait} onDifferent={() => setSent(null)} />
        ) : (
        <form
          onSubmit={onSubmit}
          className="w-full max-w-md bg-white border border-mci-border rounded-lg shadow-sm p-8"
        >
          <h1 className="text-lg font-bold text-mci-charcoal mb-1">Create account</h1>
          <p className="text-sm text-gray-500 mb-6">
            @motorcontrols.com email required. Choose your own password.
          </p>

          <label htmlFor="register-name" className="block text-[11px] font-semibold uppercase tracking-wider text-[#4B5563] mb-1">
            Name (optional)
          </label>
          <input
            id="register-name"
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full border border-gray-300 rounded px-3 py-2 text-sm mb-4 focus:outline-none focus:ring-2 focus:ring-[#1565A3] focus:ring-offset-2"
          />

          <label htmlFor="register-email" className="block text-[11px] font-semibold uppercase tracking-wider text-[#4B5563] mb-1">
            Work email
          </label>
          <input
            id="register-email"
            type="email"
            required
            autoComplete="username"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@motorcontrols.com"
            className="w-full border border-gray-300 rounded px-3 py-2 text-sm mb-4 focus:outline-none focus:ring-2 focus:ring-[#1565A3] focus:ring-offset-2"
          />

          <label htmlFor="register-password" className="block text-[11px] font-semibold uppercase tracking-wider text-[#4B5563] mb-1">
            Password
          </label>
          <input
            id="register-password"
            type="password"
            required
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            aria-describedby="password-rules"
            className="w-full border border-gray-300 rounded px-3 py-2 text-sm mb-4 focus:outline-none focus:ring-2 focus:ring-[#1565A3] focus:ring-offset-2"
          />
          <PasswordRules id="password-rules" password={password} />

          <label htmlFor="register-confirm" className="block text-[11px] font-semibold uppercase tracking-wider text-[#4B5563] mb-1">
            Confirm password
          </label>
          <input
            id="register-confirm"
            type="password"
            required
            autoComplete="new-password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            className="w-full border border-gray-300 rounded px-3 py-2 text-sm mb-4 focus:outline-none focus:ring-2 focus:ring-[#1565A3] focus:ring-offset-2"
          />

          {error ? (
            <FormError>{error}</FormError>
          ) : null}

          <button
            type="submit"
            disabled={busy}
            className="w-full h-9 bg-[#1565A3] text-white text-sm font-semibold rounded hover:bg-[#0D3D66] disabled:opacity-70 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1565A3] focus-visible:ring-offset-2"
          >
            {busy ? 'Creating account…' : 'Create account'}
          </button>

          <p className="text-sm text-gray-500 mt-5 text-center">
            Already have an account?{' '}
            <Link href="/login" className="text-[13px] font-medium text-[#1565A3] hover:underline focus:underline">
              Sign in
            </Link>
          </p>
        </form>
        )}
      </main>
    </div>
  );
}
