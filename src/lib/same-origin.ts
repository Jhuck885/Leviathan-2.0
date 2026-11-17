// Edge-safe: middleware runs this on every state-changing API request.
import { appBaseUrl } from './app-base-url';

function originOf(url: string | undefined): string | null {
  if (!url) return null;
  try {
    return new URL(url.includes('://') ? url : `https://${url}`).origin;
  } catch {
    return null;
  }
}

/** Origins this app is served from: APP_BASE_URL, NEXTAUTH_URL and this Vercel deployment. Never the Host header. */
export function allowedOrigins(): Set<string> {
  const list = [appBaseUrl(), process.env.NEXTAUTH_URL, process.env.VERCEL_URL, process.env.VERCEL_BRANCH_URL]
    .map(originOf)
    .filter((o): o is string => !!o);
  return new Set(list);
}

/**
 * True only when the request carries an Origin header naming one of this app's origins.
 * `requestOrigin` (the origin the request was sent to) also counts, so the app keeps working on
 * any domain it is served from; a page on another site can never send its own origin there.
 */
export function isSameOriginRequest(headers: Headers, requestOrigin?: string): boolean {
  const origin = headers.get('origin');
  if (!origin || origin === 'null') return false;
  if (requestOrigin && origin === requestOrigin) return true;
  return allowedOrigins().has(origin);
}

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/** Methods that can change data; these must come from the app's own pages. */
export function isStateChangingMethod(method: string): boolean {
  return !SAFE_METHODS.has(method.toUpperCase());
}

export const CROSS_ORIGIN_REFUSED = 'Request refused.';
