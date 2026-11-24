/**
 * Lev1 -> Lev2 register import planner. Pure: takes Lev1 rows, Lev2 rows, Lev2 book numbers and
 * the reviewer's rulings, returns one disposition per Lev1 row. The plan is serialized canonically so the
 * apply step can demand a byte-equal re-plan of live data (scope NOTES §3).
 */
import { createHash } from 'node:crypto';
import { looseNumberKey } from '@/lib/loose-number';
import { checkRegisterRow, REGISTER_COLUMNS, sameRowContent, type RegisterRow } from './check';

export const PLAN_FORMAT = 'lev2-register-import-plan/1';

/** Never written, never matched loosely by anything that is written. */
export const PROTECTED_IDS: readonly string[] = ['cmvfpd9ei0000ia08jkflr9df'];
export const PROTECTED_NUMBERS: readonly string[] = ['UNNUMBERED-2vdxj3qspqwlnh8dmgpe', 'UNNUMBERED-cnztfb3wvftg6ete7ccg'];
/** The MCI-TRT 0562 / 0000562 book: any digit run that is 562 with optional leading zeros. */
const PROTECTED_562_RE = /(^|[^0-9])0*562([^0-9]|$)/;

export type Disposition = 'INSERT' | 'SKIP_IDENTICAL' | 'SKIP_PROTECTED' | 'SKIP_RULED' | 'CONFLICT' | 'INVALID';
export type Ruling = 'skip' | 'insert';
export type Rulings = Record<string, Ruling>;

/**
 * Blocking reasons a reviewer may rule in with 'insert'. Clashes, twins and a second Current never: they
 * break @unique or make revise ambiguous, so those rows can only be skipped.
 */
export const RULABLE_REASONS: readonly string[] = [
  'division-mismatch',
  'malformed-pcn',
  'basekey-mismatch',
  'revision-mismatch',
  'unknown-project-type',
  'unknown-status',
];
const CONFLICT_REASONS = ['id-content-mismatch', 'number-clash', 'loose-twin', 'multiple-current'];

export interface PlanItem {
  id: string;
  documentNumber: string;
  disposition: Disposition;
  reasons: string[];
  warnings: string[];
  ruling: Ruling | null;
  /** The exact row to insert (INSERT only). */
  row: RegisterRow | null;
}

export interface Plan {
  format: string;
  protected: { ids: string[]; numbers: string[]; rule562: string; documentNumbers: string[]; documentBaseKeys: string[] };
  sources: {
    lev1: { rows: number; sha256: string };
    lev2: { rows: number; sha256: string };
    lev2Books: { count: number; sha256: string };
  };
  rulings: Rulings;
  summary: Record<Disposition, number> & { warnings: number };
  sameDatabaseSuspected: boolean;
  items: PlanItem[];
}

export interface PlanInput {
  lev1: RegisterRow[];
  lev2: RegisterRow[];
  /** OmManualDraft.documentNumber values in Lev2 (placeholders and templates excluded). */
  lev2BookNumbers: string[];
  rulings?: Rulings;
}

export function sha256(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

/** sha256 of all rows (sorted by id, every column); plan.sources.lev1/lev2.sha256. */
export function rowsHash(rows: RegisterRow[]): string {
  const sorted = [...rows].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return sha256(JSON.stringify(sorted.map((r) => REGISTER_COLUMNS.map((c) => r[c]))));
}

/** Numbers and baseKeys of the documents that protected register rows belong to (loose / upper-cased). */
export interface ProtectedDocuments {
  numbers: string[];
  baseKeys: string[];
}

/**
 * Every Lev1 or Lev2 row with a protected id makes its whole document protected: its number, its
 * supersededBy and its baseKey. Rows matching any of them are skipped, never ruled in.
 */
export function protectedDocuments(rows: RegisterRow[]): ProtectedDocuments {
  const ids = PROTECTED_IDS.map((i) => i.toLowerCase());
  const numbers = new Set<string>();
  const baseKeys = new Set<string>();
  for (const r of rows) {
    if (!ids.includes(r.id.trim().toLowerCase())) continue;
    for (const n of [r.documentNumber, r.supersededBy ?? '']) if (n.trim()) numbers.add(looseNumberKey(n));
    if (r.baseKey.trim()) baseKeys.add(r.baseKey.trim().toUpperCase());
  }
  return { numbers: [...numbers].sort(), baseKeys: [...baseKeys].sort() };
}

/**
 * Why a row is protected, or null. Checks id, number, supersededBy, projectNumber and baseKey against
 * the fixed list, then number, supersededBy and baseKey against the protected rows' documents.
 */
export function protectedReason(row: RegisterRow, docs: ProtectedDocuments = { numbers: [], baseKeys: [] }): string | null {
  const ids = PROTECTED_IDS.map((i) => i.toLowerCase());
  if (ids.includes(row.id.trim().toLowerCase())) return 'protected-id';
  const numbers = PROTECTED_NUMBERS.map(looseNumberKey);
  for (const n of [row.documentNumber, row.supersededBy ?? '']) {
    if (n && numbers.includes(looseNumberKey(n))) return 'protected-number';
    if (n && ids.includes(n.trim().toLowerCase())) return 'protected-id';
  }
  for (const s of [row.documentNumber, row.supersededBy ?? '', row.projectNumber, row.baseKey]) {
    if (PROTECTED_562_RE.test(s)) return 'protected-0562-book';
  }
  for (const n of [row.documentNumber, row.supersededBy ?? '']) {
    if (n.trim() && docs.numbers.includes(looseNumberKey(n))) return 'protected-document';
  }
  if (row.baseKey.trim() && docs.baseKeys.includes(row.baseKey.trim().toUpperCase())) return 'protected-document';
  return null;
}

const looseBase = (r: RegisterRow) => r.baseKey.trim().toUpperCase();

/** Sort-stable JSON with sorted object keys; the plan file is exactly these bytes. */
export function canonicalJson(value: unknown): string {
  const sortKeys = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(sortKeys);
    if (v && typeof v === 'object') {
      return Object.fromEntries(
        Object.keys(v as Record<string, unknown>)
          .sort()
          .map((k) => [k, sortKeys((v as Record<string, unknown>)[k])])
      );
    }
    return v;
  };
  return JSON.stringify(sortKeys(value), null, 2) + '\n';
}

export function validateRulings(raw: unknown): Rulings {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('rulings must be a JSON object of { "<lev1 id>": "skip" | "insert" }');
  const out: Rulings = {};
  for (const [id, v] of Object.entries(raw as Record<string, unknown>)) {
    if (v !== 'skip' && v !== 'insert') throw new Error(`ruling for ${id} must be "skip" or "insert"`);
    out[id] = v;
  }
  return out;
}

export function buildPlan(input: PlanInput): Plan {
  const rulings = input.rulings ?? {};
  const docs = protectedDocuments([...input.lev1, ...input.lev2]);
  const lev2ById = new Map(input.lev2.map((r) => [r.id, r]));
  const lev2ByNumber = new Map(input.lev2.map((r) => [r.documentNumber, r]));
  const looseIndex = new Map<string, { id: string; documentNumber: string }[]>();
  const universe = new Map<string, RegisterRow>();
  for (const r of [...input.lev2, ...input.lev1]) if (!universe.has(r.id)) universe.set(r.id, r);
  for (const r of [...input.lev2, ...input.lev1]) {
    const k = looseNumberKey(r.documentNumber);
    const list = looseIndex.get(k) ?? [];
    if (!list.some((x) => x.id === r.id && x.documentNumber === r.documentNumber)) list.push({ id: r.id, documentNumber: r.documentNumber });
    looseIndex.set(k, list);
  }
  const lev1NumberCount = new Map<string, number>();
  for (const r of input.lev1) lev1NumberCount.set(r.documentNumber, (lev1NumberCount.get(r.documentNumber) ?? 0) + 1);
  const lev1IdCount = new Map<string, number>();
  for (const r of input.lev1) lev1IdCount.set(r.id, (lev1IdCount.get(r.id) ?? 0) + 1);

  type Work = { row: RegisterRow; fixed: Disposition | null; reasons: string[]; warnings: string[] };
  const work: Work[] = [...input.lev1]
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : a.documentNumber < b.documentNumber ? -1 : 1))
    .map((row) => {
      const w: Work = { row, fixed: null, reasons: [], warnings: [] };
      const prot = protectedReason(row, docs);
      if (prot) {
        w.fixed = 'SKIP_PROTECTED';
        w.reasons.push(prot);
        return w;
      }
      const check = checkRegisterRow(row);
      w.warnings.push(...check.warnings);
      const inLev2 = lev2ById.get(row.id);
      if (inLev2) {
        if (sameRowContent(inLev2, row)) w.fixed = 'SKIP_IDENTICAL';
        else w.reasons.push('id-content-mismatch');
        return w;
      }
      if ((lev1IdCount.get(row.id) ?? 0) > 1) w.reasons.push('id-content-mismatch');
      const byNum = lev2ByNumber.get(row.documentNumber);
      if ((byNum && byNum.id !== row.id) || (lev1NumberCount.get(row.documentNumber) ?? 0) > 1) w.reasons.push('number-clash');
      const twins = (looseIndex.get(looseNumberKey(row.documentNumber)) ?? []).filter((t) => t.documentNumber !== row.documentNumber);
      if (twins.length) w.reasons.push('loose-twin');
      w.reasons.push(...check.invalid);
      return w;
    });

  const allRulable = (reasons: string[]) => reasons.every((r) => RULABLE_REASONS.includes(r));
  const wouldInsert = (w: Work) => {
    if (w.fixed) return false;
    const ruling = rulings[w.row.id];
    if (ruling === 'skip') return false;
    return w.reasons.length === 0 || (ruling === 'insert' && allRulable(w.reasons));
  };

  // More than one Current per document (loose baseKey) across Lev2 and the rows that would be inserted.
  const currentByBase = new Map<string, Set<string>>();
  const addCurrent = (r: RegisterRow) => {
    if (r.status !== 'Current') return;
    const set = currentByBase.get(looseBase(r)) ?? new Set<string>();
    set.add(r.id);
    currentByBase.set(looseBase(r), set);
  };
  input.lev2.forEach(addCurrent);
  work.filter(wouldInsert).forEach((w) => addCurrent(w.row));
  for (const w of work) {
    if (w.fixed || w.row.status !== 'Current') continue;
    const others = [...(currentByBase.get(looseBase(w.row)) ?? [])].filter((id) => id !== w.row.id);
    if (others.length) w.reasons.push('multiple-current');
  }

  const items: PlanItem[] = work.map((w) => {
    const ruling = w.fixed ? null : (rulings[w.row.id] ?? null);
    let disposition: Disposition;
    if (w.fixed) disposition = w.fixed;
    else if (w.reasons.length === 0) disposition = 'INSERT';
    else if (ruling === 'skip') disposition = 'SKIP_RULED';
    else if (ruling === 'insert' && allRulable(w.reasons)) disposition = 'INSERT';
    else disposition = w.reasons.some((r) => CONFLICT_REASONS.includes(r)) ? 'CONFLICT' : 'INVALID';
    return {
      id: w.row.id,
      documentNumber: w.row.documentNumber,
      disposition,
      reasons: w.reasons,
      warnings: [...w.warnings],
      ruling,
      row: disposition === 'INSERT' ? w.row : null,
    };
  });

  // supersededBy chains, against Lev1 + Lev2 (loose numbers), and against what will exist after apply.
  const universeByLoose = new Map<string, RegisterRow[]>();
  for (const r of universe.values()) {
    const k = looseNumberKey(r.documentNumber);
    universeByLoose.set(k, [...(universeByLoose.get(k) ?? []), r]);
  }
  const lev2Loose = new Set(input.lev2.map((r) => looseNumberKey(r.documentNumber)));
  const importedLoose = new Set(items.filter((i) => i.disposition === 'INSERT').map((i) => looseNumberKey(i.documentNumber)));
  const bookLoose = new Set(input.lev2BookNumbers.map(looseNumberKey));
  for (const item of items) {
    const row = work.find((w) => w.row.id === item.id && w.row.documentNumber === item.documentNumber)!.row;
    if (item.disposition === 'SKIP_PROTECTED' || item.disposition === 'SKIP_IDENTICAL') continue;
    const warn = (c: string) => {
      if (!item.warnings.includes(c)) item.warnings.push(c);
    };
    const next = row.supersededBy;
    if (row.status === 'Superseded' && !next) warn('superseded-without-successor');
    if (row.status === 'Current' && next) warn('current-with-successor');
    if (next) {
      const k = looseNumberKey(next);
      const targets = universeByLoose.get(k) ?? [];
      if (k === looseNumberKey(row.documentNumber)) warn('successor-is-self');
      else if (!targets.length) warn('successor-dangling');
      else {
        if (targets.some((t) => looseBase(t) !== looseBase(row))) warn('successor-other-document');
        if (!lev2Loose.has(k) && !importedLoose.has(k)) warn('successor-not-imported');
        // Cycle: follow the chain from this row; coming back to it is broken.
        const seen = new Set([looseNumberKey(row.documentNumber)]);
        let cur: string | null = next;
        for (let i = 0; cur && i < 1000; i++) {
          const ck = looseNumberKey(cur);
          if (seen.has(ck)) {
            if (ck === looseNumberKey(row.documentNumber)) warn('successor-cycle');
            break;
          }
          seen.add(ck);
          cur = (universeByLoose.get(ck) ?? [])[0]?.supersededBy ?? null;
        }
      }
    }
    if (item.disposition === 'INSERT' && !bookLoose.has(looseNumberKey(row.documentNumber))) warn('no-lev2-book');
  }
  for (const item of items) {
    item.reasons.sort();
    item.warnings.sort();
  }

  const summary = {
    INSERT: 0,
    SKIP_IDENTICAL: 0,
    SKIP_PROTECTED: 0,
    SKIP_RULED: 0,
    CONFLICT: 0,
    INVALID: 0,
    warnings: 0,
  };
  for (const i of items) {
    summary[i.disposition] += 1;
    summary.warnings += i.warnings.length;
  }
  const books = [...input.lev2BookNumbers].sort();
  const sortedRulings = Object.fromEntries(Object.keys(rulings).sort().map((k) => [k, rulings[k]]));
  return {
    format: PLAN_FORMAT,
    protected: {
      ids: [...PROTECTED_IDS],
      numbers: [...PROTECTED_NUMBERS],
      rule562: PROTECTED_562_RE.source,
      documentNumbers: docs.numbers,
      documentBaseKeys: docs.baseKeys,
    },
    sources: {
      lev1: { rows: input.lev1.length, sha256: rowsHash(input.lev1) },
      lev2: { rows: input.lev2.length, sha256: rowsHash(input.lev2) },
      lev2Books: { count: books.length, sha256: sha256(JSON.stringify(books)) },
    },
    rulings: sortedRulings,
    summary,
    sameDatabaseSuspected: input.lev1.length > 0 && rowsHash(input.lev1) === rowsHash(input.lev2),
    items,
  };
}

export function serializePlan(plan: Plan): string {
  return canonicalJson(plan);
}

export function blockingCount(plan: Plan): number {
  return plan.summary.CONFLICT + plan.summary.INVALID;
}
