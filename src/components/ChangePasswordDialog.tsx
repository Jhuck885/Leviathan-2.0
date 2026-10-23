'use client';

import { FormEvent, useEffect, useRef, useState } from 'react';
import { OmPopupClose } from './OmPopupClose';
import { PasswordRules } from './PasswordRules';
import {
  FieldError,
  FormError,
  LABEL_CLS,
  LockoutNotice,
  PasswordField,
  PrimaryButton,
  SECONDARY_BTN,
} from './auth-ui';
import { validatePassword } from '@/lib/password-policy';

type Field = 'current' | 'new' | 'confirm';
type FieldErrors = Partial<Record<Field, string>>;

/** Signed-in password change, in the app's dialog shell. Calls onChanged after a success. */
export function ChangePasswordDialog({ onClose, onChanged }: { onClose: () => void; onChanged: () => void }) {
  const [current, setCurrent] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [rulesShown, setRulesShown] = useState(false);
  const [checkedConfirm, setCheckedConfirm] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [error, setError] = useState('');
  const [lockout, setLockout] = useState('');
  const [busy, setBusy] = useState(false);
  const [submits, setSubmits] = useState(0);
  const panelRef = useRef<HTMLDivElement>(null);
  const currentRef = useRef<HTMLInputElement>(null);
  const newRef = useRef<HTMLInputElement>(null);
  const confirmRef = useRef<HTMLInputElement>(null);
  const typed = !!(current || password || confirm);

  useEffect(() => {
    currentRef.current?.focus();
  }, []);

  // Esc always closes; Tab stays inside the dialog.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key !== 'Tab' || !panelRef.current) return;
      const focusables = Array.from(
        panelRef.current.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), [href], [tabindex]:not([tabindex="-1"])')
      );
      if (!focusables.length) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const matches = confirm.length > 0 && confirm === password;
  const mismatch = !matches && checkedConfirm !== null && checkedConfirm.length > 0 && checkedConfirm !== password;
  const errs: FieldErrors = { ...fieldErrors, ...(mismatch ? { confirm: "Passwords don't match" } : {}) };

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setLockout('');
    if (!current) {
      setFieldErrors({ current: 'Enter your current password' });
      currentRef.current?.focus();
      return;
    }
    if (!validatePassword(password).ok) {
      setFieldErrors({});
      setRulesShown(true);
      newRef.current?.focus();
      return;
    }
    if (password === current) {
      setFieldErrors({ new: "Choose a password you haven't used here" });
      newRef.current?.focus();
      return;
    }
    if (confirm !== password) {
      setFieldErrors({});
      setCheckedConfirm(confirm || ' ');
      confirmRef.current?.focus();
      return;
    }
    setFieldErrors({});
    setBusy(true);
    setSubmits((n) => n + 1);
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
      setBusy(false);
      if (res.ok) {
        onChanged();
        return;
      }
      const msg = typeof data.error === 'string' ? data.error : 'Password change failed. Try again.';
      if (res.status === 429) setLockout(msg);
      else if (data.field === 'current' || data.field === 'new' || data.field === 'confirm') {
        setFieldErrors({ [data.field]: msg });
        const target = data.field === 'current' ? currentRef : data.field === 'new' ? newRef : confirmRef;
        target.current?.focus();
      } else setError(msg);
    } catch {
      setError('Could not reach the server. Try again.');
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-[#1C1C1C]/40 p-2 sm:p-4"
      onMouseDown={(e) => {
        // A scrim click cancels only while nothing has been typed.
        if (e.target === e.currentTarget && !typed) onClose();
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="change-password-title"
        className="relative w-full max-w-[440px] rounded-lg border border-mci-border bg-white shadow-xl max-h-[90vh] overflow-y-auto"
      >
        <OmPopupClose onClick={onClose} label="Close" />
        <div className="border-b border-gray-100 px-4 py-3 pr-10">
          <h2 id="change-password-title" className="text-[15px] font-semibold text-[#1C1C1C]">
            Change password
          </h2>
        </div>
        <form onSubmit={onSubmit} noValidate>
          <div className="px-4 pt-4">
            <label htmlFor="current-password" className={LABEL_CLS}>
              Current password
            </label>
            <PasswordField
              ref={currentRef}
              id="current-password"
              autoComplete="current-password"
              value={current}
              onChange={(e) => setCurrent(e.target.value)}
              invalid={!!errs.current}
              aria-describedby={errs.current ? 'current-password-error' : undefined}
              resetKey={submits}
            />
            {errs.current ? <FieldError id="current-password-error">{errs.current}</FieldError> : null}

            <label htmlFor="change-new-password" className={LABEL_CLS}>
              New password
            </label>
            <PasswordField
              ref={newRef}
              id="change-new-password"
              autoComplete="new-password"
              value={password}
              onFocus={() => setRulesShown(true)}
              onChange={(e) => setPassword(e.target.value)}
              invalid={!!errs.new}
              aria-describedby={'change-password-rules' + (errs.new ? ' change-new-password-error' : '')}
              resetKey={submits}
            />
            {errs.new ? <FieldError id="change-new-password-error">{errs.new}</FieldError> : null}
            {rulesShown || password ? <PasswordRules id="change-password-rules" password={password} /> : null}

            <label htmlFor="change-confirm-password" className={LABEL_CLS}>
              Confirm new password
            </label>
            <PasswordField
              ref={confirmRef}
              id="change-confirm-password"
              autoComplete="new-password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              onBlur={() => setCheckedConfirm(confirm)}
              invalid={!!errs.confirm}
              aria-describedby={errs.confirm ? 'change-confirm-password-error' : matches ? 'change-confirm-password-match' : undefined}
              resetKey={submits}
            />
            {errs.confirm ? <FieldError id="change-confirm-password-error">{errs.confirm}</FieldError> : null}
            {matches ? (
              <p id="change-confirm-password-match" className="-mt-3 mb-4 text-[12px] text-[#166534]">
                <span aria-hidden="true" className="mr-1">✓</span>Passwords match
              </p>
            ) : null}

            {lockout ? <LockoutNotice>{lockout}</LockoutNotice> : null}
            {error ? <FormError>{error}</FormError> : null}
          </div>
          <div className="flex justify-end gap-2 border-t border-gray-100 px-4 py-3">
            <button type="button" onClick={onClose} disabled={busy} className={SECONDARY_BTN}>
              Cancel
            </button>
            <PrimaryButton busy={busy} label="Change password" busyLabel="Changing…" className="" />
          </div>
        </form>
      </div>
    </div>
  );
}
