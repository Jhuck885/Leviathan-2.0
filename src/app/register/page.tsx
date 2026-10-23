'use client';

import { FormEvent, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AuthHeader } from '@/components/AuthHeader';
import { PasswordRules } from '@/components/PasswordRules';
import { validatePassword } from '@/lib/password-policy';

export default function RegisterPage() {
  const router = useRouter();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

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
      router.replace('/login?registered=1');
    } catch {
      setError('Could not reach the server. Try again.');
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
          <h1 className="text-lg font-bold text-mci-charcoal mb-1">Create account</h1>
          <p className="text-sm text-gray-500 mb-6">
            @motorcontrols.com email required. Choose your own password.
          </p>

          <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#4B5563] mb-1">
            Name (optional)
          </label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full border border-gray-300 rounded px-3 py-2 text-sm mb-4 focus:outline-none focus:ring-2 focus:ring-[#1565A3] focus:ring-offset-2"
          />

          <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#4B5563] mb-1">
            Work email
          </label>
          <input
            type="email"
            required
            autoComplete="username"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@motorcontrols.com"
            className="w-full border border-gray-300 rounded px-3 py-2 text-sm mb-4 focus:outline-none focus:ring-2 focus:ring-[#1565A3] focus:ring-offset-2"
          />

          <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#4B5563] mb-1">
            Password
          </label>
          <input
            type="password"
            required
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            aria-describedby="password-rules"
            className="w-full border border-gray-300 rounded px-3 py-2 text-sm mb-4 focus:outline-none focus:ring-2 focus:ring-[#1565A3] focus:ring-offset-2"
          />
          <PasswordRules id="password-rules" password={password} />

          <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#4B5563] mb-1">
            Confirm password
          </label>
          <input
            type="password"
            required
            autoComplete="new-password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            className="w-full border border-gray-300 rounded px-3 py-2 text-sm mb-4 focus:outline-none focus:ring-2 focus:ring-[#1565A3] focus:ring-offset-2"
          />

          {error ? (
            <p className="text-sm text-red-600 mb-4 bg-red-50 border border-red-200 rounded px-3 py-2">
              {error}
            </p>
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
      </main>
    </div>
  );
}
