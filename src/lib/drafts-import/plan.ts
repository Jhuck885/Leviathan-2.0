/**
 * Lev1 -> Lev2 O&M book import planner. Pure: takes Lev1 books (full rows), Lev2 books (identity and
 * fingerprint only, never content), Lev2 register numbers, both sides' live column lists and the reviewer's
 * rulings; returns one disposition per Lev1 book. Serialized canonically so --apply can demand a
 * byte-equal re-plan of live data.
 */
import { looseNumberKey } from '@/lib/loose-number';
import { canonicalJson, validateRulings, type Ruling, type Rulings } from '@/lib/register-import/plan';
import {
  bookKey,
  checkDraftRow,
  columnMismatches,
  ctxNumbers,
  draftContentSha,
  draftTitle,
  isTemplateRow,
  payloadBytes,
  sectionPdfsWithoutFile,
  sha256,
  TEMPLATE_LIKE_RE,
  type ColumnInfo,
  type DraftRow,
} from './check';

export { canonicalJson, validateRulings, type Ruling, type Rulings };

export const DRAFT_PLAN_FORMAT = 'lev2-drafts-import-plan/2';

/** Never inserted, never updated; matched by id. cmvgz1fib... is a Lev2 draft (GET only). */
export const PROTECTED_DRAFT_IDS: readonly string[] = ['cmvgz1fib0000l608bz18teh5'];
/** Matched by number (loose and drafts-list key). The first is the Lev2 WET master. */
export const PROTECTED_DRAFT_NUMBERS: readonly string[] = ['UNNUMBERED-cnztfb3wvftg6ete7ccg', 'UNNUMBERED-2vdxj3qspqwlnh8dmgpe'];
/** The MCI-TRT 0562 / 0000562 book: any digit run that is 562 with optional leading zeros. */
export const PROTECTED_562_RE = /(^|[^0-9])0*562([^0-9]|$)/;
/** 9999997 test books are never imported. */
export const TEST_BOOK_RE = /(^|[^0-9])9999997([^0-9]|$)/;

export type DraftDisposition =
  | 'INSERT'
  | 'SKIP_IDENTICAL'
  | 'SKIP_PROTECTED'
  | 'SKIP_TEST'
  | 'SKIP_TEMPLATE'
  | 'SKIP_RULED'
  | 'CONFLICT'
  | 'INVALID';

export const DISPOSITIONS: readonly DraftDisposition[] = [
  'INSERT',
  'SKIP_IDENTICAL',
  'SKIP_PROTECTED',
  'SKIP_TEST',
  'SKIP_TEMPLATE',
  'SKIP_RULED',
  'CONFLICT',
  'INVALID',
];

/** Blocking reasons a reviewer may rule in with 'insert'. Clashes never: an insert-only import cannot take a number that exists. */
export const RULABLE_DRAFT_REASONS: readonly string[] = [
  'placeholder-number',
  'unknown-status',
  'json-shape:ctx',
  'json-shape:fields',
  'json-shape:customSections',
  'json-shape:mediaMap',
  'json-shape:cover',
  'json-shape:revisionRows',
];
const CONFLICT_REASONS = ['id-content-mismatch', 'number-clash', 'book-key-twin', 'template-clash'];

/** A Lev1 book: every column plus the server-side fingerprint (FINGERPRINT_SQL). */
export interface Lev1Draft extends DraftRow {
  fingerprint: string;
}

/** A Lev2 book as the planner sees it: identity and fingerprint, never its content. */
export interface Lev2Draft {
  id: string;
  documentNumber: string;
  status: string;
  updatedAt: string;
  fingerprint: string;
}

export interface DraftPlanItem {
  id: string;
  documentNumber: string;
  title: string;
  payloadBytes: number;
  createdBy: string | null;
  updatedBy: string | null;
  updatedAt: string;
  status: string;
  template: boolean;
  disposition: DraftDisposition;
  reasons: string[];
  warnings: string[];
  ruling: Ruling | null;
  /** What the tool proposes when no ruling was given (templates: skip). */
  proposedRuling: Ruling | null;
  /** sha256 of every column of the Lev1 row (check.draftContentSha). */
  contentSha256: string;
  /** Postgres-side fingerprint of the Lev1 row; the inserted Lev2 row must have the same one. */
  fingerprint: string;
  /** Section PDF entries with no stored file (bytes or Blob); the PDF is not part of this import. */
  sectionPdfsWithoutFile: number;
}

/** A Lev2 row the import must leave exactly as it is (protected or template). */
export interface GuardRow {
  id: string;
  documentNumber: string;
  fingerprint: string;
}

export interface DraftPlan {
  format: string;
  protected: { ids: string[]; numbers: string[]; rule562: string; testRule: string };
  columns: { mismatches: string[] };
  sources: {
    lev1: { rows: number; sha256: string };
    lev2: { rows: number; sha256: string };
    lev2Register: { count: number; sha256: string };
  };
  lev2Guard: GuardRow[];
  rulings: Rulings;
  unmatchedRulings: string[];
  summary: Record<DraftDisposition, number> & { warnings: number; payloadBytesToInsert: number };
  sameDatabaseSuspected: boolean;
  items: DraftPlanItem[];
}

export interface DraftPlanInput {
  lev1: Lev1Draft[];
  lev2: Lev2Draft[];
  /** DocumentRegisterEntry.documentNumber values in Lev2. */
  lev2RegisterNumbers: string[];
  columns: { lev1: ColumnInfo[]; lev2: ColumnInfo[] };
  rulings?: Rulings;
}

const byId = <T extends { id: string }>(a: T, b: T) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** sha256 of the Lev2 books' identity (id, number, status, updatedAt), sorted by id. The backup gate recomputes this from the dump. */
export function lev2IdentityHash(rows: Pick<Lev2Draft, 'id' | 'documentNumber' | 'status' | 'updatedAt'>[]): string {
  return sha256(JSON.stringify([...rows].sort(byId).map((r) => [r.id, r.documentNumber, r.status, r.updatedAt])));
}

export function lev1Hash(rows: Lev1Draft[]): string {
  return sha256(JSON.stringify([...rows].sort(byId).map((r) => [r.id, draftContentSha(r), r.fingerprint])));
}

const sameNumber = (a: string, b: string) => looseNumberKey(a) === looseNumberKey(b) || (!!bookKey(a) && bookKey(a) === bookKey(b));

/** Why a Lev2 row is guarded, or null: protected id or number, the 0562 book, or a template. */
export function lev2GuardReason(r: Lev2Draft): string | null {
  if (PROTECTED_DRAFT_IDS.includes(r.id)) return 'protected-id';
  if (PROTECTED_DRAFT_NUMBERS.some((n) => sameNumber(n, r.documentNumber))) return 'protected-number';
  if (PROTECTED_562_RE.test(r.documentNumber)) return 'protected-0562-book';
  if (isTemplateRow(r)) return 'template';
  return null;
}

/** Why a Lev1 book is protected, or null. */
export function protectedDraftReason(row: Lev1Draft, lev2: Lev2Draft[]): string | null {
  if (PROTECTED_DRAFT_IDS.includes(row.id)) return 'protected-id';
  if (PROTECTED_DRAFT_NUMBERS.some((n) => sameNumber(n, row.documentNumber))) return 'protected-number';
  for (const s of [row.documentNumber, ...ctxNumbers(row)]) if (PROTECTED_562_RE.test(s)) return 'protected-0562-book';
  for (const r of lev2) {
    const g = lev2GuardReason(r);
    if (g && g !== 'template' && (r.id === row.id || sameNumber(r.documentNumber, row.documentNumber))) return 'protected-lev2-row';
  }
  return null;
}

export function buildDraftPlan(input: DraftPlanInput): DraftPlan {
  const rulings = input.rulings ?? {};
  const lev2ById = new Map(input.lev2.map((r) => [r.id, r]));
  const registerLoose = new Set(input.lev2RegisterNumbers.map(looseNumberKey));
  const lev1Ids = new Map<string, number>();
  for (const r of input.lev1) lev1Ids.set(r.id, (lev1Ids.get(r.id) ?? 0) + 1);

  // Lev1 rows that will never be inserted (ruled skip, protected, test book, template not ruled insert)
  // are not twins of anything: skipping one of a pair lets the other in.
  const neverInserted = new Set(
    input.lev1
      .filter(
        (r) =>
          rulings[r.id] === 'skip' ||
          !!protectedDraftReason(r, input.lev2) ||
          [r.documentNumber, ...ctxNumbers(r)].some((s) => TEST_BOOK_RE.test(s)) ||
          (isTemplateRow(r) && rulings[r.id] !== 'insert')
      )
  );

  const items: DraftPlanItem[] = [...input.lev1]
    .sort((a, b) => byId(a, b) || (a.documentNumber < b.documentNumber ? -1 : 1))
    .map((row) => {
      const template = isTemplateRow(row);
      const base = {
        id: row.id,
        documentNumber: row.documentNumber,
        title: draftTitle(row),
        payloadBytes: payloadBytes(row),
        createdBy: row.createdBy,
        updatedBy: row.updatedBy,
        updatedAt: row.updatedAt,
        status: row.status,
        template,
        contentSha256: draftContentSha(row),
        fingerprint: row.fingerprint,
        proposedRuling: template ? ('skip' as const) : null,
        sectionPdfsWithoutFile: sectionPdfsWithoutFile(row),
      };
      const reasons: string[] = [];
      const warnings: string[] = [];
      const fixed = (disposition: DraftDisposition, why: string): DraftPlanItem => ({ ...base, disposition, reasons: [why], warnings, ruling: null });

      const prot = protectedDraftReason(row, input.lev2);
      if (prot) return fixed('SKIP_PROTECTED', prot);
      if ([row.documentNumber, ...ctxNumbers(row)].some((s) => TEST_BOOK_RE.test(s))) return fixed('SKIP_TEST', 'test-book-9999997');

      const check = checkDraftRow(row);
      warnings.push(...check.warnings);
      const inLev2 = lev2ById.get(row.id);
      if (inLev2 && inLev2.fingerprint === row.fingerprint && inLev2.documentNumber === row.documentNumber) {
        return { ...base, disposition: 'SKIP_IDENTICAL', reasons: [], warnings, ruling: null };
      }
      if (inLev2 || (lev1Ids.get(row.id) ?? 0) > 1) reasons.push('id-content-mismatch');
      for (const r of input.lev2) {
        if (r.id === row.id) continue;
        if (r.documentNumber === row.documentNumber) reasons.push('number-clash');
        else if (sameNumber(r.documentNumber, row.documentNumber)) reasons.push('book-key-twin');
        if (isTemplateRow(r) && sameNumber(r.documentNumber, row.documentNumber)) reasons.push('template-clash');
      }
      for (const o of input.lev1) {
        if (o === row || neverInserted.has(o)) continue;
        if (o.documentNumber === row.documentNumber) reasons.push('number-clash');
        else if (sameNumber(o.documentNumber, row.documentNumber)) reasons.push('book-key-twin');
      }
      reasons.push(...check.invalid);
      const uniq = [...new Set(reasons)].sort();

      const ruling = rulings[row.id] ?? null;
      const rulable = uniq.every((r) => RULABLE_DRAFT_REASONS.includes(r));
      let disposition: DraftDisposition;
      if (ruling === 'skip') disposition = 'SKIP_RULED';
      else if (template && ruling !== 'insert') disposition = 'SKIP_TEMPLATE';
      else if (uniq.length === 0) disposition = 'INSERT';
      else if (ruling === 'insert' && rulable) disposition = 'INSERT';
      else disposition = uniq.some((r) => CONFLICT_REASONS.includes(r)) ? 'CONFLICT' : 'INVALID';
      if (!template && !ruling && TEMPLATE_LIKE_RE.test(row.documentNumber)) warnings.push('template-like-number');
      if (disposition === 'INSERT' && !template && !isPlaceholderLike(row.documentNumber) && !registerLoose.has(looseNumberKey(row.documentNumber))) {
        warnings.push('no-lev2-register-row');
      }
      return { ...base, disposition, reasons: uniq, warnings: [...new Set(warnings)].sort(), ruling };
    });

  const lev1IdSet = new Set(input.lev1.map((r) => r.id));
  const unmatchedRulings = Object.keys(rulings).filter((id) => !lev1IdSet.has(id)).sort();
  const summary = Object.fromEntries(DISPOSITIONS.map((d) => [d, 0])) as Record<DraftDisposition, number>;
  let warningCount = 0;
  let bytes = 0;
  for (const i of items) {
    summary[i.disposition] += 1;
    warningCount += i.warnings.length;
    if (i.disposition === 'INSERT') bytes += i.payloadBytes;
  }
  const register = [...input.lev2RegisterNumbers].sort();
  const lev2Guard = input.lev2
    .filter((r) => lev2GuardReason(r))
    .sort(byId)
    .map((r) => ({ id: r.id, documentNumber: r.documentNumber, fingerprint: r.fingerprint }));
  const lev1Prints = new Set(input.lev1.map((r) => r.fingerprint));
  return {
    format: DRAFT_PLAN_FORMAT,
    protected: {
      ids: [...PROTECTED_DRAFT_IDS],
      numbers: [...PROTECTED_DRAFT_NUMBERS],
      rule562: PROTECTED_562_RE.source,
      testRule: TEST_BOOK_RE.source,
    },
    columns: { mismatches: [...columnMismatches('lev1', input.columns.lev1), ...columnMismatches('lev2', input.columns.lev2)] },
    sources: {
      lev1: { rows: input.lev1.length, sha256: lev1Hash(input.lev1) },
      lev2: { rows: input.lev2.length, sha256: lev2IdentityHash(input.lev2) },
      lev2Register: { count: register.length, sha256: sha256(JSON.stringify(register)) },
    },
    lev2Guard,
    rulings: Object.fromEntries(Object.keys(rulings).sort().map((k) => [k, rulings[k]])),
    unmatchedRulings,
    summary: { ...summary, warnings: warningCount, payloadBytesToInsert: bytes },
    sameDatabaseSuspected:
      input.lev1.length > 0 && input.lev1.length === input.lev2.length && input.lev2.every((r) => lev1Prints.has(r.fingerprint)),
    items,
  };
}

function isPlaceholderLike(n: string): boolean {
  return n.toUpperCase().startsWith('UNNUMBERED-');
}

export function serializeDraftPlan(plan: DraftPlan): string {
  return canonicalJson(plan);
}

/** Rows or problems that keep --apply refused. */
export function draftBlockingCount(plan: DraftPlan): number {
  return plan.summary.CONFLICT + plan.summary.INVALID + plan.columns.mismatches.length + plan.unmatchedRulings.length + (plan.sameDatabaseSuspected ? 1 : 0);
}
