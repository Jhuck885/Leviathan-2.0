'use client';

import { FormEvent, Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { AuthHeader } from '@/components/AuthHeader';
import { PasswordRules } from '@/components/PasswordRules';
import { validatePassword } from '@/lib/password-policy';

function Card({ children }: { children: React.ReactNode }) {
  return <div className="w-full max-w-md bg-white border border-mci-border rounded-lg shadow-sm p-8">{children}</div>;
}

function ExpiredLink() {
  return (
    <Card>
      <h1 className="text-lg font-bold text-mci-charcoal mb-3">Link expired</h1>
      <p role="alert" className="text-sm text-[#C41230] bg-red-50 border border-red-200 rounded px-3 py-2 mb-4">
        This reset link has expired or was already used.
      </p>
      <p className="text-sm text-gray-500 mb-5">Reset links work once and last 30 minutes. Ask for a new one.</p>
      <Link
        href="/forgot-password"
        className="block w-full text-center bg-mci-red text-white text-sm font-semibold uppercase tracking-wide py-2.5 rounded hover:bg-mci-red-dark"
      >
        Send a new link
      </Link>
      <p className="text-sm text-center mt-5">
        <Link href="/login" className="text-mci-red font-semibold hover:underline">
          Back to sign in
        </Link>
      </p>
    </Card>
  );
}

function ResetForm() {
  const router = useRouter();
  const token = useSearchParams().get('token') || '';
  const [state, setState] = useState<'checking' | 'ready' | 'expired'>('checking');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!token) {
      setState('expired');
      return;
    }
    fetch('/api/auth/reset-password?token=' + encodeURIComponent(token))
      .then((r) => r.json())
      .then((d) => setState(d?.usable ? 'ready' : 'expired'))
      .catch(() => setState('expired'));
  }, [token]);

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
      const res = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (data.invalidToken) setState('expired');
        else setError(data.error || 'Password reset failed. Try again.');
        setBusy(false);
        return;
      }
      router.replace('/login?reset=1');
    } catch {
      setError('Could not reach the server. Try again.');
      setBusy(false);
    }
  };

  if (state === 'checking') return <p className="text-sm text-gray-400">Checking link…</p>;
  if (state === 'expired') return <ExpiredLink />;

  return (
    <form onSubmit={onSubmit} className="w-full max-w-md bg-white border border-mci-border rounded-lg shadow-sm p-8">
      <h1 className="text-lg font-bold text-mci-charcoal mb-1">Choose a new password</h1>
      <p className="text-sm text-gray-500 mb-6">After this you will need to sign in again on your other devices.</p>

      <label htmlFor="new-password" className="block text-[11px] font-bold uppercase tracking-wider text-gray-400 mb-1">
        New password
      </label>
      <input
        id="new-password"
        type="password"
        required
        autoComplete="new-password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        aria-describedby="password-rules"
        className="w-full border border-gray-300 rounded px-3 py-2 text-sm mb-4 focus:outline-none focus:ring-2 focus:ring-mci-red/40 focus:border-mci-red"
      />
      <PasswordRules id="password-rules" password={password} />

      <label htmlFor="confirm-password" className="block text-[11px] font-bold uppercase tracking-wider text-gray-400 mb-1">
        Confirm password
      </label>
      <input
        id="confirm-password"
        type="password"
        required
        autoComplete="new-password"
        value={confirm}
        onChange={(e) => setConfirm(e.target.value)}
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
        {busy ? 'Saving…' : 'Set new password'}
      </button>
    </form>
  );
}

export default function ResetPasswordPage() {
  return (
    <div className="min-h-screen bg-[#f0f2f5] flex flex-col">
      <AuthHeader />
      <main className="flex-1 flex items-center justify-center p-6">
        <Suspense fallback={<p className="text-sm text-gray-400">Loading…</p>}>
          <ResetForm />
        </Suspense>
      </main>
    </div>
  );
}
