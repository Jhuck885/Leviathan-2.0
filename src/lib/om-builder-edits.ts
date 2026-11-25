import type { CustomSection } from '@/components/OmSectionInsert';
import type { FixedSection, SectionLevel } from './om-template';
import { changeCustomLevel } from './om-change-level';
import { zipCustomSections } from './om-custom-buckets';
import { idsForMajor, idsForSectionHide, mergeHidden } from './om-hide-sections';
import { displayDensifiedFromState, majorDeletePlan, type MajorDeletePlan, type MajorHeadingInput } from './om-major-headings';
import { recordRemoved, recordRemovedUnder, restoreRemoved, restoredEdit, withRemovedAfter, withRemovedUnder } from './om-restore-removed';
import type { HiddenCustom, SectionOverrides } from './om-section-overrides';
import { majorBodyFieldId } from './om-template';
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

/**
 * The added sections with the ones hidden with a deleted major put back in their buckets. Delete and Restore
 * work on this whole book, so a hidden section keeps its place and its records (removedAfter, removedUnder)
 * exactly as an added section kept under a deleted major did before; only what the book shows leaves it out.
 */
function withHiddenCustoms(customSections: Record<number, CustomSection[]>, hidden: HiddenCustom[] | undefined): Record<number, CustomSection[]> {
  if (!hidden?.length) return customSections;
  const out: Record<number, CustomSection[]> = { ...customSections };
  hidden.forEach((h) => {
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
    (list || []).forEach((c) => {
      const w = hide.get(c.id);
      if (w) hidden.push({ with: w, bucket, section: c });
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
 * renumber. `alsoHide` are added sections hidden with them (a major's Delete, keyed to `withId`). A book
 * with no hidden added sections goes through exactly the edit it always did.
 */
export function hideSectionsBookEdit(tpl: EditTpl, book: BookSections, ids: string[], alsoHide: string[] = [], withId = ''): BookSections {
  const so = book.sectionOverrides;
  const was = so.hiddenCustoms || [];
  const full = withHiddenCustoms(book.customSections, was);
  const st = builderEditState(full, { numbers: so.numbers, hidden: so.hidden });
  const e = hideSectionsEdit(tpl, st, ids);
  const layout = { fixed: tpl.fixed, customs: st.customs, numberOverrides: st.numbers, parentTitles: tpl.parentHeadings };
  const removedAfter = recordRemoved(layout, so.hidden, e.hidden, so.removedAfter);
  const removedUnder = recordRemovedUnder(layout, so.hidden, e.hidden, so.removedUnder);
  const nextFull = zipBuilderEdit(full, e, tpl.fixed);
  const overrides = withRemovedUnder(withRemovedAfter({ ...so, hidden: e.hidden, numbers: e.numbers }, removedAfter), removedUnder);
  const hide = new Map(was.map((h) => [h.section.id, h.with] as const));
  alsoHide.forEach((id) => hide.set(id, withId));
  if (!hide.size) return { customSections: nextFull, sectionOverrides: overrides };
  const split = splitHiddenCustoms(nextFull, hide);
  return { customSections: split.customSections, sectionOverrides: withHiddenList(overrides, split.hidden) };
}

/**
 * A template major's Delete: the major and its template sections, and the added sections under it
 * (majorDeletePlan, from print's own steps) are hidden together. An added level-1 section under it, and
 * the sections under that, stay and print as before. Restore brings the hidden ones back with the major.
 */
export function majorDeleteEdit(tpl: MajorHeadingInput['tpl'] & EditTpl, book: BookSections, major: number): BookSections & { plan: MajorDeletePlan } {
  const ids = idsForMajor(tpl.fixed, major);
  const plan = majorDeletePlan({ tpl, customSections: book.customSections, sectionOverrides: book.sectionOverrides }, major, ids);
  return { ...hideSectionsBookEdit(tpl, book, ids, plan.hide.map((c) => c.id), majorBodyFieldId(major)), plan };
}

/**
 * Restore removed sections (Restore, Restore all): each comes back in its own place with its subsections,
 * and a restored major brings back the added sections hidden with it, in their places, as they were.
 */
export function restoreSectionsBookEdit(tpl: EditTpl, book: BookSections, ids: string[]): BookSections & { restored: string[] } {
  const so = book.sectionOverrides;
  const was = so.hiddenCustoms || [];
  const full = withHiddenCustoms(book.customSections, was);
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
  const overrides = withRemovedUnder(withRemovedAfter({ ...so, hidden: res.hidden, numbers: res.numberOverrides }, res.removedAfter), res.removedUnder);
  const back = new Set(res.restored);
  const hide = new Map(was.filter((h) => !back.has(h.with)).map((h) => [h.section.id, h.with] as const));
  if (!was.length) return { customSections: nextFull, sectionOverrides: overrides, restored: res.restored };
  const split = splitHiddenCustoms(nextFull, hide);
  return { customSections: split.customSections, sectionOverrides: withHiddenList(overrides, split.hidden), restored: res.restored };
}

/**
 * The overrides on the page after a section edit: what the edit owns (hidden ids, numbers, the Restore
 * records and the hidden added sections) from the edit, everything else (titles, pages, landscape...) as it is now.
 */
export function withBookEditOverrides(prev: SectionOverrides, next: SectionOverrides): SectionOverrides {
  const out: SectionOverrides = { ...prev, hidden: next.hidden, numbers: next.numbers };
  for (const k of ['removedAfter', 'removedUnder', 'hiddenCustoms'] as const) {
    if (next[k]) (out as Record<string, unknown>)[k] = next[k];
    else delete out[k];
  }
  return out;
}
