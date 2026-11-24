/**
 * Lev1 -> Lev2 O&M book (OmManualDraft) import: row shape, column mapping and per-row checks.
 * Pure; no I/O. JSON columns are carried as the exact text Postgres returns for `col::text`, so the
 * import never re-serializes a book (no key reordering, no number reformatting).
 */
import { createHash } from 'node:crypto';
import { isPlaceholderDocNumber, PLACEHOLDER_PREFIX } from '@/lib/om-unnumbered';
import { pdfIsAvailable, type SectionPdfAttachment } from '@/lib/om-media';

/** The JSON columns of OmManualDraft, in table order. Each is jsonb NOT NULL on both sides. */
export const DRAFT_JSON_COLUMNS = ['ctx', 'fields', 'customSections', 'mediaMap', 'cover', 'revisionRows'] as const;
export type DraftJsonColumn = (typeof DRAFT_JSON_COLUMNS)[number];

/** One OmManualDraft row, every column. JSON columns as text, timestamps as ISO strings (ms). */
export interface DraftRow {
  id: string;
  documentNumber: string;
  templateId: string;
  ctx: string;
  fields: string;
  customSections: string;
  mediaMap: string;
  cover: string;
  revisionRows: string;
  status: string;
  createdBy: string | null;
  updatedBy: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Column order used by SELECT and INSERT. */
export const DRAFT_COLUMNS: readonly (keyof DraftRow)[] = [
  'id',
  'documentNumber',
  'templateId',
  ...DRAFT_JSON_COLUMNS,
  'status',
  'createdBy',
  'updatedBy',
  'createdAt',
  'updatedAt',
];

/**
 * The column contract both databases must match exactly (name, type, NOT NULL). The import maps
 * every column 1:1 with no transform except timestamps (read as UTC, written back as naive UTC, as
 * Prisma stores them). Any difference blocks the plan; nothing is defaulted.
 */
export const EXPECTED_COLUMNS: readonly ColumnInfo[] = [
  { name: 'id', type: 'text', notNull: true },
  { name: 'documentNumber', type: 'text', notNull: true },
  { name: 'templateId', type: 'text', notNull: true },
  ...DRAFT_JSON_COLUMNS.map((name) => ({ name, type: 'jsonb', notNull: true })),
  { name: 'status', type: 'text', notNull: true },
  { name: 'createdBy', type: 'text', notNull: false },
  { name: 'updatedBy', type: 'text', notNull: false },
  { name: 'createdAt', type: 'timestamp(3) without time zone', notNull: true },
  { name: 'updatedAt', type: 'timestamp(3) without time zone', notNull: true },
];

export interface ColumnInfo {
  name: string;
  type: string;
  notNull: boolean;
}

/** Every difference between a side's live columns and the contract, as `<side>: <problem>`. */
export function columnMismatches(side: 'lev1' | 'lev2', live: ColumnInfo[]): string[] {
  const out: string[] = [];
  const byName = new Map(live.map((c) => [c.name, c]));
  for (const want of EXPECTED_COLUMNS) {
    const got = byName.get(want.name);
    if (!got) out.push(`${side}: missing column ${want.name}`);
    else {
      if (got.type !== want.type) out.push(`${side}: ${want.name} is ${got.type}, expected ${want.type}`);
      if (got.notNull !== want.notNull) out.push(`${side}: ${want.name} is ${got.notNull ? 'NOT NULL' : 'nullable'}, expected ${want.notNull ? 'NOT NULL' : 'nullable'}`);
    }
  }
  const known = new Set(EXPECTED_COLUMNS.map((c) => c.name));
  for (const c of live) if (!known.has(c.name)) out.push(`${side}: extra column ${c.name} (${c.type}) is not mapped`);
  return out.sort();
}

function iso(v: unknown): string {
  if (v instanceof Date) return v.toISOString();
  const t = Date.parse(String(v ?? ''));
  if (!Number.isFinite(t)) throw new Error('draft row has an invalid timestamp');
  return new Date(t).toISOString();
}
const str = (v: unknown): string => (v == null ? '' : String(v));
const strOrNull = (v: unknown): string | null => (v == null ? null : String(v));

/** A DB row as a DraftRow. JSON values must already be text (`col::text`); a null JSON stays '' and is flagged. */
export function normalizeDraftRow(raw: Record<string, unknown>): DraftRow {
  const json = (c: DraftJsonColumn) => {
    const v = raw[c];
    if (v == null) return '';
    if (typeof v !== 'string') throw new Error(`draft column ${c} must be read as text (col::text)`);
    return v;
  };
  return {
    id: str(raw.id),
    documentNumber: str(raw.documentNumber),
    templateId: str(raw.templateId),
    ctx: json('ctx'),
    fields: json('fields'),
    customSections: json('customSections'),
    mediaMap: json('mediaMap'),
    cover: json('cover'),
    revisionRows: json('revisionRows'),
    status: str(raw.status),
    createdBy: strOrNull(raw.createdBy),
    updatedBy: strOrNull(raw.updatedBy),
    createdAt: iso(raw.createdAt),
    updatedAt: iso(raw.updatedAt),
  };
}

export function sha256(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

/** sha256 of every column of one row; the plan pins each imported book to this. */
export function draftContentSha(row: DraftRow): string {
  return sha256(JSON.stringify(DRAFT_COLUMNS.map((c) => row[c])));
}

/** Bytes of the six JSON payloads (UTF-8), the size shown in the report. */
/**
 * Section PDF entries in mediaMap with neither stored bytes nor a Blob reference (the builder's
 * pdfIsAvailable). Reported per book only; the PDF itself is not part of this import.
 */
export function sectionPdfsWithoutFile(row: Pick<DraftRow, 'mediaMap'>): number {
  let media: unknown;
  try {
    media = JSON.parse(row.mediaMap);
  } catch {
    return 0;
  }
  if (!media || typeof media !== 'object' || Array.isArray(media)) return 0;
  let n = 0;
  for (const m of Object.values(media as Record<string, unknown>)) {
    const pdfs = m && typeof m === 'object' ? (m as { pdfs?: unknown }).pdfs : undefined;
    if (!Array.isArray(pdfs)) continue;
    for (const p of pdfs) if (p && typeof p === 'object' && !pdfIsAvailable(p as SectionPdfAttachment)) n += 1;
  }
  return n;
}

/** Book numbers that read as a template but are not TEMPLATE:: records: imported as ordinary books; flagged for a ruling. */
export const TEMPLATE_LIKE_RE = /TEMPLATE/i;

export function payloadBytes(row: DraftRow): number {
  return DRAFT_JSON_COLUMNS.reduce((n, c) => n + Buffer.byteLength(row[c], 'utf8'), 0);
}

function parseObject(text: string): Record<string, unknown> | null {
  try {
    const v = JSON.parse(text);
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** The title the Lev2 drafts list shows: ctx.client and ctx.description. */
export function draftTitle(row: DraftRow): string {
  const ctx = parseObject(row.ctx) ?? {};
  return [ctx.client, ctx.description].map((v) => String(v ?? '').trim()).filter(Boolean).join(' \u2013 ');
}

/** ctx strings that name the book's number or project (for the protected-book rules). */
export function ctxNumbers(row: DraftRow): string[] {
  const ctx = parseObject(row.ctx) ?? {};
  return ['documentNumber', 'num', 'projectNumber'].map((k) => (typeof ctx[k] === 'string' ? (ctx[k] as string) : '')).filter(Boolean);
}

/** Lev2's drafts-list key (draft-cabinet keyOf): letters and digits only, upper-cased. */
export function bookKey(documentNumber: string): string {
  return String(documentNumber || '')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[^A-Za-z0-9]+/g, '')
    .toUpperCase();
}

export const TEMPLATE_PREFIX = 'TEMPLATE::';

/** A template record: TEMPLATE:: key or status 'template' (Lev1 and Lev2 both store them in OmManualDraft). */
export function isTemplateRow(row: Pick<DraftRow, 'documentNumber' | 'status'>): boolean {
  return row.documentNumber.startsWith(TEMPLATE_PREFIX) || row.status === 'template';
}

export interface DraftRowCheck {
  /** Blocking; a reviewer may rule these in (RULABLE_REASONS) or skip them. */
  invalid: string[];
  warnings: string[];
}

const SHAPES: Record<DraftJsonColumn, 'object' | 'array'> = {
  ctx: 'object',
  fields: 'object',
  customSections: 'object',
  mediaMap: 'object',
  cover: 'object',
  revisionRows: 'array',
};

/** Shape checks against what Lev2's load path expects. Nothing is repaired. */
export function checkDraftRow(row: DraftRow): DraftRowCheck {
  const invalid: string[] = [];
  const warnings: string[] = [];
  const add = (list: string[], code: string) => {
    if (!list.includes(code)) list.push(code);
  };
  const num = row.documentNumber.trim();
  if (!num) add(invalid, 'empty-number');
  if (num !== row.documentNumber) add(invalid, 'number-whitespace');
  if (!row.templateId) add(invalid, 'empty-template-id');
  for (const c of DRAFT_JSON_COLUMNS) {
    if (row[c] === '') {
      add(invalid, `null-json:${c}`);
      continue;
    }
    let v: unknown;
    try {
      v = JSON.parse(row[c]);
    } catch {
      add(invalid, `bad-json:${c}`);
      continue;
    }
    const isArr = Array.isArray(v);
    const isObj = !!v && typeof v === 'object' && !isArr;
    if ((SHAPES[c] === 'array' && !isArr) || (SHAPES[c] === 'object' && !isObj)) add(invalid, `json-shape:${c}`);
  }
  if (!isTemplateRow(row) && row.status !== 'draft') add(invalid, 'unknown-status');
  if (!isTemplateRow(row) && (isPlaceholderDocNumber(num) || num.toUpperCase().startsWith(PLACEHOLDER_PREFIX))) add(invalid, 'placeholder-number');
  const ctx = parseObject(row.ctx);
  if (ctx && !isTemplateRow(row) && typeof ctx.documentNumber === 'string' && ctx.documentNumber !== row.documentNumber) add(warnings, 'ctx-number-differs');
  if (ctx && !isTemplateRow(row) && !ctx.projectType) add(warnings, 'ctx-no-project-type');
  return { invalid: invalid.sort(), warnings: warnings.sort() };
}
