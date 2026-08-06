'use client';

import { signOut, useSession } from 'next-auth/react';

export function HomeSessionBar() {
  const { data } = useSession();
  const email = data?.user?.email;

  if (!email) return null;

  return (
    <div className="bg-mci-charcoal/95 text-white text-[11px] px-4 py-1.5 flex items-center justify-end gap-3 border-b border-black/20">
      <span className="opacity-80">{email}</span>
      <button
        type="button"
        onClick={() => signOut({ callbackUrl: '/login' })}
        className="font-semibold uppercase tracking-wide hover:text-amber-200"
      >
        Sign out
      </button>
    </div>
  );
}
