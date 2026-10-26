'use client';

import { forwardRef, useCallback, useEffect, useId, useImperativeHandle, useRef, useState } from 'react';

export function accountInitials(name: string | null | undefined, email: string): string {
  const parts = (name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  if (parts.length === 1) return parts[0][0].toUpperCase();
  return (email.split('@')[0][0] || '?').toUpperCase();
}

export type AccountMenuHandle = { focusTrigger: () => void };

type Props = {
  name?: string | null;
  email: string;
  onChangePassword: () => void;
  onSignOut: () => void;
};

const ITEM =
  'block w-full text-left px-3 h-7 text-[12px] text-[#1C1C1C] hover:bg-[#EEF4FA] focus:bg-[#EEF4FA] focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#1565A3]';

/** Account trigger at the far right of the app bar, with Change password… and Sign out. */
export const AccountMenu = forwardRef<AccountMenuHandle, Props>(function AccountMenu(
  { name, email, onChangePassword, onSignOut },
  ref
) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const menuId = useId();
  const firstName = (name || '').trim().split(/\s+/)[0] || '';
  const who = (name || '').trim() || email;

  useImperativeHandle(ref, () => ({ focusTrigger: () => triggerRef.current?.focus() }), []);

  const items = () => Array.from(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') || []);

  const close = useCallback((refocus: boolean) => {
    setOpen(false);
    if (refocus) triggerRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!open) return;
    items()[0]?.focus();
    const onDown = (e: MouseEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  const onMenuKey = (e: React.KeyboardEvent) => {
    const list = items();
    const i = list.indexOf(document.activeElement as HTMLElement);
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      list[(i + 1) % list.length]?.focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      list[(i - 1 + list.length) % list.length]?.focus();
    } else if (e.key === 'Home') {
      e.preventDefault();
      list[0]?.focus();
    } else if (e.key === 'End') {
      e.preventDefault();
      list[list.length - 1]?.focus();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      close(true);
    } else if (e.key === 'Tab') {
      setOpen(false);
    }
  };

  const onTriggerKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      setOpen(true);
    }
  };

  return (
    <div ref={wrapRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        onKeyDown={onTriggerKey}
        aria-label={`Account menu for ${who}`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        className="flex items-center gap-2 rounded px-1 py-1 text-white hover:bg-white/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1565A3] focus-visible:ring-offset-2 focus-visible:ring-offset-mci-charcoal"
      >
        {firstName ? <span className="hidden md:inline text-[13px] text-white max-w-[140px] truncate">{firstName}</span> : null}
        <span
          aria-hidden="true"
          className="h-7 w-7 rounded-full bg-[#EEF4FA] text-[#1565A3] text-[12px] font-semibold flex items-center justify-center"
        >
          {accountInitials(name, email)}
        </span>
        <span aria-hidden="true" className="text-[10px] text-white/70">
          ▾
        </span>
      </button>
      {open ? (
        <div
          ref={menuRef}
          id={menuId}
          role="menu"
          aria-label="Account"
          onKeyDown={onMenuKey}
          className="absolute right-0 top-full mt-1 w-[240px] rounded-md border border-[#E5E7EB] bg-white py-1 shadow-lg z-[60]"
        >
          <div role="presentation" className="px-3 pt-1.5 pb-2">
            {name ? <div className="text-[12px] font-semibold text-[#1C1C1C] truncate">{name}</div> : null}
            <div className="text-[12px] text-[#4A4A4A] [overflow-wrap:anywhere]">{email}</div>
          </div>
          <div role="separator" className="my-1 h-px bg-[#E5E7EB]" />
          <button
            type="button"
            role="menuitem"
            tabIndex={-1}
            className={ITEM}
            onClick={() => {
              setOpen(false);
              onChangePassword();
            }}
          >
            Change password…
          </button>
          <div role="separator" className="my-1 h-px bg-[#E5E7EB]" />
          <button
            type="button"
            role="menuitem"
            tabIndex={-1}
            className={ITEM}
            onClick={() => {
              setOpen(false);
              onSignOut();
            }}
          >
            Sign out
          </button>
        </div>
      ) : null}
    </div>
  );
});
