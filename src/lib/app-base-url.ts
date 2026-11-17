// Edge-safe (no Node or database imports): used by middleware as well as server routes.

export const DEFAULT_APP_BASE_URL = 'https://www.mcidocs.xyz';

/** Links come only from APP_BASE_URL (never the request host). */
export function appBaseUrl(): string {
  const raw = (process.env.APP_BASE_URL || '').trim() || DEFAULT_APP_BASE_URL;
  return raw.replace(/\/+$/, '');
}
