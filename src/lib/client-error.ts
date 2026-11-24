/**
 * Error visibility without an outside service: a page that crashes reports here and the server
 * writes one structured console.error line, kept by the host's runtime logs. Nothing is stored.
 *
 * Privacy: the line never carries an email, an error message, stack text, or a book number. Only
 * the error's type, Next bundle locations (file:line:col, allowlisted), the digest, and the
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
 * A code location, allowlisted: only a Next bundle file is kept, either a browser chunk under
 * /_next/static/ or a server bundle under .next/server/. Its origin, any folders before .next and any
 * query such as ?dpl= are dropped, and the line and column are kept. Every folder must be a lower-case
 * route word, a [param] or a (group), and the file must be a lower-case chunk name. Anything else is
 * dropped entirely: app routes, a book number, an email, source paths. The whole string must be the
 * location.
 */
const LOCATION = /^(?:https?:\/\/[A-Za-z0-9.-]+(?::\d+)?)?(\/[^\s()?:@]+)(?:\?[^\s()@]*)?:(\d+):(\d+)$/;
const BUNDLE_DIR = /^(?:[a-z0-9][a-z0-9_-]*|\[{1,2}(?:\.\.\.)?[a-zA-Z]+\]{1,2}|\([a-z0-9-]+\))$/;
const BUNDLE_FILE = /^[a-z0-9][a-z0-9_-]*(?:\.[a-z0-9_-]+)*\.m?js$/;

function bundlePath(path: string): string {
  let rest: string;
  if (path.startsWith('/_next/static/')) rest = path;
  else {
    const at = path.indexOf('/.next/server/');
    if (at < 0) return '';
    rest = path.slice(at + 1);
  }
  const segs = rest.split('/').filter((s, i) => !(i === 0 && s === ''));
  const file = segs.pop() || '';
  // segs now starts with "_next","static" or ".next","server"; check the folders after those two.
  if (!BUNDLE_FILE.test(file) || segs.length < 2 || !segs.slice(2).every((d) => BUNDLE_DIR.test(d))) return '';
  return (rest.startsWith('/') ? '/' : '') + [...segs, file].join('/');
}

export function cleanFrame(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const m = raw.trim().match(LOCATION);
  if (!m) return '';
  const file = bundlePath(m[1]);
  if (!file) return '';
  return `${file}:${m[2]}:${m[3]}`.slice(0, CLIENT_ERROR_LIMITS.frame);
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
