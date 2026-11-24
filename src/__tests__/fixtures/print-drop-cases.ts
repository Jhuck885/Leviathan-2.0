// Added sections filed under major 1.0 once 1.0 is deleted (its template sections hidden), in every
// builder and book type: the cases where sections before the bucket's first added level-1 section
// used to drop from the printed body while the TOC still listed them, and the cases that never dropped.
// Built from the template bundles and the RO Template preset only (9999997 test job, no database book).
import type { CustomSection } from '@/components/OmSectionInsert';
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { addCustomEdit, builderEditState, changeLevelEdit, hideSectionsEdit, moveCustomEdit, zipBuilderEdit, type BuilderEdit } from '@/lib/om-builder-edits';
import { compareSectionNums } from '@/lib/om-section-numbering';
import { idsForMajor } from '@/lib/om-hide-sections';
import { displayDensifiedFromState, majorEmitStepsFromState } from '@/lib/om-major-headings';
import { majorOfSectionNum } from '@/lib/om-custom-buckets';
import { getOmTemplate } from '@/lib/om-template';
import { PRINT_CASES, printBook, type PrintBook } from './builder-print-cases';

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
export async function dropBook(caseKey: string, mut: Mut): Promise<PrintBook> {
  const book = await printBook(PRINT_CASES[caseKey]);
  const own = ((book.customSections || {})[DROP_MAJOR] || []) as CustomSection[];
  const list = own.length ? own : (await roBucketOne()).map((c) => ({ ...c, id: 'x' + c.id, title: 'Added ' + c.title }));
  return { ...book, customSections: { ...(book.customSections || {}), [DROP_MAJOR]: mut(list) } } as PrintBook;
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
export function printOf(book: PrintBook): { html: string; printedIds: Set<string> } {
  const printedIds = new Set<string>();
  const html = buildOmDocumentHtml({ ...book, printedIds } as never);
  return { html, printedIds };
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

/**
 * The added sections (not boxes or full pages) as the TOC lists them and as the body prints them, in
 * order: [number, title]. Equal lists mean every listed section prints under the TOC's number.
 */
export function tocAndBodyCustoms(html: string, customs: CustomSection[]): { toc: string[]; body: string[] } {
  const titles = new Set(customs.filter((c) => !c.box && !c.page).map((c) => String(c.title)));
  const doc = new DOMParser().parseFromString(html, 'text/html');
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
  return { toc, body };
}

/**
 * Majors 1 and 2 both with added sections, the last one in major 2 made level 1, built through the
 * builder's own edits (addCustomEdit, changeLevelEdit, hideSectionsEdit, zipBuilderEdit). `deleted` picks
 * which majors the Delete hides; `raw` hides them without the edit's renumber and refile, as a saved book
 * from before the refile can hold them.
 */
export async function twoMajorBook(caseKey: string, deleted: 'both' | 'two', raw = false): Promise<PrintBook> {
  const book = await printBook(PRINT_CASES[caseKey]);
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
  add(1, lastOf(1), 'Two M1 A');
  add(1, byTitle('Two M1 A').sectionNum, 'Two M1 B');
  add(2, lastOf(2), 'Two M2 A');
  add(2, byTitle('Two M2 A').sectionNum, 'Two M2 B');
  add(2, byTitle('Two M2 B').sectionNum, 'Two M2 Late L1');
  apply(changeLevelEdit(tpl.fixed, state(), { major: majorOfSectionNum(byTitle('Two M2 Late L1').sectionNum, 2), id: byTitle('Two M2 Late L1').id, level: 1 }));
  const ids = deleted === 'both' ? [...idsForMajor(tpl.fixed, 1), ...idsForMajor(tpl.fixed, 2)] : idsForMajor(tpl.fixed, 2);
  if (raw) hidden = [...hidden, ...ids];
  else apply(hideSectionsEdit(tpl, state(), ids));
  const nextSo = { ...so, numbers, hidden };
  const ctx = book.ctx as unknown as Record<string, unknown> & { sectionOverrides?: Record<string, unknown> };
  return {
    ...book,
    customSections: buckets,
    sectionOverrides: nextSo,
    ctx: { ...ctx, ...(ctx.sectionOverrides ? { sectionOverrides: { ...ctx.sectionOverrides, numbers, hidden } } : {}) } as PrintBook['ctx'],
  } as PrintBook;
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
