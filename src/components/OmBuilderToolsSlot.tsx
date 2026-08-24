'use client';

import { useCallback, useMemo, type ReactNode } from 'react';
import { OmDocToolsBar } from './OmDocToolsBar';
import { buildSectionTextEntries } from './om-builder-section-entries';
import type { CustomSection } from './OmSectionInsert';
import type { FixedSection } from '@/lib/om-template';
import type { SectionOverrides } from '@/lib/om-section-overrides';

type Props = {
  fixed: FixedSection[];
  fields: Record<string, string>;
  customSections: Record<number, CustomSection[]>;
  sectionOverrides: SectionOverrides;
  sectionGroups: { major: number; subs: { key: string }[] }[];
  extraMajors: number[];
  setOpenMajors: React.Dispatch<React.SetStateAction<Record<number, boolean>>>;
  setOpenSubs: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
  children?: ReactNode;
};

/** Footer command bar: Document Search + Spell Check + Preview/PDF/Save. */
export function OmBuilderToolsSlot({
  fixed,
  fields,
  customSections,
  sectionOverrides,
  sectionGroups,
  extraMajors,
  setOpenMajors,
  setOpenSubs,
  children,
}: Props) {
  const entries = useMemo(
    () => buildSectionTextEntries({ fixed, fields, customSections, sectionOverrides }),
    [fixed, fields, customSections, sectionOverrides]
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

  const jump = useCallback(
    (key: string, major: number) => {
      setOpenMajors((prev) => ({ ...prev, [major]: true }));
      setOpenSubs((prev) => {
        const next = { ...prev };
        sectionGroups
          .filter((g) => g.major === major)
          .forEach((g) =>
            g.subs.forEach((s) => {
              next[s.key] = true;
            })
          );
        return next;
      });
      window.setTimeout(() => {
        document.getElementById('om-sec-' + key)?.scrollIntoView({
          behavior: 'smooth',
          block: 'center',
        });
      }, 100);
    },
    [sectionGroups, setOpenMajors, setOpenSubs]
  );

  return (
    <OmDocToolsBar entries={entries} onJump={jump} onExpandAll={expandAll}>
      {children}
    </OmDocToolsBar>
  );
}
