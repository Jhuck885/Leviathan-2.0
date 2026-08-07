'use client';

import Link from 'next/link';
import { signOut, useSession } from 'next-auth/react';

/**
 * Compact session strip for Generator (which has its own brand header).
 */
export function HomeSessionBar() {
  const { data } = useSession();
  const email = data?.user?.email;

  return (
    <div className="bg-mci-charcoal/95 text-white text-[11px] px-4 py-1.5 flex items-center justify-between gap-3 border-b border-black/20">
      <nav className="flex items-center gap-3">
        <Link href="/dashboard" className="font-semibold uppercase tracking-wide hover:text-amber-200">
          Dashboard
        </Link>
        <span className="text-white/30">|</span>
        <span className="text-white/70 uppercase tracking-wide">Generator</span>
        <span className="text-white/30">|</span>
        <Link href="/om-builder" className="font-semibold uppercase tracking-wide hover:text-amber-200">
          O&amp;M Builder
        </Link>
      </nav>
      <div className="flex items-center gap-3">
        {email ? <span className="opacity-80 hidden sm:inline">{email}</span> : null}
        <button
          type="button"
          onClick={() => signOut({ callbackUrl: '/login' })}
          className="font-semibold uppercase tracking-wide hover:text-amber-200"
        >
          Sign out
        </button>
      </div>
    </div>
  );
}
