'use client';

import { useCallback, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { signOut, useSession } from 'next-auth/react';
import { HEADER_LOGO_HEIGHT } from '@/lib/brand-logos';
import { MCI_LOGO_DATA } from '@/lib/mci-logo-data';
import { OmAutosaveToggle } from './OmAutosaveToggle';
import { ChangePasswordDialog } from './ChangePasswordDialog';
import { AccountMenu, type AccountMenuHandle } from './AccountMenu';
import { Toast } from './Toast';

export const PASSWORD_CHANGED_TOAST = "Password changed. You've been signed out on other devices.";

const LINKS = [
  { href: '/dashboard', label: 'Dashboard' },
  { href: '/', label: 'Generator' },
  { href: '/om-builder', label: 'O&M Builder' },
] as const;

export function AppNav() {
  const pathname = usePathname();
  const { data } = useSession();
  const email = data?.user?.email;
  const name = data?.user?.name;
  const [changingPassword, setChangingPassword] = useState(false);
  const [toast, setToast] = useState(false);
  const menuRef = useRef<AccountMenuHandle>(null);
  const closeChangePassword = useCallback(() => {
    setChangingPassword(false);
    menuRef.current?.focusTrigger();
  }, []);
  const passwordChanged = useCallback(() => {
    setChangingPassword(false);
    menuRef.current?.focusTrigger();
    setToast(true);
  }, []);
  const closeToast = useCallback(() => setToast(false), []);

  return (
    <header className="bg-mci-charcoal border-b-[3px] border-mci-red relative sm:sticky top-0 z-50">
      <div className="max-w-[960px] mx-auto px-3.5 py-2 sm:py-0 sm:h-14 flex flex-wrap sm:flex-nowrap items-center gap-y-2 gap-x-2 sm:gap-4">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={MCI_LOGO_DATA}
          alt="MCI"
          style={{ height: HEADER_LOGO_HEIGHT, width: 'auto' }}
          className="object-contain shrink-0 max-h-8 sm:max-h-none"
        />

        <nav className="order-3 sm:order-none w-full sm:w-auto sm:flex-1 min-w-0 flex items-center gap-1 overflow-x-auto overscroll-x-contain nav-scroll">
          {LINKS.map(({ href, label }) => {
            const active =
              href === '/'
                ? pathname === '/'
                : pathname === href || pathname.startsWith(href + '/');
            return (
              <Link
                key={href}
                href={href}
                className={
                  'text-[11px] sm:text-[12px] font-semibold uppercase tracking-wide px-2.5 py-1.5 rounded whitespace-nowrap shrink-0 ' +
                  (active
                    ? 'bg-white/15 text-white'
                    : 'text-white/70 hover:text-white hover:bg-white/10')
                }
              >
                {label}
              </Link>
            );
          })}
        </nav>

        {email ? (
          <div className="ml-auto sm:ml-0 flex items-center gap-2.5 shrink-0">
            <OmAutosaveToggle />
            <AccountMenu
              ref={menuRef}
              name={name}
              email={email}
              onChangePassword={() => setChangingPassword(true)}
              onSignOut={() => signOut({ callbackUrl: '/login' })}
            />
          </div>
        ) : (
          <Link
            href={'/login?callbackUrl=' + encodeURIComponent(pathname || '/om-builder')}
            className="ml-auto sm:ml-0 text-[11px] font-semibold uppercase tracking-wide text-amber-200 hover:text-white whitespace-nowrap"
          >
            Sign in
          </Link>
        )}
      </div>
      {changingPassword ? <ChangePasswordDialog onClose={closeChangePassword} onChanged={passwordChanged} /> : null}
      {toast ? <Toast message={PASSWORD_CHANGED_TOAST} onClose={closeToast} /> : null}
    </header>
  );
}
