import type { CustomSection } from '@/components/OmSectionInsert';
import { addCustomEdit, builderEditState, deleteCustomEdit, hideSectionsEdit, zipBuilderEdit } from './om-builder-edits';
import { displayDensifiedFromState, type MajorHeadingInput } from './om-major-headings';
import type { MediaMap } from './om-media';
import {
  recordRemoved,
  recordRemovedCopy,
  recordRemovedUnder,
  restoredEdit,
  restoreRemoved,
  withRemovedAfter,
  withRemovedUnder,
} from './om-restore-removed';
import { resolveSectionTitle, type SectionOverrides } from './om-section-overrides';
import type { SectionLevel } from './om-template';

export type UnlockInput = MajorHeadingInput & { fields: Record<string, string>; mediaMap: MediaMap };
export type Unlocked = {
  customSections: Record<number, CustomSection[]>;
  sectionOverrides: SectionOverrides;
  mediaMap: MediaMap;
};

/**
 * Make movable: a template section (level 2 or deeper), with the template sections shown under it, becomes
 * added sections with the same titles, text, pictures, tables and numbers, so they move and change level like
 * any added section. Each copy names its template section (unlockedFrom). The template section is hidden but
 * keeps its saved text, and while its copy exists it still counts where print needs it: its parent heading
 * stays, a copy of its text stays out of print, references to it go to the copy, and Restore removed leaves it
 * alone. Print is unchanged until a copy is moved or edited.
 */
export function unlockTemplateSection(
  input: UnlockInput,
  id: string,
  makeId: (id: string) => string
): Unlocked | { refused: string } {
  const { tpl, fields, sectionOverrides: overrides } = input;
  const hidden = new Set(overrides.hidden || []);
  const at = tpl.fixed.findIndex(([fid]) => fid === id);
  if (at < 0) return { refused: 'it is not a template section.' };
  if (tpl.fixed[at][1] < 2) return { refused: 'a level-1 section keeps its place.' };
  if (hidden.has(id)) {
    const done = Object.values(input.customSections).flat().some((s) => s.unlockedFrom === id);
    return { refused: done ? 'it is movable already.' : 'it is removed. Restore it first.' };
  }
  const prefix = tpl.fixed[at][2] + '.';
  const rows = [tpl.fixed[at], ...tpl.fixed.slice(at + 1).filter(([fid, , num]) => num.startsWith(prefix) && !hidden.has(fid))];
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
      level: Math.min(4, Math.max(2, num.split('.').length)) as SectionLevel,
      unlockedFrom: fid,
    };
  });
  const withNew: Record<number, CustomSection[]> = { ...plain.customSections };
  added.forEach((s) => {
    const major = parseInt(s.sectionNum, 10) || 0;
    withNew[major] = [...(withNew[major] || []), s];
  });
  const st = builderEditState(withNew, { numbers: plain.numbers, hidden: overrides.hidden });
  const e = hideSectionsEdit(tpl, st, rows.map(([fid]) => fid));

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

export function unlockConfirmText(title: string): string {
  return `Make "${title}" movable? It and the template sections under it become added sections you can move and change level. Nothing in print changes until you move one.`;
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

/** What a delete or a restore changes in the book: the added sections, the overrides, the text and the pictures. */
export type BookEdit = Unlocked & { fields: Record<string, string> };

/**
 * Deleting an added section. A made-movable copy is a template Delete of its row: the row, its parent heading
 * and the sections under it are recorded so Restore removed puts everything back where it was, and the copy's
 * text, title and pictures go back to its template section.
 */
export function deleteCustomSection(input: UnlockInput, major: number, id: string): BookEdit {
  const { tpl, fields, mediaMap, sectionOverrides: overrides } = input;
  const st = builderEditState(input.customSections, { numbers: overrides.numbers, hidden: overrides.hidden });
  const e = deleteCustomEdit(tpl.fixed, st, { major, id, parentTitles: tpl.parentHeadings });
  const all = Object.values(input.customSections).flat();
  const copy = all.find((c) => c.id === id);
  const back = handBackDeletedUnlocked(all, e.customs, { fields, mediaMap, titles: overrides.titles });
  const next: SectionOverrides = { ...overrides, numbers: e.numbers, hidden: e.hidden, ...(back ? { titles: back.titles } : {}) };
  if (copy?.unlockedFrom) {
    const layout = { fixed: tpl.fixed, customs: st.customs, numberOverrides: st.numbers, parentTitles: tpl.parentHeadings };
    const after = { customs: e.customs, numberOverrides: e.numbers };
    const removedAfter = recordRemovedCopy(layout, st.hidden, copy, recordRemoved(layout, st.hidden, e.hidden, overrides.removedAfter, after));
    const removedUnder = recordRemovedUnder(layout, st.hidden, e.hidden, overrides.removedUnder, after);
    return {
      customSections: zipBuilderEdit(input.customSections, e, tpl.fixed),
      fields: back?.fields ?? fields,
      mediaMap: back?.mediaMap ?? mediaMap,
      sectionOverrides: withRemovedUnder(withRemovedAfter(next, removedAfter), removedUnder),
    };
  }
  return { customSections: zipBuilderEdit(input.customSections, e, tpl.fixed), fields: back?.fields ?? fields, mediaMap: back?.mediaMap ?? mediaMap, sectionOverrides: next };
}

/** The live copy of the nearest template section above `id`, when that section was made movable. */
function copyParentOf(tpl: UnlockInput['tpl'], customs: CustomSection[], id: string): CustomSection | undefined {
  const num = tpl.fixed.find(([fid]) => fid === id)?.[2];
  if (!num) return undefined;
  const parts = num.split('.');
  for (let n = parts.length - 1; n >= 2; n--) {
    const above = tpl.fixed.find(([, , fnum]) => fnum === parts.slice(0, n).join('.'));
    const copy = above && customs.find((c) => c.unlockedFrom === above[0]);
    if (copy) return copy;
  }
  return undefined;
}

/**
 * The stored number of the row recorded before `id` when it is under the parent copy: an added section, or the
 * copy of a template row made movable since. Walks past rows that are still removed; none found means first.
 */
function anchorUnder(customs: CustomSection[], overrides: SectionOverrides, id: string, parentNum: string): string | undefined {
  const hidden = new Set(overrides.hidden || []);
  const seen = new Set<string>([id]);
  let at = overrides.removedAfter?.[id];
  while (at && !seen.has(at)) {
    seen.add(at);
    const prev = at;
    const live = customs.find((c) => c.id === prev || c.unlockedFrom === prev);
    if (live) return live.sectionNum.startsWith(parentNum + '.') ? live.sectionNum : undefined;
    if (!hidden.has(prev)) return undefined;
    at = overrides.removedAfter?.[prev];
  }
  return undefined;
}

/**
 * A removed template row whose parent is a live made-movable copy cannot sit under that copy as a template row.
 * It comes back as an added copy right after the row recorded before it (or first under its parent), with its
 * text, title and pictures from the template section; the template row stays hidden behind it.
 */
function restoreUnderCopy(input: UnlockInput, id: string, makeId: (id: string) => string): BookEdit | null {
  const { tpl, sectionOverrides: overrides } = input;
  const row = tpl.fixed.find(([fid]) => fid === id);
  const customs = Object.values(input.customSections).flat();
  const parent = copyParentOf(tpl, customs, id);
  if (!row || !parent) return null;
  // Stored numbers, where a Not-printed section still holds its number: the row recorded before may be one.
  const parentNum = parent.sectionNum;
  const contextNum = anchorUnder(customs, overrides, id, parentNum) ?? parentNum;
  const st = builderEditState(input.customSections, { numbers: overrides.numbers, hidden: overrides.hidden });
  const e = addCustomEdit(tpl.fixed, st, {
    major: parseInt(contextNum, 10) || 0,
    contextNum,
    level: row[1] as SectionLevel,
    title: resolveSectionTitle(id, row[3], overrides),
    content: input.fields[id] || '',
  });
  if ('refused' in e) return null;
  const known = new Set(customs.map((c) => c.id));
  const made = e.customs.find((c) => !known.has(c.id));
  if (!made) return null;
  const copyId = makeId(id);
  const mediaMap: MediaMap = { ...input.mediaMap };
  if (mediaMap[id]) mediaMap[copyId] = mediaMap[id];
  delete mediaMap[id];
  const withCopy = { ...e, customs: e.customs.map((c) => (c === made ? { ...made, id: copyId, unlockedFrom: id } : c)) };
  return {
    customSections: zipBuilderEdit(input.customSections, withCopy, tpl.fixed),
    fields: input.fields,
    mediaMap,
    sectionOverrides: { ...overrides, numbers: e.numbers },
  };
}

/**
 * Restore removed: each removed template row goes back to its own place. A row whose parent is a made-movable copy
 * comes back as a copy under it; the rest come back as template rows.
 */
export function restoreSections(input: UnlockInput, ids: string[], makeId: (id: string) => string): BookEdit & { restored: string[] } {
  const { tpl } = input;
  let book: UnlockInput = input;
  const restored: string[] = [];
  ids.forEach((id) => {
    if (!(book.sectionOverrides.hidden || []).includes(id)) return;
    const next = restoreUnderCopy(book, id, makeId);
    if (!next) return;
    book = { ...book, ...next };
    restored.push(id);
  });
  const rest = ids.filter((id) => !restored.includes(id));
  const o = book.sectionOverrides;
  const res = restoreRemoved(
    { fixed: tpl.fixed, customs: Object.values(book.customSections).flat(), numberOverrides: o.numbers || {}, parentTitles: tpl.parentHeadings },
    o.hidden,
    rest,
    o.removedAfter,
    o.removedUnder
  );
  const e = restoredEdit({ numbers: o.numbers || {}, hidden: o.hidden }, res);
  return {
    customSections: zipBuilderEdit(book.customSections, e, tpl.fixed),
    fields: book.fields,
    mediaMap: book.mediaMap,
    sectionOverrides: withRemovedUnder(withRemovedAfter({ ...o, hidden: res.hidden, numbers: res.numberOverrides }, res.removedAfter), res.removedUnder),
    restored: [...restored, ...res.restored],
  };
}
