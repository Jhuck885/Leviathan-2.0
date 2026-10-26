import { getRevisionLabel, parseDocumentNumber } from '@/domain/document-number';
import { revisionTableForCopy } from './om-front-matter';
import { withoutManualStatus } from './om-unnumbered';

/**
 * Copy to new number starts a new job from an existing book. The content (sections, text, hidden
 * sections, figures, tables, alerts, legend) is copied; the old job's details are not:
 * client, description, project number and revision in the context, the job lines on the cover, and
 * the revision history.
 */

type Book = Record<string, unknown>;

/** Cover lines that describe the job, cleared in a copy. Layout, banner and the system image stay. */
export const COVER_JOB_FIELDS = ['projectTitle', 'systemSpecs', 'numberLineAbove', 'numberLineBelow'] as const;

/** Context fields that describe the job, reset in a copy. */
export const CTX_JOB_FIELDS = ['client', 'description', 'projectNumber', 'revision', 'revisionLabel'] as const;

function asObject(v: unknown): Record<string, unknown> {
  return v && typeof v === 'object' && !Array.isArray(v) ? { ...(v as Record<string, unknown>) } : {};
}

/** The copy's context: the source's, on the new number, with the job fields reset. */
export function copyContext(prevCtx: unknown, to: string): Record<string, unknown> {
  // A copy is a new book: it never starts as a Master.
  const ctx: Record<string, unknown> = { ...withoutManualStatus(asObject(prevCtx)), documentNumber: to, num: to };
  CTX_JOB_FIELDS.forEach((k) => {
    ctx[k] = '';
  });
  // The project number and revision belong to the new number, so take them from there when it parses.
  const parsed = parseDocumentNumber(to);
  if (parsed?.projectNumber) ctx.projectNumber = parsed.projectNumber;
  if (parsed?.revision) {
    // REVA and REVa are the same revision; the labels are keyed by the upper-case code ('A').
    const revision = parsed.revision.toUpperCase();
    ctx.revision = revision;
    ctx.revisionLabel = getRevisionLabel(revision);
  }
  return ctx;
}

/** The copy's cover: the source's layout and images, without its job lines. */
export function copyCover(prevCover: unknown, to: string): Record<string, unknown> {
  const cover = asObject(prevCover);
  COVER_JOB_FIELDS.forEach((k) => {
    if (k in cover) cover[k] = '';
  });
  if ('documentNumber' in cover) cover.documentNumber = to;
  // An edited Revision History table keeps its columns; its rows are the old job's history.
  if ('revisionTable' in cover) {
    const table = revisionTableForCopy(cover.revisionTable);
    if (table) {
      cover.revisionTable = table;
      cover.revisionTableCopied = true;
    } else {
      delete cover.revisionTable;
      delete cover.revisionTableCopied;
    }
  }
  return cover;
}

/** The whole copied book (server or browser copy), ready to save under `to`. */
export function resetJobDetailsForCopy(book: Book, to: string, ctx?: Record<string, unknown>): Book {
  return {
    ...book,
    documentNumber: to,
    ctx: ctx || copyContext(book.ctx, to),
    cover: copyCover(book.cover, to),
    revisionRows: [],
  };
}
