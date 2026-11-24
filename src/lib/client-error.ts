/**
 * Error visibility without an outside service: a page that crashes reports here and the server
 * writes one structured console.error line, kept by the host's runtime logs. Nothing is stored.
 *
 * Privacy: the line never carries an email, an error message, stack text, or a book number. Only
 * the error's type, code locations (file:line:col from the stack frames), the digest, and the
 * route with ids redacted. No imports, so client code can use it.
 */
export const CLIENT_ERROR_PATH = '/api/client-error';
export const CLIENT_ERROR_EVENT = 'client_error';

export const CLIENT_ERROR_LIMITS = {
  where: 40,
  name: 60,
  digest: 40,
  frames: 5,
  frame: 200,
  path: 200,
  /** Request body, bytes: anything larger is refused unread. */
  body: 8_000,
} as const;

/** Reports accepted per signed-in person per minute (per server instance). */
export const CLIENT_ERROR_PER_MINUTE = 20;
/** Reports one page load sends at most, so a render loop does not flood the log. */
export const CLIENT_ERROR_PER_PAGE = 5;

export type ClientErrorReport = {
  where: string;
  /** The error's type (TypeError, ChunkLoadError …), never its message. */
  name: string;
  /** Code locations only: "/_next/static/chunks/123.js:1:2345". */
  frames: string[];
  digest: string;
  /** The route with ids and book numbers redacted: "/om-builder", "/api/drafts/:id". */
  path: string;
};

/** A route segment the app itself names: lower-case words and hyphens. Anything else is data. */
const ROUTE_SEGMENT = /^[a-z][a-z-]{0,39}$/;

/** The path only (no query, no hash), with every segment that is not a plain route word as ":id". */
export function cleanErrorPath(raw: unknown): string {
  if (typeof raw !== 'string' || !raw.startsWith('/') || raw.startsWith('//')) return '';
  const pathname = raw.split(/[?#]/)[0];
  const segs = pathname.split('/').map((s, i) => (i === 0 || s === '' || ROUTE_SEGMENT.test(s) ? s : ':id'));
  return segs.join('/').slice(0, CLIENT_ERROR_LIMITS.path);
}

/** A frame as a code location only: the script's path (origin and query such as ?dpl= dropped), line and column. */
const LOCATION = /((?:https?:\/\/[^/\s()]+)?\/[A-Za-z0-9_./[\]@~-]*\.(?:m?js|tsx?|jsx?))(?:\?[^:\s()]*)?:(\d+):(\d+)/;

export function cleanFrame(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const m = raw.match(LOCATION);
  if (!m) return '';
  const file = m[1].replace(/^https?:\/\/[^/]+/, '');
  if (!/^\/[A-Za-z0-9_./[\]@~-]+$/.test(file)) return '';
  return `${file}:${m[2]}:${m[3]}`.slice(0, CLIENT_ERROR_LIMITS.frame);
}

/** The code locations in a stack, without any of its text (the message line is never read). */
export function framesFromStack(stack: unknown): string[] {
  if (typeof stack !== 'string') return [];
  return stack
    .split('\n')
    .map(cleanFrame)
    .filter(Boolean)
    .slice(0, CLIENT_ERROR_LIMITS.frames);
}

function cleanName(v: unknown): string {
  const s = typeof v === 'string' ? v : '';
  return /^[A-Za-z_$][\w$]{0,59}$/.test(s) ? s : 'Error';
}

/** A report as logged: known fields only, each checked against its shape. */
export function cleanClientError(body: unknown): ClientErrorReport | null {
  if (!body || typeof body !== 'object') return null;
  const b = body as Record<string, unknown>;
  const frames = Array.isArray(b.frames) ? b.frames.map(cleanFrame).filter(Boolean).slice(0, CLIENT_ERROR_LIMITS.frames) : [];
  const digest = typeof b.digest === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(b.digest) ? b.digest : '';
  return {
    where: (typeof b.where === 'string' ? b.where : '').replace(/[^a-z0-9-]/gi, '').slice(0, CLIENT_ERROR_LIMITS.where) || 'page',
    name: cleanName(b.name),
    frames,
    digest,
    path: cleanErrorPath(b.path),
  };
}

/** The report for one thrown value: type, code locations and digest; never its message. */
export function reportFor(error: unknown, where: string, path: string): ClientErrorReport {
  const e = (error && typeof error === 'object' ? error : {}) as { name?: unknown; stack?: unknown; digest?: unknown };
  return cleanClientError({ where, name: e.name, frames: framesFromStack(e.stack), digest: e.digest, path })!;
}

let sentThisPage = 0;

/** Test hook: a new page load. */
export function resetClientErrorCount() {
  sentThisPage = 0;
}

/** Sends a crash report from the browser. Never throws; a report that cannot be sent is dropped. */
export function reportClientError(error: unknown, where: string): void {
  if (typeof window === 'undefined' || sentThisPage >= CLIENT_ERROR_PER_PAGE) return;
  sentThisPage += 1;
  try {
    const report = reportFor(error, where, window.location.pathname);
    void fetch(CLIENT_ERROR_PATH, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(report),
      keepalive: true,
    }).catch(() => undefined);
  } catch {
    // No fetch: nothing to do.
  }
}
