import { appBaseUrl } from './password-reset';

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

/** True only when the request carries an Origin header naming one of this app's origins. */
export function isSameOriginRequest(headers: Headers): boolean {
  const origin = headers.get('origin');
  if (!origin || origin === 'null') return false;
  return allowedOrigins().has(origin);
}
