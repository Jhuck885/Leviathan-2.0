// Added sections filed under major 1.0 once 1.0 is deleted (its template sections hidden), in every
// builder and book type: the cases where sections before the bucket's first added level-1 section
// used to drop from the printed body while the TOC still listed them, and the cases that never dropped.
// Built from the template bundles and the RO Template preset only (9999997 test job, no database book).
import type { CustomSection } from '@/components/OmSectionInsert';
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { addCustomEdit, builderEditState, changeLevelEdit, deleteCustomEdit, hideSectionsEdit, moveCustomEdit, zipBuilderEdit, type BuilderEdit } from '@/lib/om-builder-edits';
import { compareSectionNums } from '@/lib/om-section-numbering';
import { idsForAllSections, idsForMajor } from '@/lib/om-hide-sections';
import { displayDensifiedFromState, majorEmitStepsFromState } from '@/lib/om-major-headings';
import { majorOfSectionNum } from '@/lib/om-custom-buckets';
import { getOmTemplate, majorBodyFieldId, type SectionLevel } from '@/lib/om-template';
import { PRINT_CASES, printBook, type PrintBook } from './builder-print-cases';

const stockBooks = new Map<string, Promise<PrintBook>>();
function stockBook(caseKey: string): Promise<PrintBook> {
  let p = stockBooks.get(caseKey);
  if (!p) {
    p = printBook(PRINT_CASES[caseKey]);
    stockBooks.set(caseKey, p);
  }
  return p;
}

const bookMemos = new Map<string, Promise<PrintBook>>();
function memoBook(key: string, build: () => Promise<PrintBook>): Promise<PrintBook> {
  let p = bookMemos.get(key);
  if (!p) {
    p = build();
    bookMemos.set(key, p);
  }
  return p;
}


export const DROP_MAJOR = 1;

type Mut = (l: CustomSection[]) => CustomSection[];
export type DropCase = {
  name: string;
  mut: Mut;
  /** Added sections main dropped from the printed body after the Delete (RO Template book). */
  mainDroppedOnRo: number;
};

const l1 = (l: CustomSection[], id: string, title: string, sectionNum: string, extra: Partial<CustomSection> = {}): CustomSection => ({
  ...l[0],
  id,
  title,
  level: 1,
  sectionNum,
  ...extra,
});
const box = (l: CustomSection[]): CustomSection => ({ ...l[0], id: 'drop-box', title: 'Note Box', box: true });

/** Drop state on main: added sections sit before the bucket's first added L1. */
export const DROP_CASES: DropCase[] = [
  { name: 'level-1 section numbered 1.6 (after the others)', mut: (l) => [...l, l1(l, 'late-l1', 'Late L1', '1.6')], mainDroppedOnRo: 9 },
  { name: 'level-1 section numbered 2', mut: (l) => [...l, l1(l, 'late-l1', 'Late L1', '2')], mainDroppedOnRo: 9 },
  { name: 'level-1 section in the middle (1.4)', mut: (l) => [l[0], l[1], l1(l, 'mid-l1', 'Mid L1', '1.4'), ...l.slice(2)], mainDroppedOnRo: 2 },
  { name: 'one added section, then a late level-1 section', mut: (l) => [l[0], l1(l, 'late-l1', 'Late L1', '1.6')], mainDroppedOnRo: 1 },
  { name: 'text box before a late level-1 section', mut: (l) => [...l, box(l), l1(l, 'late-l1', 'Late L1', '1.6')], mainDroppedOnRo: 9 },
];

/** Never dropped on main; print must stay byte-identical. */
export const ZERO_DROP_CASES: { name: string; mut: Mut }[] = [
  { name: 'no added level-1 section', mut: (l) => l },
  { name: 'added level-1 section first', mut: (l) => [l1(l, 'first-l1', 'First L1', '1'), ...l] },
  {
    name: 'two added level-1 sections, the first one first',
    mut: (l) => [l1(l, 'first-l1', 'First L1', '1'), l[0], l[1], l1(l, 'second-l1', 'Second L1', '1.5'), ...l.slice(2)],
  },
  { name: 'level-2 added section only (no level 1)', mut: (l) => [...l, { ...l[0], id: 'late-l2', title: 'Late L2', level: 2, sectionNum: '1.6' }] },
  { name: 'added level-1 section first, then level-3 sections', mut: (l) => [l1(l, 'first-l1', 'First L1', '1'), ...l.slice(2)] },
  { name: 'full-page level-1 section after the others', mut: (l) => [...l, l1(l, 'page-l1', 'Page L1', '1.6', { page: true })] },
  { name: 'full-page level-1 section first', mut: (l) => [l1(l, 'page-l1', 'Page L1', '1', { page: true }), ...l] },
  { name: 'full-page added section before the others', mut: (l) => [{ ...l[0], id: 'page-c', title: 'Page C', page: true }, ...l.slice(1)] },
];

/** One print case per builder and book type (the freeze matrix minus near-duplicates of the same template path). */
export const DROP_BUILDER_CASES = [
  'ps-go-by',
  'ps-blank',
  'ps-mnt',
  'trt-plh-goby',
  'trt-ro-stock',
  'trt-ro-preset',
  'trt-blank',
  'cp-vms-omm',
  'cp-blank',
  'fb-omm',
  'eng-omm',
  'wsp-ps-endurance',
  'wsp-trt-default',
  'wsp-cp',
  'wsp-fb',
  'pcn-template',
  'wet-master-ro-preset',
  'unnumbered-wet-outline',
] as const;

let roList: Promise<CustomSection[]> | null = null;
/** The RO Template preset's 9 added sections under 1.0 (Purpose, Disclaimer, 7 safety sections). */
function roBucketOne(): Promise<CustomSection[]> {
  if (!roList) {
    roList = printBook(PRINT_CASES['trt-ro-preset']).then((b) => ((b.customSections || {})[DROP_MAJOR] || []) as CustomSection[]);
  }
  return roList;
}

/** The book for `caseKey` with major 1.0's added sections set by `mut` (the RO list; retitled outside RO books). */
const dropBookMemo = new Map<string, WeakMap<Mut, Promise<PrintBook>>>();
export async function dropBook(caseKey: string, mut: Mut): Promise<PrintBook> {
  let byMut = dropBookMemo.get(caseKey);
  if (!byMut) {
    byMut = new WeakMap();
    dropBookMemo.set(caseKey, byMut);
  }
  const hit = byMut.get(mut);
  if (hit) return hit;
  const built = (async () => {
    const book = await stockBook(caseKey);
    const own = ((book.customSections || {})[DROP_MAJOR] || []) as CustomSection[];
    const list = own.length ? own : (await roBucketOne()).map((c) => ({ ...c, id: 'x' + c.id, title: 'Added ' + c.title }));
    return { ...book, customSections: { ...(book.customSections || {}), [DROP_MAJOR]: mut(list) } } as PrintBook;
  })();
  byMut.set(mut, built);
  return built;
}

const tplOf = (book: PrintBook) => {
  const ctx = book.ctx as unknown as Record<string, unknown>;
  return getOmTemplate(String(ctx.projectType || ''), ctx as never);
};

/** The same book with major 1.0 deleted: what the major bar's Delete hides (idsForMajor). */
export function deleteMajor(book: PrintBook, major = DROP_MAJOR): { book: PrintBook; hiddenIds: string[] } {
  const hiddenIds = idsForMajor(tplOf(book).fixed, major);
  const so = book.sectionOverrides || ({} as NonNullable<PrintBook['sectionOverrides']>);
  const hidden = [...(so.hidden || []), ...hiddenIds];
  const ctx = book.ctx as unknown as Record<string, unknown> & { sectionOverrides?: Record<string, unknown> };
  return {
    hiddenIds,
    book: {
      ...book,
      sectionOverrides: { ...so, hidden },
      ctx: { ...ctx, ...(ctx.sectionOverrides ? { sectionOverrides: { ...ctx.sectionOverrides, hidden } } : {}) } as PrintBook['ctx'],
    },
  };
}

/** Printed body and ids for a book. */
const PRINT_OF_LIMIT = 20;
const printOfMemo = new Map<PrintBook, { html: string; printedIds: Set<string> }>();
export function printOf(book: PrintBook): { html: string; printedIds: Set<string> } {
  const hit = printOfMemo.get(book);
  if (hit) {
    printOfMemo.delete(book);
    printOfMemo.set(book, hit);
    return hit;
  }
  const printedIds = new Set<string>();
  const html = buildOmDocumentHtml({ ...book, printedIds } as never);
  const out = { html, printedIds };
  printOfMemo.set(book, out);
  if (printOfMemo.size > PRINT_OF_LIMIT) {
    printOfMemo.delete(printOfMemo.keys().next().value!);
  }
  return out;
}

/** Added sections the emit steps give no heading step (the drop predicate, on print's own steps). */
export function customsWithoutStep(book: PrintBook, major = DROP_MAJOR): CustomSection[] {
  const input = {
    tpl: tplOf(book),
    customSections: (book.customSections || {}) as Record<number, CustomSection[]>,
    sectionOverrides: book.sectionOverrides || ({} as NonNullable<PrintBook['sectionOverrides']>),
  };
  const shown = new Set(majorEmitStepsFromState(input as never).map((s) => s.sort));
  return (displayDensifiedFromState(input as never).customSections[major] || []).filter(
    (c) => !c.box && !c.page && !shown.has(majorOfSectionNum(c.sectionNum, major))
  );
}

const clean = (e: Element) => (e.textContent || '').replace(/\s+/g, ' ').trim();

/** Parse print HTML. Callers must not retain the Document; extract what they need and let it be collected. */
export function parsePrintHtml(html: string): Document {
  return new DOMParser().parseFromString(html, 'text/html');
}

const TOC_BODY_LIMIT = 20;
const tocBodyMemo = new Map<string, { toc: string[]; body: string[] }>();
function tocBodyKey(html: string, customs: CustomSection[]): string {
  const ids = customs.filter((c) => !c.box && !c.page).map((c) => String(c.id)).join('\0');
  return `${ids}\n${html}`;
}

/**
 * The added sections (not boxes or full pages) as the TOC lists them and as the body prints them, in
 * order: [number, title]. Equal lists mean every listed section prints under the TOC's number.
 */
export function tocAndBodyCustoms(html: string, customs: CustomSection[]): { toc: string[]; body: string[] } {
  const key = tocBodyKey(html, customs);
  const hit = tocBodyMemo.get(key);
  if (hit) {
    tocBodyMemo.delete(key);
    tocBodyMemo.set(key, hit);
    return hit;
  }
  const titles = new Set(customs.filter((c) => !c.box && !c.page).map((c) => String(c.title)));
  const doc = parsePrintHtml(html);
  const toc = [...doc.querySelectorAll('.om-toc .toc-line')]
    .map((e) => {
      const num = clean(e.querySelector('.toc-num')!);
      return [num, clean(e).slice(num.length).trim()] as const;
    })
    .filter(([, t]) => titles.has(t))
    .map(([n, t]) => `${n} ${t}`);
  const body = [...doc.querySelectorAll('h2[data-sec], h3[data-sec], h4[data-sec], h5[data-sec]')]
    .map((e) => {
      const m = /^Section (\S+) (.*)$/.exec(clean(e));
      return m ? `${m[1]} ${m[2]}` : '';
    })
    .filter((s) => titles.has(s.slice(s.indexOf(' ') + 1)));
  const out = { toc, body };
  tocBodyMemo.set(key, out);
  if (tocBodyMemo.size > TOC_BODY_LIMIT) {
    tocBodyMemo.delete(tocBodyMemo.keys().next().value!);
  }
  return out;
}

/** After the Delete: delete the late L1, or change it to level 2 or 3 (as the builder's row actions do). */
export type AfterDelete = 'delete-l1' | 'level-2' | 'level-3';

/**
 * Two added sections ("Two M<n> A", "Two M<n> B") under each of `majors`, plus "Two M<n> Late L1" made
 * level 1 under `lateL1In`, built through the builder's own edits (addCustomEdit, changeLevelEdit,
 * hideSectionsEdit, zipBuilderEdit, deleteCustomEdit). `deleted` are the majors the Delete hides; `raw` hides
 * them without the edit's renumber and refile, as a saved book from before the refile can hold them; `then`
 * is one more edit on the late L1 after the Delete.
 */
export async function deletedMajorsBook(
  caseKey: string,
  spec: { majors: readonly number[]; lateL1In?: number; deleted: readonly number[]; raw?: boolean; then?: AfterDelete }
): Promise<PrintBook> {
  const key = `deletedMajorsBook:${caseKey}:${JSON.stringify(spec)}`;
  return memoBook(key, () => buildDeletedMajorsBook(caseKey, spec));
}
async function buildDeletedMajorsBook(
  caseKey: string,
  spec: { majors: readonly number[]; lateL1In?: number; deleted: readonly number[]; raw?: boolean; then?: AfterDelete }
): Promise<PrintBook> {
  const book = await stockBook(caseKey);
  const tpl = tplOf(book);
  const so = book.sectionOverrides || ({} as NonNullable<PrintBook['sectionOverrides']>);
  let buckets = { ...((book.customSections || {}) as Record<number, CustomSection[]>) };
  let numbers: Record<string, string> = { ...(so.numbers || {}) };
  let hidden: string[] = [...(so.hidden || [])];
  const apply = (e: BuilderEdit | { refused: string } | null) => {
    if (!e) return;
    if ('refused' in e) throw new Error(`${caseKey}: ${e.refused}`);
    buckets = zipBuilderEdit(buckets, e, tpl.fixed);
    numbers = e.numbers;
    hidden = e.hidden;
  };
  const state = () => builderEditState(buckets, { numbers, hidden });
  const byTitle = (t: string) => Object.values(buckets).flat().find((c) => c.title === t) as CustomSection;
  const bucketOf = (id: string) => Number(Object.keys(buckets).find((k) => (buckets[Number(k)] || []).some((c) => c.id === id)));
  const lastOf = (m: number) => {
    const own = Object.values(buckets).flat().filter((c) => !c.box && !c.page && majorOfSectionNum(c.sectionNum, 0) === m && c.level > 1);
    const fixedNums = tpl.fixed.filter(([id, , num]) => !hidden.includes(id) && num.startsWith(m + '.')).map(([, , num]) => num);
    const all = [...fixedNums, ...own.map((c) => c.sectionNum)].sort((a, b) => compareSectionNums(a, b));
    return all[all.length - 1] || String(m);
  };
  const add = (major: number, contextNum: string, title: string) => {
    // New section ids are 'c' + Date.now() + a 0-999 random: let the clock tick so two adds can't share one.
    const t = Date.now();
    while (Date.now() === t) {
      /* wait for the next millisecond */
    }
    apply(addCustomEdit(tpl.fixed, state(), { major, contextNum, level: 2, title, content: 'Text of ' + title }));
  };
  const late = (m: number) => `Two M${m} Late L1`;
  spec.majors.forEach((m) => {
    add(m, lastOf(m), `Two M${m} A`);
    add(m, byTitle(`Two M${m} A`).sectionNum, `Two M${m} B`);
    if (m !== spec.lateL1In) return;
    add(m, byTitle(`Two M${m} B`).sectionNum, late(m));
    apply(changeLevelEdit(tpl.fixed, state(), { major: majorOfSectionNum(byTitle(late(m)).sectionNum, m), id: byTitle(late(m)).id, level: 1 }));
  });
  const ids = spec.deleted.flatMap((m) => idsForMajor(tpl.fixed, m));
  if (spec.raw) hidden = [...hidden, ...ids];
  else apply(hideSectionsEdit(tpl, state(), ids));
  if (spec.then && spec.lateL1In) {
    const l1 = byTitle(late(spec.lateL1In));
    if (spec.then === 'delete-l1') apply(deleteCustomEdit(tpl.fixed, state(), { major: bucketOf(l1.id), id: l1.id }));
    else apply(changeLevelEdit(tpl.fixed, state(), { major: bucketOf(l1.id), id: l1.id, level: spec.then === 'level-2' ? 2 : 3 }));
  }
  const nextSo = { ...so, numbers, hidden };
  const ctx = book.ctx as unknown as Record<string, unknown> & { sectionOverrides?: Record<string, unknown> };
  return {
    ...book,
    customSections: buckets,
    sectionOverrides: nextSo,
    ctx: { ...ctx, ...(ctx.sectionOverrides ? { sectionOverrides: { ...ctx.sectionOverrides, numbers, hidden } } : {}) } as PrintBook['ctx'],
  } as PrintBook;
}

/** Majors 1 and 2 with added sections and a late L1 in major 2; `deleted` picks the majors the Delete hides. */
export function twoMajorBook(caseKey: string, deleted: 'both' | 'two', raw = false): Promise<PrintBook> {
  return deletedMajorsBook(caseKey, { majors: [1, 2], lateL1In: 2, deleted: deleted === 'both' ? [1, 2] : [2], raw });
}

/** Every bucket's added sections without a heading step (customsWithoutStep over all buckets). */
export function allCustomsWithoutStep(book: PrintBook): CustomSection[] {
  return Object.keys(book.customSections || {}).flatMap((k) => (Number(k) > 0 ? customsWithoutStep(book, Number(k)) : []));
}

/** The book after Move up (-1) or Move down (1) on the added section titled `title`, as the builder's move does (null: it cannot move). */
export function moveInBook(book: PrintBook, title: string, dir: -1 | 1): PrintBook | null {
  const tpl = tplOf(book);
  const so = book.sectionOverrides || ({} as NonNullable<PrintBook['sectionOverrides']>);
  const buckets = (book.customSections || {}) as Record<number, CustomSection[]>;
  const target = Object.values(buckets).flat().find((c) => c.title === title);
  if (!target) throw new Error(`no section ${title}`);
  const e = moveCustomEdit(tpl.fixed, builderEditState(buckets, { numbers: so.numbers || {}, hidden: so.hidden || [] }), { id: target.id, dir });
  if (!e) return null;
  const ctx = book.ctx as unknown as Record<string, unknown> & { sectionOverrides?: Record<string, unknown> };
  return {
    ...book,
    customSections: zipBuilderEdit(buckets, e, tpl.fixed),
    sectionOverrides: { ...so, numbers: e.numbers, hidden: e.hidden },
    ctx: { ...ctx, ...(ctx.sectionOverrides ? { sectionOverrides: { ...ctx.sectionOverrides, numbers: e.numbers, hidden: e.hidden } } : {}) } as PrintBook['ctx'],
  } as PrintBook;
}


/** The book after Change level on the added section titled `title` (null: no such edit; refused is returned as-is). */
const changeLevelMemo = new WeakMap<PrintBook, Map<string, PrintBook | { refused: string } | null>>();
export function changeLevelInBook(book: PrintBook, title: string, level: SectionLevel): PrintBook | { refused: string } | null {
  let by = changeLevelMemo.get(book);
  if (!by) {
    by = new Map();
    changeLevelMemo.set(book, by);
  }
  const k = `${title}:${level}`;
  if (by.has(k)) return by.get(k)!;
  const result = changeLevelInBookUncached(book, title, level);
  by.set(k, result);
  return result;
}
function changeLevelInBookUncached(book: PrintBook, title: string, level: SectionLevel): PrintBook | { refused: string } | null {
  const tpl = tplOf(book);
  const so = book.sectionOverrides || ({} as NonNullable<PrintBook['sectionOverrides']>);
  const buckets = (book.customSections || {}) as Record<number, CustomSection[]>;
  const target = Object.values(buckets).flat().find((c) => c.title === title);
  if (!target) throw new Error(`no section ${title}`);
  const major = Number(Object.keys(buckets).find((k) => (buckets[Number(k)] || []).some((c) => c.id === target.id)));
  const e = changeLevelEdit(tpl.fixed, builderEditState(buckets, { numbers: so.numbers || {}, hidden: so.hidden || [] }), { major, id: target.id, level });
  if (!e) return null;
  if ('refused' in e) return e;
  const ctx = book.ctx as unknown as Record<string, unknown> & { sectionOverrides?: Record<string, unknown> };
  return {
    ...book,
    customSections: zipBuilderEdit(buckets, e, tpl.fixed),
    sectionOverrides: { ...so, numbers: e.numbers, hidden: e.hidden },
    ctx: { ...ctx, ...(ctx.sectionOverrides ? { sectionOverrides: { ...ctx.sectionOverrides, numbers: e.numbers, hidden: e.hidden } } : {}) } as PrintBook['ctx'],
  } as PrintBook;
}

/**
 * Four added level-2 sections (A1–A4) plus "Late L1" made level 1 after them, then major 1
 * deleted with hideSectionsEdit (the #237 Delete: template ids of major 1 only; raw hide,
 * not majorDeleteEdit — switch when #238 lands). By default (`host: 'next'`) they are added
 * under the first template major after 1 that the book shows, so after the Delete that
 * chapter prints before Late L1. With `host: 'deleted'` they are added under major 1 itself
 * (the existing layout: A1–A4 stay visible because this Delete does not stash added
 * sections). When `withL2s` is false, only Late L1 is added before the Delete. When the
 * book shows no other major, host 'next' falls back to major 1.
 */
export async function lateL1AfterDeletedMajor(caseKey: string, withL2s = true, host: 'next' | 'deleted' = 'next'): Promise<PrintBook> {
  return memoBook(`lateL1AfterDeletedMajor:${caseKey}:${withL2s}:${host}`, () => buildLateL1AfterDeletedMajor(caseKey, withL2s, host));
}
async function buildLateL1AfterDeletedMajor(caseKey: string, withL2s = true, host: 'next' | 'deleted' = 'next'): Promise<PrintBook> {
  const book = await stockBook(caseKey);
  const tpl = tplOf(book);
  const so = book.sectionOverrides || ({} as NonNullable<PrintBook['sectionOverrides']>);
  let buckets = { ...((book.customSections || {}) as Record<number, CustomSection[]>) };
  let numbers: Record<string, string> = { ...(so.numbers || {}) };
  let hidden: string[] = [...(so.hidden || [])];
  const apply = (e: BuilderEdit | { refused: string } | null) => {
    if (!e) throw new Error(`${caseKey}: edit returned null`);
    if ('refused' in e) throw new Error(`${caseKey}: ${e.refused}`);
    buckets = zipBuilderEdit(buckets, e, tpl.fixed);
    numbers = e.numbers;
    hidden = e.hidden;
  };
  const state = () => builderEditState(buckets, { numbers, hidden });
  const byTitle = (t: string) => Object.values(buckets).flat().find((c) => c.title === t) as CustomSection;
  const lastOf = (m: number) => {
    const own = Object.values(buckets).flat().filter((c) => !c.box && !c.page && majorOfSectionNum(c.sectionNum, 0) === m && c.level > 1);
    const fixedNums = tpl.fixed.filter(([id, , num]) => !hidden.includes(id) && String(num).startsWith(m + '.')).map(([, , num]) => String(num));
    const all = [...fixedNums, ...own.map((c) => c.sectionNum)].sort((a, b) => compareSectionNums(a, b));
    return all[all.length - 1] || String(m);
  };
  const add = (major: number, contextNum: string, title: string) => {
    const t = Date.now();
    while (Date.now() === t) {
      /* wait for the next millisecond */
    }
    apply(addCustomEdit(tpl.fixed, state(), { major, contextNum, level: 2, title, content: 'Text of ' + title }));
  };
  const next = tpl.sectionGroups.map((g) => g.major).find((m) => m > 1 && !hidden.includes(majorBodyFieldId(m)));
  const m = host === 'next' && next ? next : 1;
  if (withL2s) {
    let ctxNum = lastOf(m);
    for (const title of ['A1', 'A2', 'A3', 'A4'] as const) {
      add(m, ctxNum, title);
      ctxNum = byTitle(title).sectionNum;
    }
    add(m, byTitle('A4').sectionNum, 'Late L1');
  } else {
    add(m, lastOf(m), 'Late L1');
  }
  apply(changeLevelEdit(tpl.fixed, state(), { major: majorOfSectionNum(byTitle('Late L1').sectionNum, m), id: byTitle('Late L1').id, level: 1 }));
  apply(hideSectionsEdit(tpl, state(), idsForMajor(tpl.fixed, 1)));
  const nextSo = { ...so, numbers, hidden };
  const ctx = book.ctx as unknown as Record<string, unknown> & { sectionOverrides?: Record<string, unknown> };
  return {
    ...book,
    customSections: buckets,
    sectionOverrides: nextSo,
    ctx: { ...ctx, ...(ctx.sectionOverrides ? { sectionOverrides: { ...ctx.sectionOverrides, numbers, hidden } } : {}) } as PrintBook['ctx'],
  } as PrintBook;
}

/**
 * A late level-1 section sitting after a template major whose level-2 (and deeper) template
 * sections and added sections have been removed, so that chapter has no level-2 to sit under.
 * Demoting it to L3 must cap at L2 (N.1), never invent N.1.1 under N.0.
 */

/**
 * L2 "E1" added after the first level-2 in chapter 1, then "Late L1" added at the end of
 * chapter 1 and made level 1 (it shows as 2.0). No major is deleted. On ps-go-by, demoting
 * Late L1 with previousShownNum is 1.9 / 1.8.3 / 1.8.2.1; placing after the last custom
 * (E1) wrongly makes it 1.3 and moves the stock headings that were already before it.
 */
export async function e1ThenLateL1AtChapterEnd(caseKey: string): Promise<PrintBook> {
  return memoBook(`e1ThenLateL1AtChapterEnd:${caseKey}`, () => buildE1ThenLateL1AtChapterEnd(caseKey));
}
async function buildE1ThenLateL1AtChapterEnd(caseKey: string): Promise<PrintBook> {
  const book = await stockBook(caseKey);
  const tpl = tplOf(book);
  const so = book.sectionOverrides || ({} as NonNullable<PrintBook['sectionOverrides']>);
  let buckets = { ...((book.customSections || {}) as Record<number, CustomSection[]>) };
  let numbers: Record<string, string> = { ...(so.numbers || {}) };
  let hidden: string[] = [...(so.hidden || [])];
  const apply = (e: BuilderEdit | { refused: string } | null) => {
    if (!e) throw new Error(`${caseKey}: edit returned null`);
    if ('refused' in e) throw new Error(`${caseKey}: ${e.refused}`);
    buckets = zipBuilderEdit(buckets, e, tpl.fixed);
    numbers = e.numbers;
    hidden = e.hidden;
  };
  const state = () => builderEditState(buckets, { numbers, hidden });
  const byTitle = (t: string) => Object.values(buckets).flat().find((c) => c.title === t) as CustomSection;
  const numsOf = (m: number) => {
    const own = Object.values(buckets).flat().filter((c) => !c.box && !c.page && majorOfSectionNum(c.sectionNum, 0) === m && c.level > 1);
    const fixedNums = tpl.fixed.filter(([id, , num]) => !hidden.includes(id) && String(num).startsWith(m + '.')).map(([, , num]) => String(num));
    return [...fixedNums, ...own.map((c) => c.sectionNum)].sort((a, b) => compareSectionNums(a, b));
  };
  const add = (major: number, contextNum: string, title: string) => {
    const t = Date.now();
    while (Date.now() === t) {
      /* wait for the next millisecond */
    }
    apply(addCustomEdit(tpl.fixed, state(), { major, contextNum, level: 2, title, content: 'Text of ' + title }));
  };
  const start = numsOf(1);
  add(1, start[0] || '1', 'E1');
  const end = numsOf(1);
  add(1, end[end.length - 1] || '1', 'Late L1');
  apply(changeLevelEdit(tpl.fixed, state(), { major: majorOfSectionNum(byTitle('Late L1').sectionNum, 1), id: byTitle('Late L1').id, level: 1 }));
  const nextSo = { ...so, numbers, hidden };
  const ctx = book.ctx as unknown as Record<string, unknown> & { sectionOverrides?: Record<string, unknown> };
  return {
    ...book,
    customSections: buckets,
    sectionOverrides: nextSo,
    ctx: { ...ctx, ...(ctx.sectionOverrides ? { sectionOverrides: { ...ctx.sectionOverrides, numbers, hidden } } : {}) } as PrintBook['ctx'],
  } as PrintBook;
}

export async function lateL1AfterEmptyMajor(caseKey: string, major = 1): Promise<PrintBook> {
  return memoBook(`lateL1AfterEmptyMajor:${caseKey}:${major}`, () => buildLateL1AfterEmptyMajor(caseKey, major));
}
async function buildLateL1AfterEmptyMajor(caseKey: string, major = 1): Promise<PrintBook> {
  const book = await stockBook(caseKey);
  const tpl = tplOf(book);
  const so = book.sectionOverrides || ({} as NonNullable<PrintBook['sectionOverrides']>);
  let buckets = { ...((book.customSections || {}) as Record<number, CustomSection[]>) };
  let numbers: Record<string, string> = { ...(so.numbers || {}) };
  let hidden: string[] = [...(so.hidden || [])];
  const apply = (e: BuilderEdit | { refused: string } | null) => {
    if (!e) throw new Error(`${caseKey}: edit returned null`);
    if ('refused' in e) throw new Error(`${caseKey}: ${e.refused}`);
    buckets = zipBuilderEdit(buckets, e, tpl.fixed);
    numbers = e.numbers;
    hidden = e.hidden;
  };
  const state = () => builderEditState(buckets, { numbers, hidden });
  const body = majorBodyFieldId(major);
  const childIds = tpl.fixed.filter(([id, , num]) => id !== body && String(num).startsWith(String(major) + '.')).map(([id]) => id);
  if (childIds.length) apply(hideSectionsEdit(tpl, state(), childIds));
  for (const c of [...(buckets[major] || [])].filter((s) => !s.box && !s.page)) {
    apply(deleteCustomEdit(tpl.fixed, state(), { major, id: c.id }));
  }
  {
    const t0 = Date.now();
    while (Date.now() === t0) {
      /* wait for the next millisecond */
    }
    apply(addCustomEdit(tpl.fixed, state(), { major, contextNum: String(major), level: 2, title: 'Late L1', content: 'Text of Late L1' }));
  }
  const late = Object.values(buckets).flat().find((c) => c.title === 'Late L1') as CustomSection;
  apply(changeLevelEdit(tpl.fixed, state(), { major: majorOfSectionNum(late.sectionNum, major), id: late.id, level: 1 }));
  const nextSo = { ...so, numbers, hidden };
  const ctx = book.ctx as unknown as Record<string, unknown> & { sectionOverrides?: Record<string, unknown> };
  return {
    ...book,
    customSections: buckets,
    sectionOverrides: nextSo,
    ctx: { ...ctx, ...(ctx.sectionOverrides ? { sectionOverrides: { ...ctx.sectionOverrides, numbers, hidden } } : {}) } as PrintBook['ctx'],
  } as PrintBook;
}

/**
 * Repro A/B: a lone level-1 section after major 1's body is hidden (A) or every
 * template major is hidden (B). The L1 is shown as "1". Demoting it must become
 * 1.1, not be refused.
 */
export async function loneL1AfterHidingMajors(caseKey: string, which: 'first' | 'all'): Promise<PrintBook> {
  return memoBook(`loneL1AfterHidingMajors:${caseKey}:${which}`, () => buildLoneL1AfterHidingMajors(caseKey, which));
}
async function buildLoneL1AfterHidingMajors(caseKey: string, which: 'first' | 'all'): Promise<PrintBook> {
  const book = await lateL1AfterEmptyMajor(caseKey, 1);
  const tpl = tplOf(book);
  const so = book.sectionOverrides || ({} as NonNullable<PrintBook['sectionOverrides']>);
  let buckets = { ...((book.customSections || {}) as Record<number, CustomSection[]>) };
  let numbers: Record<string, string> = { ...(so.numbers || {}) };
  let hidden: string[] = [...(so.hidden || [])];
  const apply = (e: BuilderEdit | { refused: string } | null) => {
    if (!e) throw new Error(`${caseKey}: edit returned null`);
    if ('refused' in e) throw new Error(`${caseKey}: ${e.refused}`);
    buckets = zipBuilderEdit(buckets, e, tpl.fixed);
    numbers = e.numbers;
    hidden = e.hidden;
  };
  const state = () => builderEditState(buckets, { numbers, hidden });
  const ids = which === 'all' ? idsForAllSections(tpl.fixed, tpl.majorSectionCount) : idsForMajor(tpl.fixed, 1);
  apply(hideSectionsEdit(tpl, state(), ids));
  const nextSo = { ...so, numbers, hidden };
  const ctx = book.ctx as unknown as Record<string, unknown> & { sectionOverrides?: Record<string, unknown> };
  return {
    ...book,
    customSections: buckets,
    sectionOverrides: nextSo,
    ctx: { ...ctx, ...(ctx.sectionOverrides ? { sectionOverrides: { ...ctx.sectionOverrides, numbers, hidden } } : {}) } as PrintBook['ctx'],
  } as PrintBook;
}
