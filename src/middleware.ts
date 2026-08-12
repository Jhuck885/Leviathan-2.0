import { withAuth } from 'next-auth/middleware';

/**
 * Protect app routes. Login, register, auth API, and health stay public.
 */
export default withAuth({
  pages: {
    signIn: '/login',
  },
});

export const config = {
  matcher: [
    '/((?!login|register|api/auth|api/health|_next/static|_next/image|favicon.ico|branding|om-presets).*)',
  ],
};
