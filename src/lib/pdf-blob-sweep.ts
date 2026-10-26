/**
 * Orphan sweep for section PDFs in the private Blob store.
 * Only blobs under om-pdfs/ are ever listed or deleted; every other prefix
 * (library/ in particular) is refused before each delete.
 */
import { createHash, timingSafeEqual } from 'node:crypto';
import { PDF_BLOB_DELETE_MAX_AGE_MS, PDF_BLOB_ORPHAN_GRACE_MS, PDF_BLOB_PREFIX, isValidPdfBlobPathname } from './pdf-blob-config';

export const SWEEP_PREFIX = PDF_BLOB_PREFIX;
export const SWEEP_CONFIRM = 'SWEEP';
export const SWEEP_MAX_ORPHANS = 50;
export const SWEEP_MAX_ORPHAN_RATIO = 0.25;
/** The ratio check only applies once the listing has at least this many blobs. */
export const SWEEP_RATIO_MIN_BLOBS = 20;

export class UnsweepablePathError extends Error {}

/** Throws unless the pathname is a PDF under om-pdfs/. Called right before every delete. */
export function assertSweepablePath(pathname: unknown): asserts pathname is string {
  if (
    typeof pathname !== 'string' ||
    pathname.startsWith('library/') ||
    !pathname.startsWith(SWEEP_PREFIX) ||
    !isValidPdfBlobPathname(pathname)
  ) {
    throw new UnsweepablePathError('Refusing to delete outside ' + SWEEP_PREFIX + ': ' + String(pathname));
  }
}

// Characters a path may contain: strict (our upload names) and lenient (spaces too).
const PATH_RUNS = [/^[A-Za-z0-9._/-]+/, /^[^\n"'<>?#]+/];

/**
 * Every om-pdfs/...pdf substring in a string (full URLs, bare pathnames, or
 * pathnames inside rich-text HTML). Over-matching only keeps more blobs.
 */
export function extractBlobPathnames(value: string): string[] {
  if (!value.includes('om-pdfs')) return [];
  const out = new Set<string>();
  // For every om-pdfs/ occurrence, emit each candidate ending at a ".pdf" boundary,
  // so "om-pdfs/a.pdf-x.pdf" yields both "om-pdfs/a.pdf" and the full name.
  const scan = (text: string) => {
    for (let i = text.indexOf('om-pdfs/'); i >= 0; i = text.indexOf('om-pdfs/', i + 1)) {
      for (const re of PATH_RUNS) {
        const run = text.slice(i).match(re)?.[0] || '';
        const lower = run.toLowerCase();
        for (let j = lower.indexOf('.pdf'); j >= 0; j = lower.indexOf('.pdf', j + 1)) {
          out.add(run.slice(0, j + 4));
        }
      }
    }
  };
  scan(value);
  try {
    scan(decodeURIComponent(value));
  } catch {
    scan(value.replace(/%2F/gi, '/').replace(/%20/g, ' '));
  }
  return [...out];
}

/** Every om-pdfs/ pathname mentioned anywhere in the given draft JSON. */
export function collectReferencedPathnames(values: unknown[]): Set<string> {
  const out = new Set<string>();
  const walk = (v: unknown, depth: number) => {
    if (depth > 64 || v == null) return;
    if (typeof v === 'string') {
      extractBlobPathnames(v).forEach((p) => out.add(p));
      return;
    }
    if (Array.isArray(v)) {
      v.forEach((x) => walk(x, depth + 1));
      return;
    }
    if (typeof v === 'object') Object.values(v as Record<string, unknown>).forEach((x) => walk(x, depth + 1));
  };
  values.forEach((v) => walk(v, 0));
  return out;
}

export type ListedBlob = { pathname: string; size: number; uploadedAt: Date | string };

export type SweepReport = {
  dryRun: boolean;
  scanned: number;
  referenced: number;
  tooNew: number;
  outsidePrefix: number;
  draftRows: number;
  orphans: { pathname: string; size: number; uploadedAt: string }[];
  deleted: string[];
  errors: string[];
  aborted?: string;
  /** Whether this run's SweepAudit row was written (for real runs, the row written before any delete). */
  audit: SweepAuditStatus;
};

export type SweepAuditStatus = 'saved' | 'failed';

/** Orphan pathnames kept in an audit row; the full count is stored separately. */
export const SWEEP_AUDIT_SAMPLE = 50;
const SWEEP_AUDIT_MAX_ERRORS = 20;

/** One persisted row per sweep run (see SweepAudit in prisma/schema.prisma). */
export type SweepAuditRecord = {
  mode: 'dry' | 'real';
  forced: boolean;
  startedAt: Date;
  endedAt: Date | null;
  scanned: number;
  referenced: number;
  tooNew: number;
  outsidePrefix: number;
  draftRows: number;
  orphanCount: number;
  orphanSample: string[];
  deletedCount: number;
  breaker: string | null;
  errors: string[];
};

/** Error text for the audit row and log: one line, no URLs (they can carry tokens), capped length. */
export function redactAuditText(text: string): string {
  return text
    .replace(/[a-z][a-z0-9+.-]*:\/\/[^\s"'<>]*/gi, '[url]')
    .replace(/\b(token|secret|key|signature|authorization|bearer)\b\s*[=:]?\s*\S+/gi, '$1=[redacted]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 300);
}

export function sweepAuditRecord(
  report: Omit<SweepReport, 'audit'>,
  opts: { dryRun: boolean; force?: boolean },
  startedAt: Date,
  endedAt: Date | null
): SweepAuditRecord {
  return {
    mode: opts.dryRun ? 'dry' : 'real',
    forced: !!opts.force,
    startedAt,
    endedAt,
    scanned: report.scanned,
    referenced: report.referenced,
    tooNew: report.tooNew,
    outsidePrefix: report.outsidePrefix,
    draftRows: report.draftRows,
    orphanCount: report.orphans.length,
    orphanSample: report.orphans.slice(0, SWEEP_AUDIT_SAMPLE).map((o) => o.pathname),
    deletedCount: report.deleted.length,
    breaker: report.aborted || null,
    errors: report.errors.slice(0, SWEEP_AUDIT_MAX_ERRORS).map(redactAuditText),
  };
}

export type SweepDeps = {
  /** One page of list({ prefix: 'om-pdfs/', cursor }). */
  listPage: (cursor?: string) => Promise<{ blobs: ListedBlob[]; cursor?: string; hasMore: boolean }>;
  /** All draft rows (every user and template), as JSON values to scan. */
  loadDrafts: () => Promise<unknown[]>;
  del: (pathnames: string[]) => Promise<void>;
  /**
   * Persists the run. write() returns the row id; real mode deletes nothing
   * unless it succeeded. finish() records the delete outcome afterwards.
   */
  audit: {
    write: (rec: SweepAuditRecord) => Promise<string>;
    finish: (id: string, rec: SweepAuditRecord) => Promise<void>;
  };
  now?: () => number;
  log?: (msg: string) => void;
};

export async function runSweep(
  deps: SweepDeps,
  opts: { dryRun: boolean; force?: boolean; graceMs?: number }
): Promise<SweepReport> {
  const graceMs = Math.max(opts.graceMs ?? PDF_BLOB_ORPHAN_GRACE_MS, PDF_BLOB_DELETE_MAX_AGE_MS);
  const clock = deps.now || Date.now;
  const now = clock();
  const startedAt = new Date(now);

  // List blobs before reading drafts, so a draft saved mid-run is still seen.
  const listed: ListedBlob[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < 1000; page++) {
    const res = await deps.listPage(cursor);
    listed.push(...res.blobs);
    if (!res.hasMore || !res.cursor) break;
    cursor = res.cursor;
  }
  const drafts = await deps.loadDrafts();
  const refs = collectReferencedPathnames(drafts);

  const report: SweepReport = {
    dryRun: opts.dryRun,
    scanned: listed.length,
    referenced: 0,
    tooNew: 0,
    outsidePrefix: 0,
    draftRows: drafts.length,
    orphans: [],
    deleted: [],
    errors: [],
    audit: 'failed',
  };
  const inPrefix: ListedBlob[] = [];
  for (const b of listed) {
    try {
      assertSweepablePath(b.pathname);
      inPrefix.push(b);
    } catch {
      report.outsidePrefix++;
    }
  }
  for (const b of inPrefix) {
    if (refs.has(b.pathname)) {
      report.referenced++;
      continue;
    }
    const at = new Date(b.uploadedAt).getTime();
    if (!Number.isFinite(at) || now - at < graceMs) {
      report.tooNew++;
      continue;
    }
    report.orphans.push({ pathname: b.pathname, size: b.size, uploadedAt: new Date(at).toISOString() });
  }

  if (!opts.force) {
    if (drafts.length === 0 && inPrefix.length > 0) report.aborted = 'no draft rows returned while blobs exist';
    else if (
      report.orphans.length > SWEEP_MAX_ORPHANS ||
      (inPrefix.length >= SWEEP_RATIO_MIN_BLOBS && report.orphans.length / inPrefix.length > SWEEP_MAX_ORPHAN_RATIO)
    ) {
      report.aborted = `orphan count ${report.orphans.length} of ${inPrefix.length} exceeds the limit`;
    }
  }

  // Dry runs and refused runs are complete here; a real run is finished after the deletes.
  const deleting = !opts.dryRun && !report.aborted;
  let auditId: string | null = null;
  try {
    auditId = await deps.audit.write(sweepAuditRecord(report, opts, startedAt, deleting ? null : new Date(clock())));
  } catch (err) {
    deps.log?.('om-pdfs sweep audit write failed: ' + redactAuditText(err instanceof Error ? err.message : 'error'));
  }
  report.audit = auditId ? 'saved' : 'failed';
  if (deleting && !auditId) report.aborted = 'audit record could not be written; nothing was deleted';

  if (!opts.dryRun && !report.aborted) {
    const batch: string[] = [];
    const flush = async () => {
      if (!batch.length) return;
      const paths = batch.splice(0);
      try {
        paths.forEach((p) => assertSweepablePath(p));
        await deps.del(paths);
        report.deleted.push(...paths);
      } catch (err) {
        report.errors.push(err instanceof Error ? err.message : 'delete failed');
      }
    };
    for (const o of report.orphans) {
      assertSweepablePath(o.pathname);
      batch.push(o.pathname);
      if (batch.length >= 20) await flush();
    }
    await flush();
    try {
      await deps.audit.finish(auditId!, sweepAuditRecord(report, opts, startedAt, new Date(clock())));
    } catch (err) {
      deps.log?.('om-pdfs sweep audit finish failed: ' + redactAuditText(err instanceof Error ? err.message : 'error'));
    }
  }

  deps.log?.(
    JSON.stringify({
      sweep: 'om-pdfs',
      dryRun: report.dryRun,
      scanned: report.scanned,
      referenced: report.referenced,
      tooNew: report.tooNew,
      outsidePrefix: report.outsidePrefix,
      draftRows: report.draftRows,
      orphans: report.orphans.length,
      aborted: report.aborted || null,
      orphanPathnames: report.orphans.map((o) => o.pathname),
      deleted: report.deleted,
      errors: report.errors.length,
    })
  );
  return report;
}

/** Constant-time, length-safe compare of the Authorization header with "Bearer CRON_SECRET". */
export function cronAuthorized(header: string | null, secret = process.env.CRON_SECRET): boolean {
  const s = (secret || '').trim();
  if (!s || !header) return false;
  const h = (v: string) => createHash('sha256').update(v).digest();
  return timingSafeEqual(h(header), h('Bearer ' + s));
}
