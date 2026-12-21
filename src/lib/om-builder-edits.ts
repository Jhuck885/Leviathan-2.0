import type { CustomSection } from '@/components/OmSectionInsert';
import type { FixedSection, SectionLevel } from './om-template';
import { changeCustomLevel, customSubsections } from './om-change-level';
import { zipCustomSections } from './om-custom-buckets';
import { idsForSectionHide, mergeHidden } from './om-hide-sections';
import { displayDensifiedFromState, notPrintedCustomIds, type DisplayDensified, type MajorHeadingInput } from './om-major-headings';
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
 * Plans run on stored order, where a Not-printed section still holds a number; the canvas skips it. `plain` is
 * that planning view, `view` what the canvas shows (state.notPrinted, or the book's text, say which sections skip).
 */
function planViews(state: MajorHeadingInput): { plain: DisplayDensified; view: DisplayDensified } {
  return { plain: displayDensifiedFromState({ ...state, notPrinted: new Set() }), view: displayDensifiedFromState(state) };
}

const numberOf = (d: DisplayDensified, id: string): string | undefined =>
  d.customs.find((s) => s.id === id)?.sectionNum ?? d.numbers[id];

/** The planner's number for the section the canvas shows as `num`. */
function plannerNum(num: string, plain: DisplayDensified, view: DisplayDensified): string {
  const id =
    view.customs.find((s) => !view.unnumbered.has(s.id) && s.sectionNum === num)?.id ??
    Object.keys(view.numbers).find((k) => view.numbers[k] === num);
  return (id && numberOf(plain, id)) || num;
}

/**
 * Add a custom section in the numbering the canvas and nav show: "after X" means after X in nav order.
 * Plans on the renumbered copy, then the edit writes the reflowed numbers back like every insert.
 */
export function addCustomShownEdit(
  state: MajorHeadingInput,
  opts: { major: number; contextNum: string; level: SectionLevel; title: string; content?: string }
): BuilderEdit | { refused: string } {
  const { plain, view } = planViews(state);
  const st = builderEditState(plain.customSections, { numbers: plain.numbers, hidden: state.sectionOverrides.hidden });
  return addCustomEdit(state.tpl.fixed, st, { ...opts, contextNum: plannerNum(opts.contextNum, plain, view) });
}

/** A level-change edit, including the level and number actually placed (may be capped). */
export type LevelBuilderEdit = BuilderEdit & { placedLevel: SectionLevel; placedNum: string };

/** Change a custom section's level. */
export function changeLevelEdit(
  fixed: FixedSection[],
  st: BuilderEditState,
  opts: { major: number; id: string; level: SectionLevel }
): LevelBuilderEdit | { refused: string } | null {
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
  // A no-op (same level, or anything without a real placement) must not yield
  // placedLevel/placedNum that would confirm as "Level undefined" / "It becomes .".
  if (!result.placedLevel || !result.placedNum) return null;
  return {
    ...edit(st, result.customs, result.numberOverrides),
    placedLevel: result.placedLevel,
    placedNum: result.placedNum,
  };
}

/**
 * Change a custom section's level in the numbering the canvas and nav show: "under the section above"
 * means above in nav order. Plans on the renumbered copy, like addCustomShownEdit, so stored numbers
 * with gaps (the RO template saves 9, 11, 13) can't send the section to the wrong chapter. The placed
 * number is the one the canvas shows after the edit.
 */
export function changeLevelShownEdit(
  state: MajorHeadingInput,
  opts: { major: number; id: string; level: SectionLevel }
): LevelBuilderEdit | { refused: string } | null {
  const { plain } = planViews(state);
  const st = builderEditState(plain.customSections, { numbers: plain.numbers, hidden: state.sectionOverrides.hidden });
  const e = changeLevelEdit(state.tpl.fixed, st, opts);
  if (!e || 'refused' in e) return e;
  const after = displayDensifiedFromState({
    ...state,
    customSections: zipBuilderEdit(state.customSections, e, state.tpl.fixed),
    sectionOverrides: { ...state.sectionOverrides, numbers: e.numbers, hidden: e.hidden },
    notPrinted: notPrintedCustomIds(state),
  });
  return after.unnumbered.has(opts.id) ? e : { ...e, placedNum: numberOf(after, opts.id) || e.placedNum };
}

/**
 * Delete a custom section (not a page). Deleting a made-movable copy is a template Delete of its row: only that
 * row goes. The copies under it go back to being template sections (shown, at the numbers they had) under the
 * parent heading, and the sections the user added stay.
 */
export function deleteCustomEdit(
  fixed: FixedSection[],
  st: BuilderEditState,
  opts: { major: number; id: string; parentTitles?: Record<string, string> }
): BuilderEdit {
  const target = st.customs.find((s) => s.id === opts.id);
  if (target?.unlockedFrom) {
    const back = customSubsections(target, st.customs).filter(
      (c) => c.unlockedFrom && fixed.find(([id]) => id === c.unlockedFrom)?.[1] === c.level
    );
    const gone = new Set([target.id, ...back.map((c) => c.id)]);
    const shown = new Set(back.map((c) => c.unlockedFrom));
    const numbers = { ...st.numbers, ...Object.fromEntries(back.map((c) => [c.unlockedFrom as string, c.sectionNum])) };
    const hidden = st.hidden.filter((id) => !shown.has(id));
    const flowed = reflowSectionNumbers(fixed, st.customs.filter((s) => !gone.has(s.id)), numbers, hidden, opts.parentTitles);
    return edit(st, flowed.customs, flowed.numberOverrides, hidden);
  }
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
