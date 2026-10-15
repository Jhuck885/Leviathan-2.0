'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { signOut, useSession } from 'next-auth/react';
import { HEADER_LOGO_HEIGHT } from '@/lib/brand-logos';
import { MCI_LOGO_DATA } from '@/lib/mci-logo-data';
import { OmAutosaveToggle } from './OmAutosaveToggle';

const LINKS = [
  { href: '/dashboard', label: 'Dashboard' },
  { href: '/', label: 'Generator' },
  { href: '/om-builder', label: 'O&M Builder' },
  { href: '/components', label: 'Components' },
] as const;

export function AppNav() {
  const pathname = usePathname();
  const { data } = useSession();
  const email = data?.user?.email;

  return (
    <header className="bg-mci-charcoal border-b-[3px] border-mci-red sticky top-0 z-50">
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
            <span className="text-[11px] text-white/70 hidden md:inline max-w-[180px] truncate">
              {email}
            </span>
            <button
              type="button"
              onClick={() => signOut({ callbackUrl: '/login' })}
              className="text-[11px] font-semibold uppercase tracking-wide text-amber-200 hover:text-white whitespace-nowrap"
            >
              Sign out
            </button>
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
    </header>
  );
}
