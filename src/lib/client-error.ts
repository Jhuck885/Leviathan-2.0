/**
 * Error visibility without an outside service: a page that crashes reports here, the server writes
 * one structured console.error line (kept by the host's runtime logs) and, when the ClientErrorLog
 * table exists, a capped row the owner reads at /errors. No imports, so client code can use it.
 */
export const CLIENT_ERROR_PATH = '/api/client-error';
export const CLIENT_ERROR_EVENT = 'client_error';

export const CLIENT_ERROR_LIMITS = {
  where: 60,
  message: 500,
  stack: 4000,
  digest: 120,
  path: 300,
  userAgent: 300,
  /** Request body, bytes: anything larger is refused unread. */
  body: 16_000,
} as const;

/** Rows kept in ClientErrorLog: older ones are dropped as new ones land. */
export const CLIENT_ERROR_KEEP = 1000;
/** Reports accepted per signed-in person per minute (per server instance). */
export const CLIENT_ERROR_PER_MINUTE = 20;
/** Reports one page load sends at most, so a render loop does not flood the log. */
export const CLIENT_ERROR_PER_PAGE = 5;

/** The owner's /errors page. */
export const ERRORS_NOT_SET_UP = 'Error history is not set up on this database yet. Crashes still go to the runtime log.';
export const ERRORS_NONE = 'No errors reported.';

export type ClientErrorReport = {
  where: string;
  message: string;
  stack: string;
  digest: string;
  path: string;
  userAgent: string;
};

function cut(v: unknown, max: number): string {
  return typeof v === 'string' ? v.slice(0, max) : '';
}

/**
 * The address without anything that could carry a token: the path, and only the builder's `doc`
 * (the book number, needed to find the book the error was on).
 */
export function cleanErrorPath(raw: unknown): string {
  if (typeof raw !== 'string' || !raw.startsWith('/')) return '';
  try {
    const url = new URL(raw, 'http://local');
    const doc = url.searchParams.get('doc');
    return (url.pathname + (doc ? '?doc=' + encodeURIComponent(doc) : '')).slice(0, CLIENT_ERROR_LIMITS.path);
  } catch {
    return '';
  }
}

/** A report as stored and logged: known fields only, each cut to its limit. null without a message. */
export function cleanClientError(body: unknown): ClientErrorReport | null {
  if (!body || typeof body !== 'object') return null;
  const b = body as Record<string, unknown>;
  const message = cut(b.message, CLIENT_ERROR_LIMITS.message).trim();
  if (!message) return null;
  return {
    where: cut(b.where, CLIENT_ERROR_LIMITS.where).replace(/[^a-z0-9-]/gi, '') || 'page',
    message,
    stack: cut(b.stack, CLIENT_ERROR_LIMITS.stack),
    digest: cut(b.digest, CLIENT_ERROR_LIMITS.digest),
    path: cleanErrorPath(b.path),
    userAgent: cut(b.userAgent, CLIENT_ERROR_LIMITS.userAgent),
  };
}

let sentThisPage = 0;

/** Test hook: a new page load. */
export function resetClientErrorCount() {
  sentThisPage = 0;
}

/** Sends a crash report from the browser. Never throws; a report that cannot be sent is dropped. */
export function reportClientError(error: { message?: string; stack?: string; digest?: string } | unknown, where: string): void {
  if (typeof window === 'undefined' || sentThisPage >= CLIENT_ERROR_PER_PAGE) return;
  sentThisPage += 1;
  const e = (error && typeof error === 'object' ? error : { message: String(error) }) as {
    message?: string;
    stack?: string;
    digest?: string;
  };
  const report = {
    where,
    message: String(e.message || 'Unknown error'),
    stack: String(e.stack || ''),
    digest: String(e.digest || ''),
    path: window.location.pathname + window.location.search,
    userAgent: navigator.userAgent,
  };
  try {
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
