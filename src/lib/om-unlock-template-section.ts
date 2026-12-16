import type { CustomSection } from '@/components/OmSectionInsert';
import { builderEditState, changeLevelShownEdit, hideSectionsEdit, moveCustomEdit, zipBuilderEdit, type BuilderEdit } from './om-builder-edits';
import { customSubsections, levelChangeConfirmText } from './om-change-level';
import { forgetRemovedCustoms } from './om-restore-removed';
import { displayDensifiedFromState, type MajorHeadingInput } from './om-major-headings';
import type { MediaMap } from './om-media';
import { resolveSectionTitle, type SectionOverrides } from './om-section-overrides';
import type { SectionLevel } from './om-template';

export type UnlockInput = MajorHeadingInput & { fields: Record<string, string>; mediaMap: MediaMap };
export type Unlocked = {
  customSections: Record<number, CustomSection[]>;
  sectionOverrides: SectionOverrides;
  mediaMap: MediaMap;
};

/**
 * Make movable: a template section, with the template sections shown under it, becomes added sections with the
 * same titles, text, pictures, tables and numbers, so they move and change level like any added section. Each copy
 * names its template section (unlockedFrom). The template section is hidden but keeps its saved text, and while
 * its copy exists it still counts where print needs it: its parent heading stays, a copy of its text stays out of
 * print, references to it go to the copy, and Restore removed leaves it alone. Print is unchanged until a copy is
 * moved or edited. A major goes section by section, then its own row.
 */
export function unlockTemplateSection(
  input: UnlockInput,
  id: string,
  makeId: (id: string) => string
): Unlocked | { refused: string } {
  const { tpl, sectionOverrides: overrides } = input;
  const hidden = new Set(overrides.hidden || []);
  const at = tpl.fixed.findIndex(([fid]) => fid === id);
  if (at < 0) return { refused: 'it is not a template section.' };
  if (hidden.has(id)) {
    const done = Object.values(input.customSections).flat().some((s) => s.unlockedFrom === id);
    return { refused: done ? 'it is movable already.' : 'it is removed. Restore it first.' };
  }
  const prefix = tpl.fixed[at][2] + '.';
  if (tpl.fixed[at][1] === 1) {
    let cur: UnlockInput = input;
    for (const [fid, , num] of tpl.fixed.slice(at + 1)) {
      if (!num.startsWith(prefix) || (cur.sectionOverrides.hidden || []).includes(fid)) continue;
      const step = unlockTemplateSection(cur, fid, makeId);
      if (!('refused' in step)) cur = { ...cur, ...step };
    }
    return unlockRows(cur, [tpl.fixed[at]], makeId);
  }
  const rows = [tpl.fixed[at], ...tpl.fixed.slice(at + 1).filter(([fid, , num]) => num.startsWith(prefix) && !hidden.has(fid))];
  return unlockRows(input, rows, makeId);
}

/** ↑ ↓ or a level button on a section. */
export type SectionAction = { kind: 'move'; dir: -1 | 1 } | { kind: 'level'; level: SectionLevel };

/**
 * ↑ ↓ and the level buttons on a template section: it is made movable and the action is applied to its copy, as
 * one change. Null when the action changes nothing (↑ on the first section). With `print` (the book's print), it is
 * refused when making it movable alone would change print, or when the action would drop any heading from print:
 * nothing moves that wasn't asked for. `confirm` is the question a level change asks first, as on an added section.
 */
export function actOnTemplateSection(
  input: UnlockInput,
  id: string,
  action: SectionAction,
  makeId: (id: string) => string,
  print?: (state: Unlocked) => string
): (Unlocked & { confirm?: string }) | { refused: string } | null {
  const u = unlockTemplateSection(input, id, makeId);
  if ('refused' in u) return u;
  const copyId = makeId(id);
  const state = { tpl: input.tpl, customSections: u.customSections, sectionOverrides: u.sectionOverrides };
  const all = displayDensifiedFromState(state).customs;
  const copy = all.find((s) => s.id === copyId);
  if (!copy) return { refused: "it doesn't print, so there is nothing to move." };
  const kids = customSubsections(copy, all);
  let e: BuilderEdit | null;
  let confirm: string | undefined;
  if (action.kind === 'move') {
    e = moveCustomEdit(input.tpl.fixed, builderEditState(u.customSections, u.sectionOverrides), { id: copyId, dir: action.dir });
  } else {
    if (copy.level === action.level) return null;
    const major = Number(Object.entries(u.customSections).find(([, list]) => list.some((s) => s.id === copyId))?.[0]) || 0;
    const le = changeLevelShownEdit(state, { major, id: copyId, level: action.level });
    if (le && 'refused' in le) return le;
    e = le;
    if (le) confirm = levelChangeConfirmText(copy, action.level, kids.length, { level: le.placedLevel, num: le.placedNum });
  }
  if (!e) return null;
  const next: Unlocked = {
    customSections: zipBuilderEdit(u.customSections, e, input.tpl.fixed),
    mediaMap: u.mediaMap,
    // Where the user put it wins: a restore no longer takes it (or its subsections) back.
    sectionOverrides: forgetRemovedCustoms({ ...u.sectionOverrides, numbers: e.numbers, hidden: e.hidden }, [copyId, ...kids.map((s) => s.id)]),
  };
  if (print) {
    const base = print(input);
    if (print(u) !== base) return { refused: 'it holds parts only the template can place, like Safety Information.' };
    if (headingTitles(print(next)) !== headingTitles(base)) return { refused: 'another heading would drop out of print.' };
  }
  return { ...next, ...(confirm ? { confirm } : {}) };
}

/** The titles of every heading print shows, numbers left out, sorted: what a move may reorder but never lose. */
function headingTitles(html: string): string {
  return [...html.matchAll(/class="(?:om-major-heading|om-sub-heading)[^"]*"[^>]*>([\s\S]*?)<\/h[1-4]>/gi)]
    .map((m) => m[1].replace(/<[^>]+>/g, '').replace(/^\s*(?:Section\s+)?[\d.]+\s*/i, '').trim())
    .sort()
    .join('\n');
}

function unlockRows(input: UnlockInput, rows: UnlockInput['tpl']['fixed'], makeId: (id: string) => string): Unlocked | { refused: string } {
  const { tpl, fields, sectionOverrides: overrides } = input;
  // Stored order: the planners' numbering, where a Not-printed section still holds a number.
  const plain = displayDensifiedFromState({ ...input, notPrinted: new Set() });
  if (rows.some(([fid]) => !plain.numbers[fid])) return { refused: "it doesn't print, so there is nothing to move." };

  const idOf = new Map(rows.map(([fid]) => [fid, makeId(fid)]));
  const added: CustomSection[] = rows.map(([fid, , , title]) => {
    const num = plain.numbers[fid];
    return {
      id: idOf.get(fid) as string,
      sectionNum: num,
      title: resolveSectionTitle(fid, title, overrides),
      content: fields[fid] || '',
      level: Math.min(4, Math.max(1, num.split('.').length)) as SectionLevel,
      unlockedFrom: fid,
    };
  });
  const withNew: Record<number, CustomSection[]> = { ...plain.customSections };
  added.forEach((s) => {
    const major = parseInt(s.sectionNum, 10) || 0;
    withNew[major] = [...(withNew[major] || []), s];
  });
  const st = builderEditState(withNew, { numbers: plain.numbers, hidden: overrides.hidden });
  // A major's own row only: its sections are copies already, so nothing renumbers.
  const e: BuilderEdit =
    rows.length === 1 && rows[0][1] === 1
      ? { customs: st.customs, numbers: st.numbers, hidden: [...st.hidden, rows[0][0]], was: { numbers: st.numbers, hidden: st.hidden } }
      : hideSectionsEdit(tpl, st, rows.map(([fid]) => fid));

  // Pictures, tables and page settings go with the section; numbers stay, so a page entry saved by number moves too.
  const mediaMap: MediaMap = { ...input.mediaMap };
  const pages = { ...(overrides.pages || {}) };
  rows.forEach(([fid]) => {
    const to = idOf.get(fid) as string;
    if (mediaMap[fid]) mediaMap[to] = mediaMap[fid];
    delete mediaMap[fid];
    const key = pages[fid] ? fid : pages[plain.numbers[fid]] ? plain.numbers[fid] : '';
    if (key) {
      pages[to] = pages[key];
      delete pages[key];
    }
  });
  return {
    customSections: zipBuilderEdit(withNew, e, tpl.fixed),
    mediaMap,
    sectionOverrides: {
      ...overrides,
      hidden: e.hidden,
      numbers: e.numbers,
      pages,
      ...(overrides.landscape ? { landscape: overrides.landscape.map((l) => idOf.get(l) ?? l) } : {}),
    },
  };
}

/** Template sections made movable whose added copy is still in the book: hidden, but not removed. */
export function unlockedTemplateIds(customSections: Record<number, { unlockedFrom?: string }[]>): Set<string> {
  return new Set(Object.values(customSections).flat().flatMap((s) => (s.unlockedFrom ? [s.unlockedFrom] : [])));
}

/**
 * Deleting a made-movable copy: its text, title and pictures go back to its template section, so Restore removed
 * brings the section back as it was last.
 */
export function handBackUnlocked(
  copy: CustomSection,
  state: { fields: Record<string, string>; mediaMap: MediaMap; titles: Record<string, string> }
): { fields: Record<string, string>; mediaMap: MediaMap; titles: Record<string, string> } | null {
  const to = copy.unlockedFrom;
  if (!to) return null;
  const mediaMap: MediaMap = { ...state.mediaMap };
  if (mediaMap[copy.id]) mediaMap[to] = mediaMap[copy.id];
  delete mediaMap[copy.id];
  return {
    fields: { ...state.fields, [to]: copy.content },
    mediaMap,
    titles: { ...state.titles, [to]: copy.title },
  };
}

/**
 * Deleting a section removes every added section under it too. Each made-movable copy that went hands its text,
 * title and pictures back to its template section, so Restore removed brings the whole subtree back as it was last.
 */
export function handBackDeletedUnlocked(
  before: CustomSection[],
  after: CustomSection[],
  state: { fields: Record<string, string>; mediaMap: MediaMap; titles: Record<string, string> }
): { fields: Record<string, string>; mediaMap: MediaMap; titles: Record<string, string> } | null {
  const kept = new Set(after.map((s) => s.id));
  let next: typeof state | null = null;
  before.forEach((s) => {
    if (!s.unlockedFrom || kept.has(s.id)) return;
    next = handBackUnlocked(s, next || state) || next;
  });
  return next;
}
