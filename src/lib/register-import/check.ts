/**
 * Lev1 -> Lev2 register import: per-row checks, using Lev2's own number functions so the import
 * rules cannot drift from the app. Pure; no I/O.
 */
import { bareRevision, buildBaseKey, getRevisionLabel, KNOWN_DOC_TYPES, parseDocumentNumber } from '@/domain/document-number';
import { PROJECT_TYPES } from '@/domain/config/project-types';
import { DOC_TYPE_NAMES } from '@/domain/config/taxonomies';
import type { ProjectTypeCode } from '@/domain/types';
import { isStoredPcnNumber } from '@/lib/om-number-target';
import { isPlaceholderDocNumber, PLACEHOLDER_PREFIX } from '@/lib/om-unnumbered';

/** One DocumentRegisterEntry row, every column, timestamps as ISO strings (ms precision). */
export interface RegisterRow {
  id: string;
  documentNumber: string;
  baseKey: string;
  projectType: string;
  projectTypeName: string;
  projectNumber: string;
  client: string;
  description: string;
  category: string;
  docType: string;
  docTypeName: string;
  revision: string;
  revisionType: string;
  revisionLabel: string;
  status: string;
  supersededBy: string | null;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Column order used by SELECT and INSERT. */
export const REGISTER_COLUMNS: readonly (keyof RegisterRow)[] = [
  'id',
  'documentNumber',
  'baseKey',
  'projectType',
  'projectTypeName',
  'projectNumber',
  'client',
  'description',
  'category',
  'docType',
  'docTypeName',
  'revision',
  'revisionType',
  'revisionLabel',
  'status',
  'supersededBy',
  'createdBy',
  'createdAt',
  'updatedAt',
];

function iso(v: unknown): string {
  if (v instanceof Date) return v.toISOString();
  const t = Date.parse(String(v ?? ''));
  if (!Number.isFinite(t)) throw new Error('register row has an invalid timestamp');
  return new Date(t).toISOString();
}

const str = (v: unknown): string => (v == null ? '' : String(v));
const strOrNull = (v: unknown): string | null => (v == null ? null : String(v));

/** A DB row (Date or string timestamps) as a RegisterRow; values are never trimmed or respelled. */
export function normalizeRow(raw: Record<string, unknown>): RegisterRow {
  return {
    id: str(raw.id),
    documentNumber: str(raw.documentNumber),
    baseKey: str(raw.baseKey),
    projectType: str(raw.projectType),
    projectTypeName: str(raw.projectTypeName),
    projectNumber: str(raw.projectNumber),
    client: str(raw.client),
    description: str(raw.description),
    category: str(raw.category),
    docType: str(raw.docType),
    docTypeName: str(raw.docTypeName),
    revision: str(raw.revision),
    revisionType: str(raw.revisionType),
    revisionLabel: str(raw.revisionLabel),
    status: str(raw.status),
    supersededBy: strOrNull(raw.supersededBy),
    createdBy: strOrNull(raw.createdBy),
    createdAt: iso(raw.createdAt),
    updatedAt: iso(raw.updatedAt),
  };
}

export function sameRowContent(a: RegisterRow, b: RegisterRow): boolean {
  return REGISTER_COLUMNS.every((c) => a[c] === b[c]);
}

const PROJECT_TYPE_NAMES = new Map(PROJECT_TYPES.map((p) => [p.code as string, p.name]));
const STATUSES = ['Current', 'Superseded'];
const CATEGORIES = ['eng', 'proc', 'om'];
const REVISION_TYPES = ['review', 'approval'];

export interface RowCheck {
  /** Blocking: the row is not inserted unless VERT rules it in. */
  invalid: string[];
  /** Informational: reported, never blocking. */
  warnings: string[];
}

/** Lev2's rules for one register row (scope NOTES §2). */
export function checkRegisterRow(row: RegisterRow): RowCheck {
  const invalid: string[] = [];
  const warnings: string[] = [];
  const add = (list: string[], code: string) => {
    if (!list.includes(code)) list.push(code);
  };
  const num = row.documentNumber.trim();
  const type = row.projectType.trim().toUpperCase();
  const docType = row.docType.trim().toUpperCase();

  if (!num) add(invalid, 'empty-number');
  if (isPlaceholderDocNumber(num) || num.toUpperCase().startsWith(PLACEHOLDER_PREFIX)) add(invalid, 'placeholder-number');
  if (num.startsWith('TEMPLATE::')) add(invalid, 'template-key');
  if (!PROJECT_TYPE_NAMES.has(row.projectType)) add(invalid, 'unknown-project-type');
  if (!STATUSES.includes(row.status)) add(invalid, 'unknown-status');

  const pcnNumber = isStoredPcnNumber(num);
  if ((docType === 'PCN') !== pcnNumber) add(invalid, 'malformed-pcn');
  if (pcnNumber && !/^PCN-/i.test(num)) add(warnings, 'pcn-legacy-dash');

  // Parse first so FloBoy station codes (CTX, …) feed buildBaseKey the same way the app does.
  const parsed = parseDocumentNumber(num);
  const built = buildBaseKey(
    row.projectType as ProjectTypeCode,
    row.projectNumber,
    row.docType,
    parsed?.stationCode ?? null
  );
  if (built !== row.baseKey) add(invalid, 'basekey-mismatch');

  if (parsed) {
    if (parsed.projectType !== type) add(invalid, 'division-mismatch');
    if (parsed.baseKey !== row.baseKey) add(invalid, 'basekey-mismatch');
    if (bareRevision(parsed.revision).toUpperCase() !== bareRevision(row.revision).toUpperCase()) add(invalid, 'revision-mismatch');
    if (!KNOWN_DOC_TYPES.includes(parsed.docType)) add(warnings, 'unknown-doc-type');
  } else if (!pcnNumber && num) {
    add(warnings, 'unrevisable-in-lev2');
  }

  if (!CATEGORIES.includes(row.category)) add(warnings, 'unknown-category');
  if (!REVISION_TYPES.includes(row.revisionType)) add(warnings, 'unknown-revision-type');
  const typeName = PROJECT_TYPE_NAMES.get(row.projectType);
  if (typeName && typeName !== row.projectTypeName) add(warnings, 'label-differs:projectTypeName');
  const docName = DOC_TYPE_NAMES[docType];
  if (docName && docName !== row.docTypeName) add(warnings, 'label-differs:docTypeName');
  if (getRevisionLabel(row.revision) !== row.revisionLabel) add(warnings, 'label-differs:revisionLabel');
  return { invalid, warnings };
}
