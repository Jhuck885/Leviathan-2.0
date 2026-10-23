import { createContext } from 'react';

/**
 * The signed-in user's email, provided by Providers from the next-auth session.
 * Kept free of next-auth so components that read it (the change-number dialog) can be
 * bundled on their own without pulling next-auth's client into the bundle.
 * Undefined/null means no session (or no provider): owner-only UI stays hidden.
 */
export const SessionEmailContext = createContext<string | null | undefined>(undefined);
