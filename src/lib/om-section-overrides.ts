/**
 * Per-draft overrides on the preset template.
 *
 * Preset TOC (OFFICIAL_TOC / FIXED) stays the baseline.
 * Writers can:
 *   - rename any fixed section title
 *   - hide/delete any fixed subsection (removed from body + TOC)
 * Custom (+Add Section) sections remain fully editable as before.
 */

import type { FixedSection, TocEntry } from './om-template';

export type SectionOverrides = {
  /** field id → custom title (e.g. s1_1 → "Project Purpose") */
  titles: Record<string, string>;
  /** field ids removed from this draft (e.g. ['s4_6', 's4_7']) */
  hidden: string[];
};

export function emptySectionOverrides(): SectionOverrides {
  return { titles: {}, hidden: [] };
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
  const hidden = Array.isArray(o.hidden)
    ? o.hidden.map((x) => String(x)).filter(Boolean)
    : [];
  return { titles, hidden };
}

export function isHidden(id: string, overrides: SectionOverrides): boolean {
  return overrides.hidden.includes(id);
}

export function resolveSectionTitle(
  id: string,
  defaultTitle: string,
  overrides: SectionOverrides
): string {
  const t = (overrides.titles[id] || '').trim();
  return t || defaultTitle;
}

/** Map section number → fixed field id from template. */
export function numToFixedId(fixed: FixedSection[]): Record<string, string> {
  const m: Record<string, string> = {};
  fixed.forEach(([id, , num]) => {
    m[num] = id;
  });
  return m;
}

/**
 * Build the TOC from the preset, applying renames/hides, then append customs.
 * Page numbers stay as in the preset (X for packs); customs get X.
 */
export function buildEffectiveToc(
  officialToc: readonly TocEntry[],
  fixed: FixedSection[],
  overrides: SectionOverrides,
  customSections: Record<
    number,
    { sectionNum: string; title: string; level: 2 | 3 }[]
  >,
  isPackMajor: (m: number) => boolean
): TocEntry[] {
  const idByNum = numToFixedId(fixed);
  const out: TocEntry[] = [];
  let lastMajor = 0;

  const pushCustoms = (major: number) => {
    (customSections[major] || []).forEach((s) => {
      out.push({
        num: s.sectionNum,
        title: s.title,
        level: s.level === 3 ? 3 : 2,
        page: 0, // rendered as X when pack / unknown
      });
    });
  };

  for (const entry of officialToc) {
    const major = parseInt(entry.num.split('.')[0], 10);

    if (major !== lastMajor && lastMajor > 0) {
      pushCustoms(lastMajor);
    }

    const id = idByNum[entry.num];
    if (id && isHidden(id, overrides)) {
      lastMajor = major;
      continue;
    }

    // Parent-only TOC rows (e.g. 1.3 Safety Information) with no fixed body id:
    // keep unless every child under that prefix is hidden.
    if (!id && entry.level === 2) {
      const prefix = entry.num + '.';
      const childIds = fixed
        .filter(([, , num]) => num.startsWith(prefix))
        .map(([cid]) => cid);
      if (childIds.length && childIds.every((cid) => isHidden(cid, overrides))) {
        lastMajor = major;
        continue;
      }
    }

    const title = id
      ? resolveSectionTitle(id, entry.title, overrides)
      : entry.title;

    out.push({
      num: entry.num,
      title,
      level: entry.level,
      page: isPackMajor(major) ? 0 : entry.page,
    });
    lastMajor = major;
  }

  if (lastMajor > 0) pushCustoms(lastMajor);

  return out;
}

/** Fixed list with hidden removed and titles resolved — for body render. */
export function applyFixedOverrides(
  fixed: FixedSection[],
  overrides: SectionOverrides
): FixedSection[] {
  return fixed
    .filter(([id]) => !isHidden(id, overrides))
    .map(([id, level, num, title]) => [
      id,
      level,
      num,
      resolveSectionTitle(id, title, overrides),
    ]);
}
