'use client';

import { SessionContext, SessionProvider } from 'next-auth/react';
import { useContext, type ReactNode } from 'react';
import { SessionEmailContext } from '@/lib/session-email-context';

/** Passes the session's email down through a next-auth-free context. */
export function SessionEmailBridge({ children }: { children: ReactNode }) {
  const session = useContext(SessionContext);
  const email = session?.data?.user?.email ?? null;
  return <SessionEmailContext.Provider value={email}>{children}</SessionEmailContext.Provider>;
}

export function Providers({ children }: { children: ReactNode }) {
  return (
    <SessionProvider>
      <SessionEmailBridge>{children}</SessionEmailBridge>
    </SessionProvider>
  );
}
