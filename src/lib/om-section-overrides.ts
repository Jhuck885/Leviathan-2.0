

import { PARENT_HEADINGS, type FixedSection, type SectionLevel, type TocEntry } from './om-template';
import {
  compareSectionNums,
  parentOf,
  parentSlotId,
} from './om-section-numbering';
import { isSoloPage } from './om-custom-buckets';
import { normalizeSafetyLegend, type SafetyLegendOverrides } from './om-safety-legend';

export type SectionOverrides = {
  titles: Record<string, string>;
  hidden: string[];
  numbers: Record<string, string>;
  
  pages: Record<string, string>;
  
  omitToc?: boolean;
  /** Section 1.3 legend text/order changes; absent when the legend is stock. */
  safetyLegend?: SafetyLegendOverrides;
  /** Sections (and their subsections) printed on landscape pages; absent when every section is portrait. */
  landscape?: string[];
  /** Removed section id -> the row printed just before it when it was removed; absent when none. Editor-only (Restore removed). */
  removedAfter?: Record<string, string>;
  /** Removed section id -> custom section ids that sat under it when it was removed; absent when none. Editor-only (Restore removed). */
  removedUnder?: Record<string, string[]>;
  /** Deleted major's body id -> the added sections (and their text boxes) its Delete moved into the next chapter, with their places before and after (Restore puts them back); absent when none. Editor-only. */
  movedOnDelete?: Record<string, { items: { id: string; was: MovedPlace; now: MovedPlace; seq?: number }[] }>;
  /** Deleted major's body id -> the template ids its Delete took off the page (Restore brings back only these); absent when none. Editor-only. */
  removedWith?: Record<string, string[]>;
  /**
   * Deleted major's body id -> the numbering just before a Delete that moved sections (stored numbers, each custom
   * section's number and anchor, the lists that existed), so once the book is back to the same outline Restore
   * returns those exact stored numbers (a preset's gapped ones too); absent when none. Editor-only.
   */
  beforeDelete?: Record<string, NumberedBefore>;
};

/** The stored numbering before a Delete: see SectionOverrides.beforeDelete. */
export type NumberedBefore = { numbers: Record<string, string>; nums: Record<string, string>; anchors: Record<string, string>; lists: number[] };

/**
 * A section's or text box's place: the builder list it sits in, its level, number and anchor, and the ids it sat
 * after and before in that list (so it goes back between them even when others came and went since).
 */
export type MovedPlace = { bucket: number; index: number; level: SectionLevel; sectionNum: string; insertAfter?: string; after?: string; before?: string };

export function emptySectionOverrides(): SectionOverrides {
  return { titles: {}, hidden: [], numbers: {}, pages: {} };
}

/**
 * Manual TOC page override for an entry. Looked up by section id (like hidden),
 * with legacy fallback to shown number so older drafts still resolve after renumber.
 */
export function resolveTocPage(
  pages: Record<string, string> | undefined,
  entry: { id?: string; num: string }
): string {
  if (!pages) return '';
  if (entry.id) {
    const byId = (pages[entry.id] || '').trim();
    if (byId) return byId;
  }
  const byNum = (pages[entry.num] || '').trim();
  if (byNum) return byNum;
  const bare = String(entry.num).replace(/\.0$/, '');
  return (pages[bare] || pages[bare + '.0'] || '').trim();
}


export function normalizeSectionOverrides(raw: unknown): SectionOverrides {
  if (!raw || typeof raw !== 'object') return emptySectionOverrides();
  const o = raw as Record<string, unknown>;
  const titles: Record<string, string> = {};
  if (o.titles && typeof o.titles === 'object') {
    Object.entries(o.titles as Record<string, unknown>).forEach(([k, v]) => {
      if (typeof v === 'string' && v.trim()) titles[k] = v.trim();
    });
  }
  const numbers: Record<string, string> = {};
  if (o.numbers && typeof o.numbers === 'object') {
    Object.entries(o.numbers as Record<string, unknown>).forEach(([k, v]) => {
      if (typeof v === 'string' && v.trim()) numbers[k] = v.trim();
    });
  }
  const hidden = Array.isArray(o.hidden)
    ? o.hidden.map((x) => String(x)).filter(Boolean)
    : [];
  const pages: Record<string, string> = {};
  if (o.pages && typeof o.pages === 'object') {
    Object.entries(o.pages as Record<string, unknown>).forEach(([k, v]) => {
      const n = String(v ?? '').trim();
      if (k && /^\d+$/.test(n)) pages[k] = n;
    });
  }
  const out: SectionOverrides = { titles, hidden, numbers, pages, omitToc: o.omitToc === true };
  const safetyLegend = normalizeSafetyLegend(o.safetyLegend);
  if (safetyLegend) out.safetyLegend = safetyLegend;
  const landscape = Array.isArray(o.landscape) ? [...new Set(o.landscape.filter((x): x is string => typeof x === 'string' && !!x))] : [];
  if (landscape.length) out.landscape = landscape;
  if (o.removedAfter && typeof o.removedAfter === 'object' && !Array.isArray(o.removedAfter)) {
    const removedAfter: Record<string, string> = {};
    Object.entries(o.removedAfter as Record<string, unknown>).forEach(([k, v]) => {
      if (k && typeof v === 'string') removedAfter[k] = v;
    });
    if (Object.keys(removedAfter).length) out.removedAfter = removedAfter;
  }
  if (o.removedUnder && typeof o.removedUnder === 'object' && !Array.isArray(o.removedUnder)) {
    const removedUnder: Record<string, string[]> = {};
    Object.entries(o.removedUnder as Record<string, unknown>).forEach(([k, v]) => {
      if (!k || !Array.isArray(v)) return;
      const ids = [...new Set(v.filter((x): x is string => typeof x === 'string' && !!x))];
      if (ids.length) removedUnder[k] = ids;
    });
    if (Object.keys(removedUnder).length) out.removedUnder = removedUnder;
  }
  if (o.removedWith && typeof o.removedWith === 'object' && !Array.isArray(o.removedWith)) {
    const removedWith: Record<string, string[]> = {};
    Object.entries(o.removedWith as Record<string, unknown>).forEach(([k, v]) => {
      if (!/^s\d+$/.test(k) || !Array.isArray(v)) return;
      removedWith[k] = [...new Set(v.filter((x): x is string => typeof x === 'string' && !!x))];
    });
    if (Object.keys(removedWith).length) out.removedWith = removedWith;
  }
  if (o.beforeDelete && typeof o.beforeDelete === 'object' && !Array.isArray(o.beforeDelete)) {
    const strMap = (x: unknown): Record<string, string> | null => {
      if (!x || typeof x !== 'object' || Array.isArray(x)) return null;
      const m: Record<string, string> = {};
      for (const [k, v] of Object.entries(x as Record<string, unknown>)) if (typeof v === 'string') m[k] = v;
      return m;
    };
    const beforeDelete: Record<string, NumberedBefore> = {};
    Object.entries(o.beforeDelete as Record<string, unknown>).forEach(([k, v]) => {
      const r = v as Partial<Record<keyof NumberedBefore, unknown>> | null;
      if (!/^s\d+$/.test(k) || !r) return;
      const numbers = strMap(r.numbers);
      const nums = strMap(r.nums);
      const anchors = strMap(r.anchors);
      if (!numbers || !nums || !anchors || !Array.isArray(r.lists)) return;
      beforeDelete[k] = { numbers, nums, anchors, lists: r.lists.filter((n): n is number => Number.isInteger(n)) };
    });
    if (Object.keys(beforeDelete).length) out.beforeDelete = beforeDelete;
  }
  if (o.movedOnDelete && typeof o.movedOnDelete === 'object' && !Array.isArray(o.movedOnDelete)) {
    const place = (x: unknown): MovedPlace | null => {
      const p = x as Partial<MovedPlace> | null;
      if (!p || typeof p !== 'object' || typeof p.sectionNum !== 'string' || ![1, 2, 3, 4].includes(Number(p.level)) || !Number.isInteger(p.bucket)) return null;
      return {
        bucket: Number(p.bucket),
        index: Number.isInteger(p.index) ? Number(p.index) : 0,
        level: Number(p.level) as SectionLevel,
        sectionNum: p.sectionNum,
        ...(typeof p.insertAfter === 'string' ? { insertAfter: p.insertAfter } : {}),
        ...(typeof p.after === 'string' ? { after: p.after } : {}),
        ...(typeof p.before === 'string' ? { before: p.before } : {}),
      };
    };
    const movedOnDelete: NonNullable<SectionOverrides['movedOnDelete']> = {};
    Object.entries(o.movedOnDelete as Record<string, unknown>).forEach(([k, v]) => {
      const r = v as { items?: unknown } | null;
      if (!/^s\d+$/.test(k) || !r || !Array.isArray(r.items)) return;
      const items = r.items
        .map((it) => {
          const i = it as { id?: unknown; was?: unknown; now?: unknown; seq?: unknown } | null;
          const was = place(i?.was);
          const now = place(i?.now);
          if (!i || typeof i.id !== 'string' || !was || !now) return null;
          return { id: i.id, was, now, ...(Number.isInteger(i.seq) ? { seq: Number(i.seq) } : {}) };
        })
        .filter((x): x is { id: string; was: MovedPlace; now: MovedPlace; seq?: number } => !!x);
      if (items.length) movedOnDelete[k] = { items };
    });
    if (Object.keys(movedOnDelete).length) out.movedOnDelete = movedOnDelete;
  }
  return out;
}

/** True when the section is set to print on landscape pages (a parent heading by its slot or canvas key). */
export function isLandscape(id: string, overrides?: SectionOverrides | null): boolean {
  const list = overrides?.landscape;
  if (!Array.isArray(list) || !list.length) return false;
  if (list.includes(id)) return true;
  return id.startsWith('parent:') && list.includes('s' + id.slice(7).replace(/\./g, '_'));
}

/**
 * True when section `num` is a subsection (at any depth) of section `parentNum`: 5.12.1 of 5.12 and
 * of 5; never 5.10 of 5.1. A landscape section's scope is its subsections.
 */
export function isSubsectionNum(num: string, parentNum: string): boolean {
  return num.startsWith(parentNum + '.');
}

/**
 * Print numbers of the sections set to landscape. `numOf` gives a section's number (null when it is
 * not a section of this book); hidden sections never print, so they are left out.
 */
export function landscapeSectionNums(overrides: SectionOverrides | null | undefined, numOf: (id: string) => string | null): string[] {
  const out: string[] = [];
  (overrides?.landscape || []).forEach((id) => {
    if (isHidden(id, overrides || undefined)) return;
    const num = numOf(id);
    if (num) out.push(num);
  });
  return out;
}

/**
 * The landscape section a section prints landscape with, by number: the outermost section above
 * `num` in `landscapeNums` (5 for 5.12.1 when 5 is landscape; 5.1 is not above 5.10). null when none.
 */
export function landscapeParentNum(num: string, landscapeNums: string[]): string | null {
  let from: string | null = null;
  landscapeNums.forEach((p) => {
    if (isSubsectionNum(num, p) && (from === null || p.length < from.length)) from = p;
  });
  return from;
}

/** Turns landscape on or off for one section; the field is dropped when no section is landscape. */
export function withLandscape(overrides: SectionOverrides, id: string, on: boolean): SectionOverrides {
  const rest = (overrides.landscape || []).filter((x) => x !== id);
  const next = on ? [...rest, id] : rest;
  const out = { ...overrides };
  if (next.length) out.landscape = next;
  else delete out.landscape;
  return out;
}

export function isHidden(id: string, overrides?: SectionOverrides | null): boolean {
  const list = overrides?.hidden;
  if (!Array.isArray(list)) return false;
  return list.includes(id);
}

export function resolveSectionTitle(
  id: string,
  defaultTitle: string,
  overrides?: SectionOverrides | null
): string {
  const t = (overrides?.titles?.[id] || '').trim();
  return t || defaultTitle;
}

export function resolveSectionNum(
  id: string,
  templateNum: string,
  overrides?: SectionOverrides | null
): string {
  const n = (overrides?.numbers?.[id] || '').trim();
  return n || templateNum;
}

export function numToFixedId(fixed: FixedSection[]): Record<string, string> {
  const m: Record<string, string> = {};
  fixed.forEach(([id, , num]) => {
    m[num] = id;
  });
  return m;
}

/** Densified number for a subgroup/parent template key (leaf field or reserved parent). Same map TOC uses. */
export function resolveParentNum(
  templateNum: string,
  fixed: FixedSection[],
  overrides: SectionOverrides
): string {
  const slotted = (overrides.numbers?.[parentSlotId(templateNum)] || '').trim();
  const prefix = templateNum + '.';
  for (const [id, , tn] of fixed) {
    if (isHidden(id, overrides)) continue;
    if (tn !== templateNum && !tn.startsWith(prefix)) continue;
    const childDisp = resolveSectionNum(id, tn, overrides);
    if (tn.startsWith(prefix)) {
      const inferred = parentOf(childDisp);
      if (inferred) return inferred;
    }
    if (tn === templateNum) return childDisp;
  }
  if (slotted) return slotted;
  return templateNum;
}

function stripNumPrefix(num: string, title: string): string {
  const t = (title || '').trim();
  if (!t) return t;
  const re = new RegExp('^' + String(num).replace(/\./g, '\\.') + '[.\\s:\\-]+', 'i');
  const next = t.replace(re, '').trim();
  return next || t;
}

export function buildEffectiveToc(
  officialToc: readonly TocEntry[],
  fixed: FixedSection[],
  overrides: SectionOverrides,
  customSections: Record<
    number,
    { id?: string; sectionNum: string; title: string; level: SectionLevel; box?: boolean; page?: boolean }[]
  >,
  /** Template parent titles; when the stored fixed list is from another bundle, still label synthetic parents. */
  parentHeadings?: Record<string, string>
): TocEntry[] {
  const safe = normalizeSectionOverrides(overrides);

  type Row = TocEntry & { major: number; source: 'fixed' | 'custom' | 'parent'; id: string };
  const rows: Row[] = [];

  const fixedByTemplateNum = numToFixedId(fixed);
  const tocTitleByTemplateNum = new Map(officialToc.map((e) => [e.num, e.title]));
  // Body print uses applyFixedOverrides → resolveSectionTitle(id, fixedTitle).
  // TOC must use the same default for non-L1 fixed rows so titles match the heading
  // the reader lands on. L1 majors keep officialToc / majorTitles (applyFixedOverrides
  // uses majorTitles for L1). User renames still win via resolveSectionTitle.
  const fixedMetaById = new Map(
    fixed.map(([fid, level, , title]) => [fid, { level, title }]),
  );

  /** Title for a template parent num: caller map, then officialToc, then the shared FTX vocabulary. */
  const parentTitle = (templateParent: string): string => {
    const fromTpl = (parentHeadings?.[templateParent] || '').trim();
    if (fromTpl) return fromTpl;
    const fromToc = (tocTitleByTemplateNum.get(templateParent) || '').trim();
    if (fromToc) return fromToc;
    // Shared outline vocabulary (FTX/PS parent slots) — not a projectType branch.
    return (PARENT_HEADINGS[templateParent] || '').trim();
  };

  for (const entry of officialToc) {
    const id = fixedByTemplateNum[entry.num];

    if (id && isHidden(id, safe)) continue;

    if (!id) {
      // Outline fidelity: skip officialToc ghosts that are not in this fixed list.
      if (entry.level >= 3) continue;
      if (entry.level === 2) {
        const prefix = entry.num + '.';
        const childIds = fixed
          .filter(([, , num]) => num.startsWith(prefix))
          .map(([cid]) => cid);
        if (!childIds.length) continue;
        if (childIds.every((cid) => isHidden(cid, safe))) continue;
      }
    }

    const num = id
      ? resolveSectionNum(id, entry.num, safe)
      : resolveParentNum(entry.num, fixed, safe);
    const meta = id ? fixedMetaById.get(id) : undefined;
    const defaultTitle =
      meta && meta.level !== 1 ? meta.title : entry.title;
    const title = id ? resolveSectionTitle(id, defaultTitle, safe) : entry.title;
    const major = parseInt(num.split('.')[0], 10) || parseInt(entry.num.split('.')[0], 10);

    rows.push({
      num,
      title,
      level: entry.level,
      page: 0,
      major,
      source: id ? 'fixed' : 'parent',
      id: id || parentSlotId(entry.num),
    });
  }

  // Fixed sections not in officialToc (mismatched outline) still belong on the shared list.
  for (const [id, level, templateNum, title] of fixed) {
    if (isHidden(id, safe)) continue;
    const num = resolveSectionNum(id, templateNum, safe);
    if (rows.some((r) => r.id === id || r.num === num)) continue;
    const major = parseInt(num.split('.')[0], 10) || parseInt(templateNum.split('.')[0], 10);
    const lvl = (level === 1 || level === 3 || level === 4 ? level : 2) as SectionLevel;
    rows.push({
      num,
      title: resolveSectionTitle(id, title, safe),
      level: lvl,
      page: 0,
      major,
      source: 'fixed',
      id,
    });
  }

  // Synthetic parents for L3+ groups so TOC lists the same parents print emits.
  const seenParents = new Set(rows.filter((r) => r.source === 'parent').map((r) => r.num));
  for (const [id, , templateNum] of fixed) {
    if (isHidden(id, safe)) continue;
    const parts = templateNum.split('.');
    if (parts.length < 3) continue;
    const templateParent = parts.slice(0, 2).join('.');
    const displayParent = resolveParentNum(templateParent, fixed, safe);
    if (seenParents.has(displayParent) || rows.some((r) => r.num === displayParent)) continue;
    const prefix = templateParent + '.';
    const kids = fixed.filter(([, , n]) => n.startsWith(prefix));
    if (!kids.length || kids.every(([kidId]) => isHidden(kidId, safe))) continue;
    const title = parentTitle(templateParent) || displayParent;
    const major = parseInt(displayParent.split('.')[0], 10) || parseInt(templateParent.split('.')[0], 10);
    rows.push({
      num: displayParent,
      title,
      level: 2,
      page: 0,
      major,
      source: 'parent',
      id: parentSlotId(templateParent),
    });
    seenParents.add(displayParent);
  }

  Object.entries(customSections || {}).forEach(([majStr, list]) => {
    const major = parseInt(majStr, 10);
    // The number this bucket's major is shown as; with an earlier major hidden, template major 2 is shown as 1.
    const shownMajor = parseInt(resolveSectionNum('s' + major, String(major), safe), 10) || major;
    (list || []).forEach((s) => {
      if (s.box || s.page || isSoloPage(s)) return;
      const lvl: SectionLevel = s.level === 1 ? 1 : s.level === 3 ? 3 : s.level === 4 ? 4 : 2;
      // Sort a custom under the major of the number it is shown as, like the fixed rows.
      const maj = parseInt(String(s.sectionNum).split('.')[0], 10) || shownMajor;

      rows.push({
        num: s.sectionNum,
        title: stripNumPrefix(s.sectionNum, s.title || 'Untitled'),
        level: lvl,
        page: 0,
        major: maj,
        source: 'custom',
        id: s.id || `custom:${s.sectionNum}`,
      });
    });
  });

  rows.sort((a, b) => {
    if (a.major !== b.major) return a.major - b.major;
    const c = compareSectionNums(a.num, b.num);
    if (c !== 0) return c;
    const rank = (s: Row['source']) => (s === 'parent' ? 0 : s === 'fixed' ? 1 : 2);
    return rank(a.source) - rank(b.source);
  });

  const deduped: Row[] = [];
  for (const row of rows) {
    const prev = deduped.find((r) => r.num === row.num);
    if (prev) {
      if (row.source === 'custom' && row.title.trim()) prev.title = row.title;
      continue;
    }
    deduped.push(row);
  }

  const mapped = deduped.map(({ num, title, level, page, id }) => ({ num, title, level, page, id }));
  return mapped;
}

export function applyFixedOverrides(
  fixed: FixedSection[],
  overrides?: SectionOverrides | null
): FixedSection[] {
  const safe = normalizeSectionOverrides(overrides);
  return fixed
    .filter(([id]) => !isHidden(id, safe))
    .map(([id, level, num, title]) => [
      id,
      level,
      resolveSectionNum(id, num, safe),
      resolveSectionTitle(id, title, safe),
    ]);
}
