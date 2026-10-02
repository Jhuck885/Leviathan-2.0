import type { NextAuthOptions } from 'next-auth';
import CredentialsProvider from 'next-auth/providers/credentials';
import { verifyUserCredentials, authConfigured } from './auth-users';

export const authOptions: NextAuthOptions = {
  providers: [
    CredentialsProvider({
      id: 'credentials',
      name: 'Email',
      credentials: {
        email: { label: 'Email', type: 'email', placeholder: 'you@motorcontrols.com' },
        password: { label: 'Password', type: 'password' },
      },
      async authorize(credentials) {
        if (!authConfigured()) {
          throw new Error(
            'Database not configured. Set DATABASE_URL on Vercel, then register.'
          );
        }
        const email = (credentials?.email || '').trim();
        const password = credentials?.password || '';
        if (!email || !password) return null;
        const user = await verifyUserCredentials(email, password);
        if (!user) return null;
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
    maxAge: 30 * 24 * 60 * 60,
    updateAge: 24 * 60 * 60,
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
