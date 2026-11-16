// Edge-safe helpers for src/middleware.ts.
import type { NextRequest } from 'next/server';
import { isSameOriginRequest, isStateChangingMethod } from './same-origin';

/** Pages and API routes that handle their own access (no sign-in redirect in middleware). */
const OPEN_PATH = /^\/(?:login|register|forgot-password|reset-password|verify-email|api\/auth|api\/health|api\/pdf-blobs\/sweep)/;

export function needsSignIn(pathname: string): boolean {
  return !OPEN_PATH.test(pathname);
}

/** A state-changing API request that did not come from this app's own pages. */
export function refusedCrossOrigin(req: Pick<NextRequest, 'method' | 'headers' | 'nextUrl'>): boolean {
  if (!req.nextUrl.pathname.startsWith('/api/')) return false;
  if (!isStateChangingMethod(req.method)) return false;
  return !isSameOriginRequest(req.headers, req.nextUrl.origin);
}
