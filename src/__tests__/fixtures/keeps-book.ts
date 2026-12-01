// Shared by the Delete/Restore tests: a fixture book with added sections made through the builder's own edits, and
// the major bar's Delete and Restore on it.
import type { CustomSection } from '@/components/OmSectionInsert';
import { addCustomEdit, builderEditState, changeLevelEdit, zipBuilderEdit, type BuilderEdit } from '@/lib/om-builder-edits';
import { hideSectionsBookEdit, restoreSectionsBookEdit, type KeepsBook } from '@/lib/om-delete-keeps';
import { idsForMajor } from '@/lib/om-hide-sections';
import { majorOfSectionNum } from '@/lib/om-custom-buckets';
import { compareSectionNums } from '@/lib/om-section-numbering';
import { getOmTemplate } from '@/lib/om-template';
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { normalizeSectionOverrides, type SectionOverrides } from '@/lib/om-section-overrides';
import { PRINT_CASES, printBook, type PrintBook } from './builder-print-cases';

export type Add = { major: number; title: string; level?: 1 | 2 | 3; after?: string };
export const tplOf = (b: PrintBook) => {
  const c = b.ctx as unknown as Record<string, unknown>;
  return getOmTemplate(String(c.projectType || ''), c as never);
};
export const clean = (e: Element) => (e.textContent || '').replace(/\s+/g, ' ').trim();

/**
 * `v` and everything reachable from it, frozen: the memoized fixtures below are shared by many tests, so a change
 * made in place would leak into the next test. Frozen, it throws instead (test files run in strict mode).
 */
export function deepFreeze<T>(v: T): T {
  if (v && typeof v === 'object' && !Object.isFrozen(v)) {
    Object.freeze(v);
    for (const k of Reflect.ownKeys(v as object)) deepFreeze((v as Record<string | symbol, unknown>)[k]);
  }
  return v;
}

const baseBooks = new Map<string, Promise<PrintBook>>();
/** The fixture book for `caseKey`, built once per test file and frozen (shared: callers spread it, never change it). */
export function baseBook(caseKey: string): Promise<PrintBook> {
  if (!baseBooks.has(caseKey)) baseBooks.set(caseKey, printBook(PRINT_CASES[caseKey]).then(deepFreeze));
  return baseBooks.get(caseKey)!;
}

const booksWith = new Map<string, Promise<{ book: PrintBook; keeps: KeepsBook }>>();
/** The fixture book with `adds` made through the builder's own add and level edits (made once per file and shared). */
export function bookWith(caseKey: string, adds: Add[]): Promise<{ book: PrintBook; keeps: KeepsBook }> {
  const key = `${caseKey}\u0000${JSON.stringify(adds)}`;
  if (!booksWith.has(key)) booksWith.set(key, makeBookWith(caseKey, adds).then(deepFreeze));
  return booksWith.get(key)!;
}

async function makeBookWith(caseKey: string, adds: Add[]): Promise<{ book: PrintBook; keeps: KeepsBook }> {
  const book = await baseBook(caseKey);
  const tpl = tplOf(book);
  const so0 = { ...(book.sectionOverrides as SectionOverrides) };
  let buckets = { ...((book.customSections || {}) as Record<number, CustomSection[]>) };
  let numbers: Record<string, string> = { ...(so0.numbers || {}) };
  const hidden = [...(so0.hidden || [])];
  const apply = (e: BuilderEdit | { refused: string } | null) => {
    if (!e) return;
    if ('refused' in e) throw new Error(`${caseKey}: ${e.refused}`);
    buckets = zipBuilderEdit(buckets, e, tpl.fixed);
    numbers = e.numbers;
  };
  const state = () => builderEditState(buckets, { numbers, hidden });
  const byTitle = (t: string) => Object.values(buckets).flat().find((c) => c.title === t) as CustomSection;
  const lastOf = (m: number) => {
    const own = Object.values(buckets).flat().filter((c) => !c.box && !c.page && majorOfSectionNum(c.sectionNum, 0) === m && c.level > 1);
    const fixedNums = tpl.fixed.filter(([id, , num]) => !hidden.includes(id) && num.startsWith(m + '.')).map(([id, , num]) => numbers[id] || num);
    const all = [...fixedNums, ...own.map((c) => c.sectionNum)].sort((a, b) => compareSectionNums(a, b));
    return all[all.length - 1] || String(m);
  };
  for (const a of adds) {
    const sub = a.level === 3 && !!a.after;
    const ctxNum = a.after ? byTitle(a.after)?.sectionNum ?? a.after : lastOf(a.major);
    apply(addCustomEdit(tpl.fixed, state(), { major: a.major, contextNum: ctxNum, level: sub ? 3 : 2, title: a.title, content: 'Text of ' + a.title }));
    if (a.level && a.level !== 2 && !sub) {
      const c = byTitle(a.title);
      apply(changeLevelEdit(tpl.fixed, state(), { major: majorOfSectionNum(c.sectionNum, a.major), id: c.id, level: a.level }));
    }
  }
  const so = { ...so0, numbers, hidden };
  return { book: withState(book, buckets, so), keeps: { tpl, customSections: buckets, sectionOverrides: so } };
}

export function withState(book: PrintBook, customSections: Record<number, CustomSection[]>, so: SectionOverrides): PrintBook {
  const ctx = book.ctx as unknown as Record<string, unknown> & { sectionOverrides?: Record<string, unknown> };
  return {
    ...book,
    customSections,
    sectionOverrides: so,
    ctx: { ...ctx, ...(ctx.sectionOverrides ? { sectionOverrides: { ...ctx.sectionOverrides, numbers: so.numbers, hidden: so.hidden } } : {}) },
  } as PrintBook;
}

const UNDEFINED = '\u0000undefined';
const NONE = {};
const prints = new WeakMap<object, WeakMap<object, Map<string, string>>>();
/**
 * Print HTML of a book. Print is a pure function of its input, so the same input (the same fields and media objects,
 * and the same everything else, undefined values included) is printed once per test file and the result reused.
 */
export const html = (b: PrintBook): string => {
  const { fields, mediaMap, ...rest } = b as unknown as Record<string, unknown>;
  const f = (fields as object) || NONE;
  const m = (mediaMap as object) || NONE;
  if (!prints.has(f)) prints.set(f, new WeakMap());
  const byMedia = prints.get(f)!;
  if (!byMedia.has(m)) byMedia.set(m, new Map());
  const memo = byMedia.get(m)!;
  const key = JSON.stringify(rest, (_k, v) => (v === undefined ? UNDEFINED : v));
  let out = memo.get(key);
  if (out === undefined) {
    // The result is reused for this same input, so the input must not change afterwards: freeze it.
    deepFreeze(b);
    out = buildOmDocumentHtml({ ...b } as never);
    memo.set(key, out);
  }
  return out;
};

// Delete, Restore and reopen are pure: each step from the same state object is made once per file and reused, so
// the many orders that share a prefix (delete 1 then 2, delete 1 then 3 …) do not redo it.
const steps = new WeakMap<KeepsBook, Map<string, KeepsBook>>();
function step(k: KeepsBook, key: string, make: () => KeepsBook): KeepsBook {
  if (!steps.has(k)) steps.set(k, new Map());
  const memo = steps.get(k)!;
  let out = memo.get(key);
  if (!out) {
    out = deepFreeze(make());
    memo.set(key, out);
  }
  return out;
}

/** Delete `majors` as the major bar's Delete does (one shared edit), and the state after it. */
export function del(k: KeepsBook, majors: number[], joinNext = true): KeepsBook {
  let cur = k;
  for (const m of majors) {
    const at = cur;
    cur = step(at, `del ${m} ${joinNext}`, () => ({ ...at, ...hideSectionsBookEdit(at, idsForMajor(at.tpl.fixed, m), { joinNext }) }));
  }
  return cur;
}
export const restore = (k: KeepsBook, majors: number[]): KeepsBook => {
  let cur = k;
  for (const m of majors) {
    const at = cur;
    cur = step(at, `restore ${m}`, () => ({ ...at, ...restoreSectionsBookEdit(at, [`s${m}`]) }));
  }
  return cur;
};
/** Saved and reopened: the overrides go through the same normalize the load uses. */
export const reopen = (k: KeepsBook): KeepsBook =>
  step(k, 'reopen', () => ({ ...k, sectionOverrides: normalizeSectionOverrides(JSON.parse(JSON.stringify(k.sectionOverrides))) }));

/** Every order of `xs`. */
export function orders<T>(xs: T[]): T[][] {
  if (xs.length <= 1) return [xs];
  return xs.flatMap((x, i) => orders([...xs.slice(0, i), ...xs.slice(i + 1)]).map((r) => [x, ...r]));
}
export const stored = (k: KeepsBook) => JSON.stringify({ customSections: k.customSections, sectionOverrides: k.sectionOverrides });
/** What differs between two stored states, part by part (empty when they are byte-identical). */
export function storedDiff(x: KeepsBook, y: KeepsBook): string {
  const a = JSON.parse(stored(x));
  const b = JSON.parse(stored(y));
  const out: string[] = [];
  for (const part of ['customSections', 'sectionOverrides']) {
    new Set([...Object.keys(a[part]), ...Object.keys(b[part])]).forEach((k) => {
      if (JSON.stringify(a[part][k]) !== JSON.stringify(b[part][k])) out.push(`${part}.${k}: ${JSON.stringify(a[part][k])} vs ${JSON.stringify(b[part][k])}`);
    });
    if (!out.length && JSON.stringify(a[part]) !== JSON.stringify(b[part])) out.push(`${part} key order: ${Object.keys(a[part])} vs ${Object.keys(b[part])}`);
  }
  return out.join('\n');
}
