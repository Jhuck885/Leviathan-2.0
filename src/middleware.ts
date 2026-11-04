import { withAuth } from 'next-auth/middleware';


export default withAuth({
  pages: {
    signIn: '/login',
  },
});

export const config = {
  matcher: [
    '/((?!login|register|forgot-password|reset-password|api/auth|api/health|api/om/publish-attach-probe|api/pdf-blobs/sweep|_next/static|_next/image|favicon.ico|branding|om-presets|fonts/).*)',
  ],
};
