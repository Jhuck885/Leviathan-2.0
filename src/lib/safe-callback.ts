/** Where sign-in lands when no usable return path was given. */
export const DEFAULT_AFTER_SIGN_IN = '/dashboard';

const PROBE_ORIGIN = 'http://local.invalid';

function decodeAll(value: string): string | null {
  let current = value;
  for (let i = 0; i < 5; i++) {
    let next: string;
    try {
      next = decodeURIComponent(current);
    } catch {
      return null;
    }
    if (next === current) return current;
    current = next;
  }
  return current;
}

function isLocalPath(value: string): boolean {
  if (!value.startsWith('/') || value.startsWith('//')) return false;
  // Backslashes and control characters (including tab/newline) are never part of an app path.
  if (/[\\\u0000-\u001f\u007f]/.test(value)) return false;
  return true;
}

/**
 * Returns the return path to use after sign-in: an app-relative path such as `/om-builder?x=1`,
 * or `/dashboard` when the value is missing or is not a plain path on this site.
 */
export function safeCallbackPath(raw: string | null | undefined): string {
  if (typeof raw !== 'string') return DEFAULT_AFTER_SIGN_IN;
  const value = raw.trim();
  if (!value || !isLocalPath(value)) return DEFAULT_AFTER_SIGN_IN;
  const decoded = decodeAll(value);
  if (decoded === null || !isLocalPath(decoded)) return DEFAULT_AFTER_SIGN_IN;
  try {
    const url = new URL(value, PROBE_ORIGIN);
    if (url.origin !== PROBE_ORIGIN) return DEFAULT_AFTER_SIGN_IN;
    const path = url.pathname + url.search + url.hash;
    // The path as the browser will use it (dot segments resolved) must pass the same check.
    const pathDecoded = decodeAll(path);
    if (!isLocalPath(path) || pathDecoded === null || !isLocalPath(pathDecoded)) return DEFAULT_AFTER_SIGN_IN;
    return path;
  } catch {
    return DEFAULT_AFTER_SIGN_IN;
  }
}
