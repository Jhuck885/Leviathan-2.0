'use client';

import { FormEvent, useEffect, useRef, useState } from 'react';
import { PasswordRules } from './PasswordRules';
import { validatePassword } from '@/lib/password-policy';

const inputCls =
  'w-full border border-gray-300 rounded px-3 py-2 text-sm mb-4 focus:outline-none focus:ring-2 focus:ring-mci-red/40 focus:border-mci-red';
const labelCls = 'block text-[11px] font-bold uppercase tracking-wider text-gray-400 mb-1';

export function ChangePasswordDialog({ onClose }: { onClose: () => void }) {
  const [current, setCurrent] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const first = useRef<HTMLInputElement>(null);

  useEffect(() => {
    first.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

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
      const res = await fetch('/api/auth/change-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword: current, newPassword: password, confirmPassword: confirm }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 401) {
        window.location.href = '/login';
        return;
      }
      if (!res.ok) {
        setError(data.error || 'Password change failed. Try again.');
        setBusy(false);
        return;
      }
      setDone(true);
    } catch {
      setError('Could not reach the server. Try again.');
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[60] bg-black/40 flex items-center justify-center p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="change-password-title"
        className="w-full max-w-md bg-white border border-mci-border rounded-lg shadow-lg p-8 max-h-[calc(100vh-2rem)] overflow-y-auto"
      >
        <h2 id="change-password-title" className="text-lg font-bold text-mci-charcoal mb-1">
          Change password
        </h2>
        {done ? (
          <>
            <p role="status" className="text-sm text-green-800 bg-green-50 border border-green-200 rounded px-3 py-2 mt-4 mb-5">
              Password changed. You stay signed in here; other devices will need to sign in again.
            </p>
            <button
              type="button"
              onClick={onClose}
              className="w-full bg-mci-red text-white text-sm font-semibold uppercase tracking-wide py-2.5 rounded hover:bg-mci-red-dark"
            >
              Done
            </button>
          </>
        ) : (
          <form onSubmit={onSubmit}>
            <p className="text-sm text-gray-500 mb-6">Other devices will need to sign in again.</p>
            <label htmlFor="current-password" className={labelCls}>
              Current password
            </label>
            <input
              ref={first}
              id="current-password"
              type="password"
              required
              autoComplete="current-password"
              value={current}
              onChange={(e) => setCurrent(e.target.value)}
              className={inputCls}
            />
            <label htmlFor="change-new-password" className={labelCls}>
              New password
            </label>
            <input
              id="change-new-password"
              type="password"
              required
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              aria-describedby="change-password-rules"
              className={inputCls}
            />
            <PasswordRules id="change-password-rules" password={password} />
            <label htmlFor="change-confirm-password" className={labelCls}>
              Confirm new password
            </label>
            <input
              id="change-confirm-password"
              type="password"
              required
              autoComplete="new-password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              className={inputCls}
            />
            {error ? (
              <p role="alert" className="text-sm text-[#C41230] mb-4 bg-red-50 border border-red-200 rounded px-3 py-2">
                {error}
              </p>
            ) : null}
            <div className="flex gap-3">
              <button
                type="button"
                onClick={onClose}
                className="flex-1 border border-gray-300 text-gray-700 text-sm font-semibold uppercase tracking-wide py-2.5 rounded hover:bg-gray-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="flex-1 bg-mci-red text-white text-sm font-semibold uppercase tracking-wide py-2.5 rounded hover:bg-mci-red-dark disabled:opacity-60"
              >
                {busy ? 'Saving…' : 'Change password'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
