import { NextResponse, type NextFetchEvent, type NextRequest } from 'next/server';
import { withAuth, type NextRequestWithAuth } from 'next-auth/middleware';
import { needsSignIn, refusedCrossOrigin } from '@/lib/request-guard';
import { CROSS_ORIGIN_REFUSED } from '@/lib/same-origin';

const requireSignIn = withAuth({
  pages: {
    signIn: '/login',
  },
});

export default function middleware(req: NextRequest, event: NextFetchEvent) {
  // Every POST/PUT/PATCH/DELETE under /api must come from this app's own pages.
  if (refusedCrossOrigin(req)) {
    return NextResponse.json({ error: CROSS_ORIGIN_REFUSED }, { status: 403 });
  }
  if (!needsSignIn(req.nextUrl.pathname)) return NextResponse.next();
  return requireSignIn(req as NextRequestWithAuth, event);
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|branding|om-presets|fonts/).*)'],
};
