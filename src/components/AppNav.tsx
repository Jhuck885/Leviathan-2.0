'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { signOut, useSession } from 'next-auth/react';
import { HEADER_LOGO_HEIGHT } from '@/lib/brand-logos';
import { MCI_LOGO_DATA } from '@/lib/mci-logo-data';

const LINKS = [
  { href: '/dashboard', label: 'Dashboard' },
  { href: '/', label: 'Generator' },
  { href: '/om-builder', label: 'O&M Builder' },
] as const;

/**
 * Authenticated chrome: logo, primary nav, email, sign out.
 */
export function AppNav() {
  const pathname = usePathname();
  const { data } = useSession();
  const email = data?.user?.email;

  return (
    <header className="bg-mci-charcoal border-b-[3px] border-mci-red sticky top-0 z-50">
      <div className="max-w-[960px] mx-auto px-3.5 h-14 flex items-center gap-4">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={MCI_LOGO_DATA}
          alt="MCI"
          style={{ height: HEADER_LOGO_HEIGHT, width: 'auto' }}
          className="object-contain shrink-0"
        />

        <nav className="flex items-center gap-1 flex-1 min-w-0">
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
                  'text-[12px] font-semibold uppercase tracking-wide px-2.5 py-1.5 rounded ' +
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
          <div className="flex items-center gap-2.5 shrink-0">
            <span className="text-[11px] text-white/70 hidden sm:inline max-w-[180px] truncate">
              {email}
            </span>
            <button
              type="button"
              onClick={() => signOut({ callbackUrl: '/login' })}
              className="text-[11px] font-semibold uppercase tracking-wide text-amber-200 hover:text-white"
            >
              Sign out
            </button>
          </div>
        ) : null}
      </div>
    </header>
  );
}
