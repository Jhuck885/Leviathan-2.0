import { withAuth } from 'next-auth/middleware';

/**
 * Protect app routes. Login + NextAuth API stay public.
 * Path A: all writers must sign in with @motorcontrols.com credentials.
 */
export default withAuth({
  pages: {
    signIn: '/login',
  },
});

export const config = {
  matcher: [
    /*
     * Match all paths except:
     * - /login
     * - /api/auth/*
     * - static assets / Next internals
     */
    '/((?!login|api/auth|_next/static|_next/image|favicon.ico|branding|om-presets).*)',
  ],
};
