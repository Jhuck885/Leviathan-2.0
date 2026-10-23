// Search over the builder's sections, shared by the navigation pane and the document strip:
// the text entries to search, and going to a hit on the canvas.
import { useMemo } from 'react';
import { buildSectionTextEntries } from '@/components/om-builder-section-entries';
import type { CustomSection } from '@/components/OmSectionInsert';
import type { FixedSection } from '@/lib/om-template';
import type { SectionOverrides } from '@/lib/om-section-overrides';
import type { MediaMap } from '@/lib/om-media';
import type { OmCoverData, RevisionRow } from '@/lib/om-front-matter';
import { applySearchHighlight, type SectionSearchHit, type SectionTextEntry } from '@/lib/om-section-text';
import { openCanvasMajor } from '@/lib/om-xref-jump';

export type SectionGroups = { major: number; subs: { key: string }[] }[];

/** Parent headings (x.y groups with no template section of their own), keyed by number. */
export function searchParentHeadings(fixed: FixedSection[], sectionGroups: SectionGroups): Record<string, string> {
  const map: Record<string, string> = {};
  const fixedNums = new Set(fixed.map(([, , num]) => num));
  sectionGroups.forEach((g) =>
    g.subs.forEach((s) => {
      if (/^\d+\.\d+/.test(s.key) && !fixedNums.has(s.key)) map[s.key] = s.key;
    })
  );
  return map;
}

export type SectionSearchSource = {
  fixed: FixedSection[];
  fields: Record<string, string>;
  customSections: Record<number, CustomSection[]>;
  sectionOverrides: SectionOverrides;
  sectionGroups: SectionGroups;
  mediaMap?: MediaMap;
  cover?: OmCoverData | null;
  revisionRows?: RevisionRow[];
  documentNumber?: string;
};

/** The searchable text of every section in the book, rebuilt when the book changes. */
export function useSectionSearchEntries({
  fixed,
  fields,
  customSections,
  sectionOverrides,
  sectionGroups,
  mediaMap,
  cover,
  revisionRows,
  documentNumber,
}: SectionSearchSource): SectionTextEntry[] {
  const parentHeadings = useMemo(() => searchParentHeadings(fixed, sectionGroups), [fixed, sectionGroups]);
  return useMemo(
    () =>
      buildSectionTextEntries({
        fixed,
        fields,
        customSections,
        sectionOverrides,
        parentHeadings,
        mediaMap,
        cover,
        revisionRows,
        documentNumber,
      }),
    [fixed, fields, customSections, sectionOverrides, parentHeadings, mediaMap, cover, revisionRows, documentNumber]
  );
}

type SetOpen<K extends string | number> = React.Dispatch<React.SetStateAction<Record<K, boolean>>>;

/** Opens the hit's major (and its subsections) on the canvas, then highlights the match once it is shown. */
export function goToSearchHit(
  hit: SectionSearchHit,
  sectionGroups: SectionGroups,
  setOpenMajors: SetOpen<number>,
  setOpenSubs: SetOpen<string>
): void {
  openCanvasMajor(hit.major, sectionGroups, setOpenMajors, setOpenSubs);
  window.setTimeout(() => applySearchHighlight(hit), 140);
}
