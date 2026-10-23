'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { signOut } from 'next-auth/react';
import { ChangePasswordDialog } from './ChangePasswordDialog';

export function AccountMenu({ email }: { email: string }) {
  const [open, setOpen] = useState(false);
  const [dialog, setDialog] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const closeDialog = useCallback(() => setDialog(false), []);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (wrap.current && !wrap.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const item = 'block w-full text-left px-3 py-2 text-[13px] text-gray-700 hover:bg-gray-100';
  return (
    <div ref={wrap} className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-amber-200 hover:text-white whitespace-nowrap"
      >
        <span className="normal-case font-normal text-white/70 hidden md:inline max-w-[180px] truncate">{email}</span>
        <span className="md:hidden">Account</span>
        <span aria-hidden="true">▾</span>
      </button>
      {open ? (
        <div role="menu" className="absolute right-0 mt-2 w-48 bg-white border border-mci-border rounded shadow-lg py-1 z-50">
          <p className="px-3 py-1.5 text-[11px] text-gray-500 truncate md:hidden">{email}</p>
          <button
            type="button"
            role="menuitem"
            className={item}
            onClick={() => {
              setOpen(false);
              setDialog(true);
            }}
          >
            Change password
          </button>
          <button type="button" role="menuitem" className={item} onClick={() => signOut({ callbackUrl: '/login' })}>
            Sign out
          </button>
        </div>
      ) : null}
      {dialog ? <ChangePasswordDialog onClose={closeDialog} /> : null}
    </div>
  );
}
