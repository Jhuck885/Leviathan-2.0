/**
 * Redacted Master view for non-owners (PLAN §2c). One builder; list + GET + picker use it.
 */
import { bookRole } from './om-book-role';
import { isWetBrandedMaster } from './om-brand-resolve';
import { masterDivisionOf, masterNameOf, WORKING_OF_KEY, MASTER_OF_KEY, PUBLISHED_AT_KEY } from './om-master-link';
import { masterDisplayTitle } from './om-unnumbered';
import { isOwner } from './owner';

/** Ctx keys a non-owner needs to render / print a Master. No link keys, labels, or identity. */
export const MASTER_PUBLIC_CTX_KEYS = [
  'documentNumber',
  'num',
  'projectType',
  'projectTypeName',
  'docType',
  'docTypeName',
  'wetTemplateId',
  'psTemplateId',
  'wspTemplateId',
  'blankDocument',
  'client',
  'description',
  'projectNumber',
  'revision',
  'revisionLabel',
  'sectionOverrides',
  'masterName',
  'masterDivision',
] as const;

/** Top-level book keys sent on GET for a non-owner Master (plus role / name / publishedOn). */
export const MASTER_PUBLIC_BOOK_KEYS = [
  'documentNumber',
  'role',
  'name',
  'division',
  'kind',
  'publishedOn',
  'fields',
  'customSections',
  'mediaMap',
  'cover',
  'revisionRows',
  'sectionOverrides',
  'ctx',
] as const;

function asCtx(raw: unknown): Record<string, unknown> {
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
}

/** YYYY-MM-DD in America/Chicago from a stored timestamp (or ''). */
export function publishedOnYmd(iso: unknown): string {
  const t = Date.parse(String(iso || ''));
  if (!Number.isFinite(t)) return '';
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Chicago',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(t));
  const y = parts.find((p) => p.type === 'year')?.value;
  const m = parts.find((p) => p.type === 'month')?.value;
  const d = parts.find((p) => p.type === 'day')?.value;
  return y && m && d ? `${y}-${m}-${d}` : '';
}

/** "Oct 27" from a YYYY-MM-DD publishedOn (no timezone shift). */
export function formatPublishedOnYmd(ymd: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(ymd || '').trim());
  if (!m) return '';
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${months[+m[2] - 1]} ${+m[3]}`;
}

function masterDivision(documentNumber: string, ctx: Record<string, unknown>): string {
  const named = masterDivisionOf(ctx);
  if (named) return named;
  if (isWetBrandedMaster(documentNumber)) return 'TRT';
  const pt = String(ctx.projectType || '').trim().toUpperCase();
  return pt || 'PS';
}

function masterKind(ctx: Record<string, unknown>): string {
  const k = String(ctx.docType || 'OMM').trim().toUpperCase();
  return k || 'OMM';
}

function publicCtx(ctx: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const k of MASTER_PUBLIC_CTX_KEYS) {
    if (k in ctx) out[k] = ctx[k];
  }
  // Never leak link / label / owner identity through ctx.
  delete out.manualStatus;
  delete out.masterNumber;
  delete out.ownerEmail;
  delete out[WORKING_OF_KEY];
  delete out[MASTER_OF_KEY];
  delete out[PUBLISHED_AT_KEY];
  delete out.fromMaster;
  return out;
}

export type MasterPublicBook = {
  documentNumber: string;
  role: 'master';
  name: string;
  division: string;
  kind: string;
  publishedOn: string;
  fields: unknown;
  customSections: unknown;
  mediaMap: unknown;
  cover: unknown;
  revisionRows: unknown;
  sectionOverrides: unknown;
  ctx: Record<string, unknown>;
};

/** Full GET body for a non-owner opening a Master. */
export function masterPublicView(book: Record<string, unknown>): MasterPublicBook {
  const documentNumber = String(book.documentNumber || '').trim();
  const ctx = asCtx(book.ctx);
  const named = masterNameOf(ctx) || String(ctx.masterName || '').trim();
  const name = masterDisplayTitle({
    documentNumber,
    masterName: named,
    projectType: ctx.projectType,
  });
  const sectionOverrides =
    book.sectionOverrides ?? ctx.sectionOverrides ?? { hidden: [], titles: {}, numbers: {} };
  // Keep the real owner-set name only — never invent "(unnamed)" into masterName.
  const nextCtx: Record<string, unknown> = { ...ctx, documentNumber };
  if (named) nextCtx.masterName = named;
  else delete nextCtx.masterName;
  return {
    documentNumber,
    role: 'master',
    name,
    division: masterDivision(documentNumber, ctx),
    kind: masterKind(ctx),
    publishedOn: publishedOnYmd(book.updatedAt || book.savedAt),
    fields: book.fields ?? {},
    customSections: book.customSections ?? {},
    mediaMap: book.mediaMap ?? {},
    cover: book.cover ?? {},
    revisionRows: Array.isArray(book.revisionRows) ? book.revisionRows : [],
    sectionOverrides,
    ctx: publicCtx(nextCtx),
  };
}

export type MasterPublicSummary = {
  id: string;
  documentNumber: string;
  role: 'master';
  name: string;
  division: string;
  kind: string;
  publishedOn: string;
  /** Listed for DraftsList layout; empty for non-owners. */
  client: string;
  description: string;
  projectType: string;
  revision: string;
  status: string;
  /** Date-only YYYY-MM-DD for sort; UI prefers publishedOn. */
  updatedAt: string;
  createdBy: null;
  updatedBy: null;
  sizeBytes: number;
  masterName: string;
};

/** List-row redaction for a non-owner Master (no content, no identity, date-only). */
export function masterPublicSummary(row: {
  documentNumber: string;
  client?: string;
  description?: string;
  projectType?: string;
  revision?: string;
  status?: string;
  updatedAt?: string;
  manualStatus?: string;
  masterName?: string;
  workingOf?: string;
  ctx?: unknown;
}): MasterPublicSummary {
  const ctx = asCtx(row.ctx);
  if (row.manualStatus) ctx.manualStatus = row.manualStatus;
  if (row.masterName) ctx.masterName = row.masterName;
  if (row.projectType && !ctx.projectType) ctx.projectType = row.projectType;
  const documentNumber = String(row.documentNumber || '').trim();
  const named = masterNameOf(ctx) || String(row.masterName || '').trim();
  const name = masterDisplayTitle({
    documentNumber,
    masterName: named,
    projectType: ctx.projectType || row.projectType,
  });
  const publishedOn = publishedOnYmd(row.updatedAt);
  const division = masterDivision(documentNumber, ctx);
  return {
    id: documentNumber,
    documentNumber,
    role: 'master',
    name,
    division,
    kind: masterKind(ctx),
    publishedOn,
    client: '',
    description: '',
    projectType: division,
    revision: '',
    status: String(row.status || 'draft'),
    updatedAt: publishedOn,
    createdBy: null,
    updatedBy: null,
    sizeBytes: 0,
    // Empty until the owner names it — Create document stays hidden (spec-rev3).
    masterName: named,
  };
}

/** True when this stored book should be redacted for the viewer. */
export function needsMasterPublicView(email: unknown, documentNumber: string, book: Record<string, unknown> | null | undefined): boolean {
  if (!book) return false;
  if (isOwner(email)) return false;
  return bookRole(documentNumber, book) === 'master';
}
