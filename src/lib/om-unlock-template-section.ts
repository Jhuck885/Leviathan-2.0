import type { CustomSection } from '@/components/OmSectionInsert';
import { builderEditState, hideSectionsEdit, zipBuilderEdit } from './om-builder-edits';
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
