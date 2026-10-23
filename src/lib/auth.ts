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
  isSignInLocked,
  recordSignInFailure,
  clearEmailThrottle,
} from './auth-throttle';

const DAY = 24 * 60 * 60;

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
        // Locked: refuse without checking the password; same answer as a wrong password.
        if (await isSignInLocked(keys)) return null;

        const user = await verifyUserCredentials(email, password);
        if (!user) {
          await recordSignInFailure(keys);
          return null;
        }
        await clearEmailThrottle(keys);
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
    maxAge: 15 * DAY,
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
      if (token.email && isTokenStale(token, await getPasswordChangedAt(token.email))) {
        // next-auth clears the session cookie when the jwt callback throws.
        throw new Error('Session ended: password changed');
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
