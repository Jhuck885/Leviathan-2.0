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

/**
 * A code location: the script's path (an origin and a query such as ?dpl= are dropped), line and
 * column, and nothing else. The whole string must be the location. A path with "@" (an email) or
 * any character a bundled script path does not use is refused.
 */
const LOCATION = /^(?:https?:\/\/[A-Za-z0-9.-]+(?::\d+)?)?(\/[A-Za-z0-9_./[\]~-]*\.(?:m?js|tsx?|jsx?))(?:\?[^\s()@]*)?:(\d+):(\d+)$/;

export function cleanFrame(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const m = raw.trim().match(LOCATION);
  if (!m) return '';
  return `${m[1]}:${m[2]}:${m[3]}`.slice(0, CLIENT_ERROR_LIMITS.frame);
}

/** One V8 stack frame line: "    at fn (LOC)" or "    at LOC". Anything else is not a frame. */
const AT_FRAME = /^\s+at (?:(?:async |new )?[^\s()]+ \(([^()\s]+)\)|([^()\s]+))$/;

/**
 * The code locations in a stack, without any of its text. Line 1 is the error's message and is
 * skipped; after it only real "at" frames are read, so a message that quotes a path (one line or
 * several) never becomes a frame.
 */
export function framesFromStack(stack: unknown): string[] {
  if (typeof stack !== 'string') return [];
  const out: string[] = [];
  for (const line of stack.split('\n').slice(1)) {
    const m = line.match(AT_FRAME);
    const frame = m ? cleanFrame(m[1] ?? m[2]) : '';
    if (frame) out.push(frame);
    if (out.length >= CLIENT_ERROR_LIMITS.frames) break;
  }
  return out;
}

function cleanName(v: unknown): string {
  const s = typeof v === 'string' ? v : '';
  return /^[A-Za-z_$][\w$]{0,59}$/.test(s) ? s : 'Error';
}

const WHERE = /^[a-z][a-z-]{0,39}$/;

/** A report as logged: known fields only, each checked against its shape. */
export function cleanClientError(body: unknown): ClientErrorReport | null {
  if (!body || typeof body !== 'object') return null;
  const b = body as Record<string, unknown>;
  const frames = Array.isArray(b.frames) ? b.frames.map(cleanFrame).filter(Boolean).slice(0, CLIENT_ERROR_LIMITS.frames) : [];
  // Next's digest is a number or a hex hash; anything else (a book number, text) is dropped.
  const digest = typeof b.digest === 'string' && /^(?:\d{1,40}|[0-9a-f]{1,40})$/.test(b.digest) ? b.digest : '';
  // "where" is a name the app sets (page, om-builder, server-route). Anything else, such as an
  // email or a book number, is not cleaned into something readable: it becomes "page".
  const where = typeof b.where === 'string' && WHERE.test(b.where) ? b.where : 'page';
  return {
    where,
    name: cleanName(b.name),
    frames,
    digest,
    path: cleanErrorPath(b.path),
  };
}

/** The report for one thrown value: type, code locations and digest; never its message. */
/** One property of a thrown value; a throwing getter or proxy trap reads as nothing. */
function readProp(error: unknown, key: 'name' | 'stack' | 'digest'): unknown {
  try {
    if (!error || (typeof error !== 'object' && typeof error !== 'function')) return undefined;
    const v = (error as Record<string, unknown>)[key];
    return typeof v === 'string' ? v : undefined;
  } catch {
    return undefined;
  }
}

/** The report for one thrown value: type, code locations and digest; never its message. Never throws. */
export function reportFor(error: unknown, where: string, path: string): ClientErrorReport {
  try {
    return cleanClientError({
      where,
      name: readProp(error, 'name'),
      frames: framesFromStack(readProp(error, 'stack')),
      digest: readProp(error, 'digest'),
      path,
    })!;
  } catch {
    return { where: 'page', name: 'Error', frames: [], digest: '', path: '' };
  }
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
