'use client';

import { useCallback, useMemo, type ReactNode } from 'react';
import { OmDocToolsBar } from './OmDocToolsBar';
import { OmNewDocumentButton } from './OmNewDocumentButton';
import { OmDownloadSnapshotButton } from './OmDownloadSnapshotButton';
import { OmSaveAsTemplateButton } from './OmSaveAsTemplateButton';
import { OmSaveCloseButton } from './OmSaveCloseButton';
import { buildSectionTextEntries } from './om-builder-section-entries';
import type { CustomSection } from './OmSectionInsert';
import type { FixedSection } from '@/lib/om-template';
import type { SectionOverrides } from '@/lib/om-section-overrides';
import { applySearchHighlight, type SectionSearchHit } from '@/lib/om-section-text';
import type { MediaMap } from '@/lib/om-media';
import type { OmCoverData, RevisionRow } from '@/lib/om-front-matter';

type Props = {
  fixed: FixedSection[];
  fields: Record<string, string>;
  customSections: Record<number, CustomSection[]>;
  sectionOverrides: SectionOverrides;
  sectionGroups: { major: number; subs: { key: string }[] }[];
  extraMajors: number[];
  mediaMap?: MediaMap;
  cover?: OmCoverData | null;
  revisionRows?: RevisionRow[];
  documentNumber?: string;
  setOpenMajors: React.Dispatch<React.SetStateAction<Record<number, boolean>>>;
  setOpenSubs: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
  children?: ReactNode;
};

export function OmBuilderToolsSlot({
  fixed,
  fields,
  customSections,
  sectionOverrides,
  sectionGroups,
  extraMajors,
  mediaMap,
  cover,
  revisionRows,
  documentNumber,
  setOpenMajors,
  setOpenSubs,
  children,
}: Props) {
  const parentHeadings = useMemo(() => {
    const map: Record<string, string> = {};
    const fixedNums = new Set(fixed.map(([, , num]) => num));
    sectionGroups.forEach((g) => {
      g.subs.forEach((s) => {
        if (/^\d+\.\d+/.test(s.key) && !fixedNums.has(s.key)) map[s.key] = s.key;
      });
    });
    return map;
  }, [fixed, sectionGroups]);

  const entries = useMemo(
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

  const expandAll = useCallback(() => {
    const majors: Record<number, boolean> = {};
    const subs: Record<string, boolean> = {};
    sectionGroups.forEach((g) => {
      majors[g.major] = true;
      g.subs.forEach((s) => {
        subs[s.key] = true;
      });
    });
    extraMajors.forEach((m) => {
      majors[m] = true;
    });
    setOpenMajors(majors);
    setOpenSubs((prev) => ({ ...prev, ...subs }));
  }, [sectionGroups, extraMajors, setOpenMajors, setOpenSubs]);

  const jumpToHit = useCallback(
    (hit: SectionSearchHit) => {
      setOpenMajors((prev) => ({ ...prev, [hit.major]: true }));
      setOpenSubs((prev) => {
        const next = { ...prev };
        sectionGroups
          .filter((g) => g.major === hit.major)
          .forEach((g) =>
            g.subs.forEach((s) => {
              next[s.key] = true;
            })
          );
        return next;
      });
      window.setTimeout(() => applySearchHighlight(hit), 140);
    },
    [sectionGroups, setOpenMajors, setOpenSubs]
  );

  const jumpSection = useCallback(
    (key: string, major: number) => {
      jumpToHit({
        key,
        major,
        sectionNum: '',
        title: '',
        level: 2,
        where: 'title',
        snippet: '',
        matchStart: 0,
        matchLength: 0,
      });
    },
    [jumpToHit]
  );

  return (
    <OmDocToolsBar
      entries={entries}
      onJump={jumpSection}
      onJumpHit={jumpToHit}
      onExpandAll={expandAll}
    >
      <OmNewDocumentButton />
      {children}
      <OmSaveAsTemplateButton
        documentNumber={documentNumber || ''}
        fields={fields}
        customSections={customSections}
        sectionOverrides={sectionOverrides}
        mediaMap={mediaMap}
      />
      <OmDownloadSnapshotButton />
      <OmSaveCloseButton />
    </OmDocToolsBar>
  );
}
