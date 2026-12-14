import type { CustomSection } from '@/components/OmSectionInsert';
import { builderEditState, hideSectionsEdit, zipBuilderEdit } from './om-builder-edits';
import { displayDensifiedFromState, notPrintedCustomIds, type MajorHeadingInput } from './om-major-headings';
import type { MediaMap } from './om-media';
import { normBody } from './om-print-repeats';
import { resolveSectionTitle, type SectionOverrides } from './om-section-overrides';
import type { SectionLevel } from './om-template';

export type UnlockInput = MajorHeadingInput & { fields: Record<string, string>; mediaMap: MediaMap };
export type Unlocked = {
  fields: Record<string, string>;
  customSections: Record<number, CustomSection[]>;
  sectionOverrides: SectionOverrides;
  mediaMap: MediaMap;
};

/**
 * Turns a template section (level 2 or deeper), with the template sections under it, into added sections with
 * the same titles, text, pictures, tables and numbers, so they can move and change level like any added
 * section. The template sections leave the book (their text stays saved, so Restore removed brings them back).
 * An added copy of one of them that print was leaving out as a repeat goes, since the new section replaces it.
 * Nothing shown changes. Null when the section can't be unlocked.
 */
export function unlockTemplateSection(input: UnlockInput, id: string, makeId: (id: string) => string): Unlocked | null {
  const { tpl, fields, sectionOverrides: overrides } = input;
  const hidden = new Set(overrides.hidden || []);
  const at = tpl.fixed.findIndex(([fid]) => fid === id);
  if (at < 0 || tpl.fixed[at][1] < 2 || hidden.has(id)) return null;
  const prefix = tpl.fixed[at][2] + '.';
  const rows = [tpl.fixed[at], ...tpl.fixed.slice(at + 1).filter(([fid, , num]) => num.startsWith(prefix) && !hidden.has(fid))];
  // Stored order: the planners' numbering, where a Not-printed section still holds a number.
  const plain = displayDensifiedFromState({ ...input, notPrinted: new Set() });
  if (rows.some(([fid]) => !plain.numbers[fid])) return null;

  const idOf = new Map(rows.map(([fid]) => [fid, makeId(fid)]));
  const added: CustomSection[] = rows.map(([fid, , , title]) => {
    const num = plain.numbers[fid];
    return {
      id: idOf.get(fid) as string,
      sectionNum: num,
      title: resolveSectionTitle(fid, title, overrides),
      content: fields[fid] || '',
      level: Math.min(4, Math.max(2, num.split('.').length)) as SectionLevel,
    };
  });
  const repeats = notPrintedCustomIds(input);
  const twins = new Set(
    Object.values(input.customSections).flat()
      .filter((s) => repeats.has(s.id))
      .filter((s) => rows.some(([fid], i) => normBody(s.content || '') === normBody(fields[fid] || '') && s.title.trim().toLowerCase() === added[i].title.trim().toLowerCase()))
      .map((s) => s.id)
  );

  const withNew: Record<number, CustomSection[]> = {};
  Object.entries(plain.customSections).forEach(([k, list]) => (withNew[Number(k)] = list.filter((s) => !twins.has(s.id))));
  added.forEach((s) => {
    const major = parseInt(s.sectionNum, 10) || 0;
    withNew[major] = [...(withNew[major] || []), s];
  });
  const st = builderEditState(withNew, { numbers: plain.numbers, hidden: overrides.hidden });
  const e = hideSectionsEdit(tpl, st, rows.map(([fid]) => fid));

  const mediaMap: MediaMap = { ...input.mediaMap };
  rows.forEach(([fid]) => {
    if (mediaMap[fid]) mediaMap[idOf.get(fid) as string] = mediaMap[fid];
    delete mediaMap[fid];
  });
  const pages = { ...(overrides.pages || {}) };
  rows.forEach(([fid]) => {
    if (pages[fid]) pages[idOf.get(fid) as string] = pages[fid];
    delete pages[fid];
  });
  // `{xref:id}` in any text points at the new section.
  let text = JSON.stringify({ fields, customSections: zipBuilderEdit(withNew, e, tpl.fixed), mediaMap });
  idOf.forEach((to, from) => (text = text.split(`{xref:${from}}`).join(`{xref:${to}}`)));
  const next = JSON.parse(text) as Pick<Unlocked, 'fields' | 'customSections' | 'mediaMap'>;
  return {
    ...next,
    sectionOverrides: {
      ...overrides,
      hidden: e.hidden,
      numbers: e.numbers,
      pages,
      ...(overrides.landscape ? { landscape: overrides.landscape.map((l) => idOf.get(l) ?? l) } : {}),
    },
  };
}
