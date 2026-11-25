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

/** The fixture book with `adds` made through the builder's own add and level edits. */
export async function bookWith(caseKey: string, adds: Add[]): Promise<{ book: PrintBook; keeps: KeepsBook }> {
  const book = await printBook(PRINT_CASES[caseKey]);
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
    const t = Date.now();
    while (Date.now() === t) {
      /* new ids are 'c' + Date.now(): let the clock tick */
    }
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

export const html = (b: PrintBook) => buildOmDocumentHtml({ ...b } as never);

/** Delete `majors` as the major bar's Delete does (one shared edit), and the state after it. */
export function del(k: KeepsBook, majors: number[], joinNext = true): KeepsBook {
  let cur = k;
  for (const m of majors) cur = { ...cur, ...hideSectionsBookEdit(cur, idsForMajor(cur.tpl.fixed, m), { joinNext }) };
  return cur;
}
export const restore = (k: KeepsBook, majors: number[]): KeepsBook => {
  let cur = k;
  for (const m of majors) cur = { ...cur, ...restoreSectionsBookEdit(cur, [`s${m}`]) };
  return cur;
};
/** Saved and reopened: the overrides go through the same normalize the load uses. */
export const reopen = (k: KeepsBook): KeepsBook => ({ ...k, sectionOverrides: normalizeSectionOverrides(JSON.parse(JSON.stringify(k.sectionOverrides))) });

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
