import type { NextAuthOptions } from 'next-auth';
import type { JWT } from 'next-auth/jwt';
import CredentialsProvider from 'next-auth/providers/credentials';
import {
  verifyUserCredentials,
  authConfigured,
  normalizeEmail,
  getPasswordChangedAt,
} from './auth-users';
import {
  clientIpFromHeaders,
  throttleKeys,
  LOCKED_ERROR_PREFIX,
  lockMinutes,
  reserveAttemptDetailed,
  signInKeyPolicies,
  type Reservation,
  recordSignInSuccess,
} from './auth-throttle';
import { UNVERIFIED_ERROR } from './email-verification-shared';

const DAY = 24 * 60 * 60;
/** A session ends after this long without use (rolling: each day of use extends it). */
export const SESSION_IDLE_MAX_AGE_S = 7 * DAY;
/** However much it is used, a session ends this long after sign-in. */
export const SESSION_ABSOLUTE_MAX_MS = 30 * DAY * 1000;

/**
 * True once a session is older than the absolute limit. authAt is stamped at sign-in; a token
 * without it predates the limit and is ended once (iat is no use here: each refresh resets it).
 */
export function isPastSessionLimit(token: JWT, nowMs = Date.now()): boolean {
  if (typeof token.authAt !== 'number') return true;
  return nowMs - token.authAt > SESSION_ABSOLUTE_MAX_MS;
}

/**
 * A session is stale when the password changed after it signed in.
 * authAt is stamped once at sign-in (epoch ms); older tokens fall back to iat (seconds).
 */
export function isTokenStale(token: JWT, passwordChangedAtMs: number | null): boolean {
  if (passwordChangedAtMs == null) return false;
  const authAt =
    typeof token.authAt === 'number'
      ? token.authAt
      : typeof token.iat === 'number'
        ? token.iat * 1000
        : 0;
  return authAt < passwordChangedAtMs;
}

export const authOptions: NextAuthOptions = {
  providers: [
    CredentialsProvider({
      id: 'credentials',
      name: 'Email',
      credentials: {
        email: { label: 'Email', type: 'email', placeholder: 'you@motorcontrols.com' },
        password: { label: 'Password', type: 'password' },
      },
      async authorize(credentials, req) {
        if (!authConfigured()) {
          throw new Error(
            'Database not configured. Set DATABASE_URL on Vercel, then register.'
          );
        }
        const email = normalizeEmail(credentials?.email || '');
        const password = credentials?.password || '';
        if (!email || !password) return null;

        const keys = throttleKeys(email, clientIpFromHeaders(req?.headers));
        // The attempt is counted before the password check. A locked key gets the lock
        // message (how long to wait) whether or not the account exists.
        let reservation: Reservation;
        try {
          reservation = await reserveAttemptDetailed(signInKeyPolicies(keys));
        } catch (err) {
          console.error('sign-in throttle unavailable', err);
          return null;
        }
        if (!reservation.ok) throw new Error(LOCKED_ERROR_PREFIX + lockMinutes(reservation.retryAfterMs));

        const user = await verifyUserCredentials(email, password);
        if (!user) return null;
        // Only someone with the right password learns the account is waiting on its email link.
        if (user.pending) throw new Error(UNVERIFIED_ERROR);
        try {
          await recordSignInSuccess(keys);
        } catch (err) {
          console.error('sign-in throttle reset failed', err);
        }
        return {
          id: user.email,
          email: user.email,
          name: user.name,
        };
      },
    }),
  ],
  session: {
    strategy: 'jwt',
    maxAge: SESSION_IDLE_MAX_AGE_S,
    updateAge: DAY,
  },
  pages: {
    signIn: '/login',
    error: '/login',
  },
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.email = user.email;
        token.name = user.name;
        token.authAt = Date.now();
        return token;
      }
      if (!token.email) return token;
      // Before the database lookup, so a database outage (which fails open below) cannot keep
      // a session past the limit. next-auth clears the session cookie when the jwt callback throws.
      if (isPastSessionLimit(token)) throw new Error('Session ended');
      let account: Awaited<ReturnType<typeof getPasswordChangedAt>>;
      try {
        account = await getPasswordChangedAt(token.email);
      } catch (err) {
        // Fails open on purpose: a database hiccup must not sign everyone out, so the session is
        // kept. Trade-off: while the database is unreachable, a session that a password change
        // should have ended stays valid until the check succeeds again.
        console.error('session password check failed', err);
        return token;
      }
      if (!account.exists || isTokenStale(token, account.changedAtMs)) {
        // next-auth clears the session cookie when the jwt callback throws.
        throw new Error('Session ended');
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        session.user.email = (token.email as string) || session.user.email;
        session.user.name = (token.name as string) || session.user.name;
      }
      return session;
    },
  },
  secret: process.env.NEXTAUTH_SECRET,
};
