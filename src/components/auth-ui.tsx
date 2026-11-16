'use client';

// Shared pieces for the sign-in and password screens (auth flow spec rev2, section 0).
import { forwardRef, useEffect, useRef, useState, type InputHTMLAttributes, type ReactNode } from 'react';
import { AuthHeader } from './AuthHeader';

export const FOCUS_RING = 'focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1565A3] focus-visible:ring-offset-2';
export const LABEL_CLS = 'block text-[11px] font-semibold uppercase tracking-wider text-[#4B5563] mb-1';
export const LINK_CLS =
  'text-[13px] font-medium text-[#1565A3] hover:underline focus:underline rounded-sm ' + FOCUS_RING;
export const PRIMARY_BTN =
  'inline-flex items-center justify-center gap-2 h-9 px-4 rounded bg-[#1565A3] text-white text-sm font-semibold hover:bg-[#0D3D66] disabled:opacity-70 ' +
  FOCUS_RING;
export const SECONDARY_BTN =
  'inline-flex items-center justify-center gap-2 h-9 px-4 rounded border border-gray-300 bg-white text-sm font-semibold text-[#1C1C1C] hover:bg-gray-50 disabled:text-[#6B7280] disabled:bg-gray-50 ' +
  FOCUS_RING;

export function inputCls(invalid = false, withToggle = false): string {
  return (
    'w-full border rounded px-3 py-2 text-sm text-[#1C1C1C] placeholder:text-[#6B7280] focus:outline-none focus:ring-2 focus:ring-[#1565A3] focus:ring-offset-2 ' +
    (invalid ? 'border-[#C41230] ' : 'border-gray-300 ') +
    (withToggle ? 'pr-10' : '')
  );
}

/** Dark MCI bar, grey page, one centred card. */
export function AuthPage({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen bg-[#F0F2F5] flex flex-col">
      <AuthHeader />
      <main className="flex-1 flex items-center justify-center p-4 sm:p-6">{children}</main>
    </div>
  );
}

export const CARD_CLS = 'w-full max-w-[360px] bg-white border border-[#E5E7EB] rounded-lg p-6';

/** h1 that takes focus when the screen appears, so a screen reader announces it. */
export function AuthHeading({ children, className = '' }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    ref.current?.focus();
  }, []);
  return (
    <h1 ref={ref} tabIndex={-1} className={'text-[18px] font-semibold text-[#1C1C1C] mb-1 focus:outline-none ' + className}>
      {children}
    </h1>
  );
}

export function Muted({ children, className = 'mb-5' }: { children: ReactNode; className?: string }) {
  return <p className={'text-[13px] text-[#4A4A4A] ' + className}>{children}</p>;
}

export function Spinner() {
  return (
    <svg aria-hidden="true" className="h-[14px] w-[14px] animate-spin" viewBox="0 0 24 24" fill="none">
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.35" strokeWidth="3" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

/** Primary button with the busy spinner; same width either way. */
export function PrimaryButton({
  busy,
  label,
  busyLabel,
  className = 'w-full',
}: {
  busy: boolean;
  label: string;
  busyLabel: string;
  className?: string;
}) {
  return (
    <button type="submit" disabled={busy} aria-busy={busy} className={PRIMARY_BTN + ' ' + className}>
      {busy ? <Spinner /> : null}
      {busy ? busyLabel : label}
    </button>
  );
}

/** Wrong credentials, bad link, server problem: red box above the primary button. */
export function FormError({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="text-[13px] text-[#C41230] bg-[#FEF2F2] border border-[#FECACA] rounded px-3 py-2 mb-4">
      {children}
    </p>
  );
}

/** Lockout: a calm wait, not a mistake. */
export function LockoutNotice({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="flex gap-2 text-[13px] text-[#4A4A4A] bg-[#F2F2F2] border border-[#E0E0E0] rounded px-3 py-2 mb-4">
      <span aria-hidden="true">⏱</span>
      <span>{children}</span>
    </p>
  );
}

export function SuccessNotice({ children, className = 'mb-4' }: { children: ReactNode; className?: string }) {
  return (
    <p role="status" className={'flex gap-2 text-[13px] text-[#166534] bg-[#F0FDF4] border border-[#BBF7D0] rounded px-3 py-2 ' + className}>
      <span aria-hidden="true">✓</span>
      <span>{children}</span>
    </p>
  );
}

/** Resend wait as m:ss. */
export function formatWait(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

export function EnvelopeBadge() {
  return (
    <div aria-hidden="true" className="h-10 w-10 rounded-full bg-[#EEF4FA] text-[#1565A3] flex items-center justify-center mb-3">
      <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <rect x="3" y="5" width="18" height="14" rx="2" />
        <path d="M3 7l9 6 9-6" />
      </svg>
    </div>
  );
}

export function FieldError({ id, children }: { id: string; children: ReactNode }) {
  return (
    <p id={id} className="-mt-3 mb-4 text-[12px] text-[#C41230]">
      <span aria-hidden="true" className="font-bold mr-1">!</span>
      {children}
    </p>
  );
}

function EyeIcon({ off }: { off: boolean }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
      <circle cx="12" cy="12" r="3" />
      {off ? <path d="M3 3l18 18" /> : null}
    </svg>
  );
}

type PasswordFieldProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'className'> & {
  invalid?: boolean;
  /** Changes to this value hide the password again (e.g. a submit counter). */
  resetKey?: number;
};

/** Password input with the show/hide eye inside its right end. */
export const PasswordField = forwardRef<HTMLInputElement, PasswordFieldProps>(function PasswordField(
  { invalid = false, resetKey, ...rest },
  ref
) {
  const [shown, setShown] = useState(false);
  useEffect(() => setShown(false), [resetKey]);
  return (
    <div className="relative mb-4">
      <input
        ref={ref}
        type={shown ? 'text' : 'password'}
        aria-invalid={invalid || undefined}
        className={inputCls(invalid, true)}
        {...rest}
      />
      <button
        type="button"
        onClick={() => setShown((v) => !v)}
        aria-label={shown ? 'Hide password' : 'Show password'}
        aria-pressed={shown}
        className={
          'absolute right-1 top-1/2 -translate-y-1/2 h-8 w-8 inline-flex items-center justify-center rounded text-[#4A4A4A] hover:text-[#1C1C1C] ' +
          FOCUS_RING
        }
      >
        <EyeIcon off={shown} />
      </button>
    </div>
  );
});

/** Carries a typed email between the auth screens without putting it in a URL. */
const EMAIL_KEY = 'lev-auth-email';
export function rememberAuthEmail(email: string): void {
  try {
    if (email) sessionStorage.setItem(EMAIL_KEY, email);
    else sessionStorage.removeItem(EMAIL_KEY);
  } catch {
    // Storage blocked; the field is just left empty.
  }
}
export function recallAuthEmail(): string {
  try {
    return sessionStorage.getItem(EMAIL_KEY) || '';
  } catch {
    return '';
  }
}

export const LOCKED_PREFIX = 'LOCKED:';
export function lockoutText(minutes: number): string {
  return `Too many attempts. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}.`;
}
