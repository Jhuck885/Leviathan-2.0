'use client';

import { useContext } from 'react';
import { SessionContext } from 'next-auth/react';

/**
 * The signed-in person's email, lower case ('' while the session loads or with no session
 * provider). Read from the context directly so a component rendered without a provider (tests)
 * gets '' instead of an error.
 */
export function useSignedInEmail(): string {
  const session = useContext(SessionContext);
  return (session?.data?.user?.email || '').trim().toLowerCase();
}
