import type { CustomSection } from '@/components/OmSectionInsert';
import type { FixedSection, SectionLevel } from './om-template';
import { changeCustomLevel } from './om-change-level';
import { zipCustomSections } from './om-custom-buckets';
import { idsForMajor, idsForSectionHide, mergeHidden } from './om-hide-sections';
import { displayDensifiedFromState, majorDeletePlan, type MajorDeletePlan, type MajorHeadingInput } from './om-major-headings';
import { recordRemoved, recordRemovedUnder, restoreRemoved, restoredEdit, withRemovedAfter, withRemovedUnder } from './om-restore-removed';
import type { HiddenCustom, SectionOverrides } from './om-section-overrides';
import { majorBodyFieldId } from './om-template';
import { pageAnchorSlots } from './om-page-anchors';
import { isSoloPage } from './om-solo-page';
import { deleteCustomAndResequence, insertCustomAfter, moveCustomSibling, reflowSectionNumbers } from './om-section-numbering';

/** The builder's sections as an edit starts: every custom section, the shown numbers and the hidden ids. */
export type BuilderEditState = { customs: CustomSection[]; numbers: Record<string, string>; hidden: string[] };

/** An edit's outcome: the custom sections, numbers and hidden ids after it, and the state it started from. */
export type BuilderEdit = {
  customs: CustomSection[];
  numbers: Record<string, string>;
  hidden: string[];
  was: { numbers: Record<string, string>; hidden: string[] };
};

/** The edit state of the builder's custom sections and section overrides. */
export function builderEditState(
  customSections: Record<number, CustomSection[]>,
  overrides: { numbers?: Record<string, string>; hidden?: string[] }
): BuilderEditState {
  return { customs: Object.values(customSections).flat(), numbers: overrides.numbers || {}, hidden: overrides.hidden || [] };
}

const edit = (st: BuilderEditState, customs: CustomSection[], numbers: Record<string, string>, hidden = st.hidden): BuilderEdit => ({
  customs,
  numbers,
  hidden,
  was: { numbers: st.numbers, hidden: st.hidden },
});

/**
 * The custom-section buckets after an edit. A page placed before or after a section stays with
 * that section: it follows its new number, or moves to the nearest section still shown when it is removed.
 */
export function zipBuilderEdit(
  cur: Record<number, CustomSection[]>,
  e: BuilderEdit,
  fixed: FixedSection[]
): Record<number, CustomSection[]> {
  return zipCustomSections(cur, e.customs, {
    fixed,
    numberOverrides: e.numbers,
    hiddenIds: e.hidden,
    before: { numberOverrides: e.was.numbers, hiddenIds: e.was.hidden },
  });
}

/** Delete (hide) template sections: Delete on a section or a major, Keep Introduction only, Remove all. */
export function hideSectionsEdit(
  tpl: { fixed: FixedSection[]; parentHeadings: Record<string, string> },
  st: BuilderEditState,
  ids: string[]
): BuilderEdit {
  const hidden = mergeHidden(st.hidden, ids.flatMap((id) => idsForSectionHide(tpl.fixed, id)));
  const flowed = reflowSectionNumbers(tpl.fixed, st.customs, st.numbers, hidden, tpl.parentHeadings);
  return edit(st, flowed.customs, flowed.numberOverrides, hidden);
}

/** Add a custom section after contextNum. */
export function addCustomEdit(
  fixed: FixedSection[],
  st: BuilderEditState,
  opts: { major: number; contextNum: string; level: SectionLevel; title: string; content?: string }
): BuilderEdit | { refused: string } {
  const result = insertCustomAfter({
    major: opts.major,
    contextNum: opts.contextNum,
    level: opts.level,
    title: opts.title,
    content: opts.content,
    fixed,
    customs: st.customs,
    numberOverrides: st.numbers,
    hiddenIds: st.hidden,
  });
  if (result.refused) return { refused: result.refused };
  return edit(st, result.customs, result.numberOverrides);
}

/**
 * Add a custom section in the numbering the canvas and nav show: "after X" means after X in nav order.
 * Plans on the renumbered copy, then the edit writes the reflowed numbers back like every insert.
 */
export function addCustomShownEdit(
  state: MajorHeadingInput,
  opts: { major: number; contextNum: string; level: SectionLevel; title: string; content?: string }
): BuilderEdit | { refused: string } {
  const shown = displayDensifiedFromState(state);
  const st = builderEditState(shown.customSections, { numbers: shown.numbers, hidden: state.sectionOverrides.hidden });
  return addCustomEdit(state.tpl.fixed, st, opts);
}

/** Change a custom section's level. */
export function changeLevelEdit(
  fixed: FixedSection[],
  st: BuilderEditState,
  opts: { major: number; id: string; level: SectionLevel }
): BuilderEdit | { refused: string } | null {
  const result = changeCustomLevel({
    id: opts.id,
    nextLevel: opts.level,
    major: opts.major,
    fixed,
    customs: st.customs,
    numberOverrides: st.numbers,
    hiddenIds: st.hidden,
  });
  if (!result) return null;
  if (result.refused) return { refused: result.refused };
  return edit(st, result.customs, result.numberOverrides);
}

/** Delete a custom section (not a page). */
export function deleteCustomEdit(fixed: FixedSection[], st: BuilderEditState, opts: { major: number; id: string }): BuilderEdit {
  const result = deleteCustomAndResequence({
    major: opts.major,
    idToDelete: opts.id,
    fixed,
    customs: st.customs,
    numberOverrides: st.numbers,
    hiddenIds: st.hidden,
  });
  return edit(st, result.customs, result.numberOverrides);
}

/** Move a custom section up or down among its siblings. */
export function moveCustomEdit(fixed: FixedSection[], st: BuilderEditState, opts: { id: string; dir: -1 | 1 }): BuilderEdit | null {
  const result = moveCustomSibling({
    id: opts.id,
    dir: opts.dir,
    fixed,
    customs: st.customs,
    numberOverrides: st.numbers,
    hiddenIds: st.hidden,
  });
  if (!result) return null;
  return edit(st, result.customs, result.numberOverrides);
}

/** A book's sections as the builder holds them: the added sections it shows and the section overrides. */
export type BookSections = { customSections: Record<number, CustomSection[]>; sectionOverrides: SectionOverrides };

type EditTpl = { fixed: FixedSection[]; parentHeadings: Record<string, string> };

const isPageEntry = (h: HiddenCustom) => isSoloPage(h.section);

/**
 * The added sections with the ones hidden with a deleted major put back in their buckets, each at the place
 * it had in its bucket's list (`at`). Delete and Restore work on this whole book, so a hidden section keeps its
 * place and its records (removedAfter, removedUnder) exactly as an added section kept under a deleted major did
 * before; only what the book shows leaves it out.
 */
function withHiddenCustoms(customSections: Record<number, CustomSection[]>, hidden: HiddenCustom[] | undefined): Record<number, CustomSection[]> {
  if (!hidden?.length) return customSections;
  const out: Record<number, CustomSection[]> = { ...customSections };
  const placed = hidden.filter((h) => h.at !== undefined).sort((a, b) => (a.at as number) - (b.at as number));
  placed.forEach((h) => {
    const list = [...(out[h.bucket] || [])];
    list.splice(Math.min(h.at as number, list.length), 0, h.section);
    out[h.bucket] = list;
  });
  hidden.filter((h) => h.at === undefined).forEach((h) => {
    out[h.bucket] = [...(out[h.bucket] || []), h.section];
  });
  return out;
}

/** Splits the whole book's added sections into the ones it shows and the ones hidden with a deleted major (`hide`: id -> major body id). */
function splitHiddenCustoms(full: Record<number, CustomSection[]>, hide: Map<string, string>): { customSections: Record<number, CustomSection[]>; hidden: HiddenCustom[] } {
  const customSections: Record<number, CustomSection[]> = {};
  const hidden: HiddenCustom[] = [];
  Object.entries(full).forEach(([k, list]) => {
    const bucket = Number(k);
    const shown: CustomSection[] = [];
    (list || []).forEach((c, at) => {
      const w = hide.get(c.id);
      if (w) hidden.push({ with: w, bucket, section: c, at });
      else shown.push(c);
    });
    if (shown.length || !(list || []).length) customSections[bucket] = shown;
  });
  return { customSections, hidden };
}

/** The overrides with hiddenCustoms set, or without the field when none is hidden. */
function withHiddenList(overrides: SectionOverrides, hidden: HiddenCustom[]): SectionOverrides {
  const out = { ...overrides };
  if (hidden.length) out.hiddenCustoms = hidden;
  else delete out.hiddenCustoms;
  return out;
}

/**
 * Delete (hide) template sections, as the builder does it: the edit, the records Restore uses, and the
 * renumber. `alsoHide` are added sections hidden with them, and `pages` full pages placed at anything they
 * hide (a major's Delete, keyed to `withId`): a page is kept as it is, anchor and all, and the edit never sees
 * it. A book with nothing hidden goes through exactly the edit it always did.
 */
export function hideSectionsBookEdit(
  tpl: EditTpl,
  book: BookSections,
  ids: string[],
  alsoHide: string[] = [],
  withId = '',
  pages: string[] = []
): BookSections {
  const so = book.sectionOverrides;
  const was = so.hiddenCustoms || [];
  const wasPages = was.filter(isPageEntry);
  const goPages = new Set(pages);
  const newPages: HiddenCustom[] = [];
  const visible: Record<number, CustomSection[]> = {};
  Object.entries(book.customSections).forEach(([k, list]) => {
    const bucket = Number(k);
    visible[bucket] = (list || []).filter((c, at) => {
      if (!goPages.has(c.id)) return true;
      newPages.push({ with: withId, bucket, section: c, at });
      return false;
    });
  });
  const full = withHiddenCustoms(newPages.length ? visible : book.customSections, was.filter((h) => !isPageEntry(h)));
  const st = builderEditState(full, { numbers: so.numbers, hidden: so.hidden });
  const e = hideSectionsEdit(tpl, st, ids);
  const layout = { fixed: tpl.fixed, customs: st.customs, numberOverrides: st.numbers, parentTitles: tpl.parentHeadings };
  const removedAfter = recordRemoved(layout, so.hidden, e.hidden, so.removedAfter);
  const removedUnder = recordRemovedUnder(layout, so.hidden, e.hidden, so.removedUnder);
  const nextFull = zipBuilderEdit(full, e, tpl.fixed);
  const overrides = withRemovedUnder(withRemovedAfter({ ...so, hidden: e.hidden, numbers: e.numbers }, removedAfter), removedUnder);
  const hide = new Map(was.filter((h) => !isPageEntry(h)).map((h) => [h.section.id, h.with] as const));
  alsoHide.forEach((id) => hide.set(id, withId));
  if (!hide.size && !wasPages.length && !newPages.length) return { customSections: nextFull, sectionOverrides: overrides };
  const split = splitHiddenCustoms(nextFull, hide);
  return { customSections: split.customSections, sectionOverrides: withHiddenList(overrides, [...split.hidden, ...wasPages, ...newPages]) };
}

/**
 * Full pages placed (before or after) at a section of `major`, or at an added section `hide` takes with it.
 * Anchors read the numbers the book shows (as print and the canvas place pages).
 */
function pagesAtMajor(tpl: EditTpl, shown: { numbers: Record<string, string>; customs: CustomSection[] }, hidden: string[], major: number, hide: Set<string>): string[] {
  const customs = shown.customs;
  const slots = pageAnchorSlots(tpl.fixed, customs, shown.numbers, hidden);
  const inMajor = new Set([...idsForMajor(tpl.fixed, major), ...hide]);
  const goes = (slot: (typeof slots)[number]) =>
    inMajor.has(slot.id) || (!!slot.parent && slot.id.replace(/^parent:/, '').startsWith(major + '.'));
  // Same reading as followPageAnchors: a custom id first, else the first section with that number.
  const at = (stored: string | undefined, after: boolean) => {
    if (!stored) return undefined;
    const ok = (s: (typeof slots)[number]) => !(after && s.parent);
    return slots.find((s) => s.custom && s.id === stored && ok(s)) || slots.find((s) => s.key === stored && ok(s));
  };
  return customs
    .filter((c) => isSoloPage(c))
    .filter((c) => {
      const slot = at(c.insertBefore, false) || at(c.insertAfter, true);
      return !!slot && goes(slot);
    })
    .map((c) => c.id);
}

/**
 * A template major's Delete: the major and its template sections, the added sections under it
 * (majorDeletePlan, from print's own steps) and the full pages placed at any of them are hidden together.
 * An added level-1 section under it, and the sections under that, stay and print as before. Restore brings
 * the hidden ones back with the major. The number the book showed for the major is kept for the Restore list.
 */
export function majorDeleteEdit(tpl: MajorHeadingInput['tpl'] & EditTpl, book: BookSections, major: number): BookSections & { plan: MajorDeletePlan } {
  const ids = idsForMajor(tpl.fixed, major);
  const input = { tpl, customSections: book.customSections, sectionOverrides: book.sectionOverrides };
  const plan = majorDeletePlan(input, major, ids);
  const hide = plan.hide.map((c) => c.id);
  const densified = displayDensifiedFromState(input);
  const pages = pagesAtMajor(tpl, densified, book.sectionOverrides.hidden || [], major, new Set(hide));
  const withId = majorBodyFieldId(major);
  const shown = (densified.numbers[withId] || '').trim() || String(major);
  const next = hideSectionsBookEdit(tpl, book, ids, hide, withId, pages);
  const removedShown = { ...(next.sectionOverrides.removedShown || {}), [withId]: shown };
  return { ...next, sectionOverrides: { ...next.sectionOverrides, removedShown }, plan };
}

/**
 * Restore removed sections (Restore, Restore all): each comes back in its own place with its subsections,
 * and a restored major brings back the added sections and pages hidden with it, in their places, as they were.
 */
export function restoreSectionsBookEdit(tpl: EditTpl, book: BookSections, ids: string[]): BookSections & { restored: string[] } {
  const so = book.sectionOverrides;
  const was = so.hiddenCustoms || [];
  const full = withHiddenCustoms(book.customSections, was.filter((h) => !isPageEntry(h)));
  const res = restoreRemoved(
    { fixed: tpl.fixed, customs: Object.values(full).flat(), numberOverrides: so.numbers || {}, parentTitles: tpl.parentHeadings },
    so.hidden,
    ids,
    so.removedAfter,
    so.removedUnder
  );
  if (!res.restored.length) return { ...book, restored: [] };
  const e = restoredEdit({ numbers: so.numbers || {}, hidden: so.hidden }, res);
  const nextFull = zipBuilderEdit(full, e, tpl.fixed);
  let overrides = withRemovedUnder(withRemovedAfter({ ...so, hidden: res.hidden, numbers: res.numberOverrides }, res.removedAfter), res.removedUnder);
  const back = new Set(res.restored);
  if (overrides.removedShown) {
    const removedShown = Object.fromEntries(Object.entries(overrides.removedShown).filter(([id]) => !back.has(id)));
    overrides = { ...overrides };
    if (Object.keys(removedShown).length) overrides.removedShown = removedShown;
    else delete overrides.removedShown;
  }
  if (!was.length) return { customSections: nextFull, sectionOverrides: overrides, restored: res.restored };
  const hide = new Map(was.filter((h) => !isPageEntry(h) && !back.has(h.with)).map((h) => [h.section.id, h.with] as const));
  const split = splitHiddenCustoms(nextFull, hide);
  // Pages hidden with a restored major come back as they were, at their place in the list.
  const pages = was.filter(isPageEntry);
  const customSections = withHiddenCustoms(split.customSections, pages.filter((h) => back.has(h.with)));
  const hidden = [...split.hidden, ...pages.filter((h) => !back.has(h.with))];
  return { customSections, sectionOverrides: withHiddenList(overrides, hidden), restored: res.restored };
}

/**
 * The overrides on the page after a section edit: what the edit owns (hidden ids, numbers, the Restore
 * records and the hidden added sections) from the edit, everything else (titles, pages, landscape...) as it is now.
 */
export function withBookEditOverrides(prev: SectionOverrides, next: SectionOverrides): SectionOverrides {
  const out: SectionOverrides = { ...prev, hidden: next.hidden, numbers: next.numbers };
  for (const k of ['removedAfter', 'removedUnder', 'hiddenCustoms', 'removedShown'] as const) {
    if (next[k]) (out as Record<string, unknown>)[k] = next[k];
    else delete out[k];
  }
  return out;
}
