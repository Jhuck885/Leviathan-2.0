'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { OmDocToolsBar } from './OmDocToolsBar';
import { TableMenu } from './TableMenu';
import { useExportWorkingCopy } from './OmDownloadSnapshotButton';
import { useCopyBook } from './OmCopyBookButton';
import { useSaveClose } from './OmSaveCloseButton';
import { startBlankOmSession } from '@/lib/om-start-blank';
import { EXPORT_WORKING_COPY_LABEL, EXPORT_WORKING_COPY_TITLE } from '@/lib/om-official-snapshot';
import { OM_BAR_BTN_BLACK, OM_BAR_BTN_NAVY, OM_BAR_BTN_SECONDARY } from '@/lib/om-command-btn';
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
  /** The builder's own actions (same handlers the loose buttons had). */
  onPreview?: () => void;
  onGeneratePdf?: () => void;
  pdfBusy?: boolean;
  onSaveDraft?: () => void;
  saveBusy?: boolean;
  draftStatus?: string;
};

type Status = { src: string; text: string; failed: boolean } | null;

/** The newest message from one source; a source that clears its message clears the line if it is showing. */
function useLatestStatus(src: string, text: string, failed: boolean, set: React.Dispatch<React.SetStateAction<Status>>) {
  useEffect(() => {
    if (text) set({ src, text, failed });
    else set((cur) => (cur?.src === src ? null : cur));
  }, [src, text, failed, set]);
}

/** Keeps a menu's left edge 8px right of the search group (from 768px up). */
const searchRight = () => (document.querySelector('[data-om-search-group]')?.getBoundingClientRect().right ?? 0) + 8;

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
  onPreview,
  onGeneratePdf,
  pdfBusy = false,
  onSaveDraft,
  saveBusy = false,
  draftStatus = '',
}: Props) {
  const copy = useCopyBook(documentNumber || '');
  const exportCopy = useExportWorkingCopy();
  const saveClose = useSaveClose();
  const [status, setStatus] = useState<Status>(null);
  useLatestStatus('draft', draftStatus, false, setStatus);
  useLatestStatus('copy', copy.msg, copy.failed, setStatus);
  useLatestStatus('export', exportCopy.msg, false, setStatus);
  useLatestStatus('close', saveClose.msg?.text || '', !!saveClose.msg?.failed, setStatus);
  const fileBusy = copy.busy || exportCopy.busy || saveClose.busy;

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
      <TableMenu
        label="File"
        bar={{ triggerClassName: OM_BAR_BTN_SECONDARY, busy: fileBusy, busyText: 'Working\u2026', minLeft: searchRight }}
        items={[
          { label: 'Copy to new number\u2026', onSelect: () => void copy.run(), disabled: copy.busy },
          { label: EXPORT_WORKING_COPY_LABEL, title: EXPORT_WORKING_COPY_TITLE, onSelect: exportCopy.run, disabled: exportCopy.busy },
          { kind: 'separator' },
          { label: 'Blank document\u2026', danger: true, onSelect: () => void startBlankOmSession() },
          { kind: 'separator' },
          { label: 'Save & close', onSelect: () => void saveClose.run(), disabled: saveClose.busy },
        ]}
      />
      <TableMenu
        label="Output"
        bar={{ triggerClassName: OM_BAR_BTN_NAVY, busy: pdfBusy, busyText: 'Generating\u2026', minLeft: searchRight }}
        items={[
          { label: 'Preview document', onSelect: () => onPreview?.(), disabled: pdfBusy },
          { label: 'Generate PDF', onSelect: () => onGeneratePdf?.(), disabled: pdfBusy },
        ]}
      />
      {/* One line, newest message. Phones: its own line above the buttons; from 768px: left of Save draft. */}
      <span
        aria-live="polite"
        title={status?.text || undefined}
        className={`${status ? 'block' : 'hidden'} order-first w-full md:order-none md:w-auto md:max-w-[260px] truncate text-[12px] ${
          status?.failed ? 'text-[#C41230]' : 'text-[#4A4A4A]'
        }`}
      >
        {status?.text}
      </span>
      <button type="button" onClick={() => onSaveDraft?.()} disabled={saveBusy} className={OM_BAR_BTN_BLACK}>
        {saveBusy ? 'Saving\u2026' : 'Save Draft'}
      </button>
    </OmDocToolsBar>
  );
}
