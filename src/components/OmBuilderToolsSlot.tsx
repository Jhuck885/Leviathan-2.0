'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { OmDocToolsBar, OM_DOC_PANEL_EVENT, toggleOmSpellCheck } from './OmDocToolsBar';
import { TableMenu } from './TableMenu';
import { OmNavPaneToggle } from './OmNavPane';
import { useNavPaneFlag } from '@/lib/om-nav-pane-state';
import { useExportWorkingCopy } from './OmDownloadSnapshotButton';
import { useCopyBook } from './OmCopyBookButton';
import { useSaveClose } from './OmSaveCloseButton';
import { startBlankOmSession } from '@/lib/om-start-blank';
import { EXPORT_WORKING_COPY_LABEL, EXPORT_WORKING_COPY_TITLE } from '@/lib/om-official-snapshot';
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
  /** The Client field, shown in the strip next to the number. */
  docName?: string;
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

const STRIP = 'om-doc-strip';
const stripBottom = () => document.getElementById(STRIP)?.getBoundingClientRect().bottom ?? 0;
const isMac = () => typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

/** The strip sticks under the app header at its measured height (--appnav-h). */
function useAppNavHeight() {
  useEffect(() => {
    const header = document.querySelector('header');
    if (!header) return;
    const set = () => document.documentElement.style.setProperty('--appnav-h', `${header.getBoundingClientRect().height}px`);
    set();
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(set);
    ro?.observe(header);
    return () => ro?.disconnect();
  }, []);
}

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
  docName = '',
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
  const [latest, setStatus] = useState<Status>(null);
  useLatestStatus('draft', draftStatus, false, setStatus);
  useLatestStatus('copy', copy.msg, copy.failed, setStatus);
  useLatestStatus('export', exportCopy.msg, false, setStatus);
  useLatestStatus('close', saveClose.msg?.text || '', !!saveClose.msg?.failed, setStatus);
  // Busy: the File button shows a spinner and the running action's label goes to the status line
  // (Save draft and AutoSave only show in the status line and never lock the menu).
  const busyText = copy.busy ? 'Copying\u2026' : exportCopy.busy ? 'Exporting\u2026' : pdfBusy ? 'Generating PDF\u2026' : saveClose.busy ? 'Saving & closing\u2026' : undefined;
  const status: Status = busyText ? { src: 'busy', text: busyText, failed: false } : latest;
  useAppNavHeight();
  const navPane = useNavPaneFlag();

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

  const [spellOpen, setSpellOpen] = useState(false);
  useEffect(() => {
    const on = (e: Event) => setSpellOpen((e as CustomEvent).detail === 'spell');
    window.addEventListener(OM_DOC_PANEL_EVENT, on);
    return () => window.removeEventListener(OM_DOC_PANEL_EVENT, on);
  }, []);
  const statusColor = status?.failed ? 'text-[#C41230]' : 'text-[#4A4A4A]';
  return (
    <div
      id={STRIP}
      className="om-doc-strip sticky z-40 bg-white border-b border-gray-200 print:hidden"
      style={{ top: 'var(--appnav-h, 0px)' }}
    >
      <div className="relative mx-auto flex h-11 md:h-10 items-center gap-3 px-2 md:px-3">
        {navPane ? <OmNavPaneToggle /> : null}
        <TableMenu
          label="File"
          bar={{
            triggerClassName:
              'h-11 md:h-8 px-2.5 rounded text-[14px] font-medium text-[#1C1C1C] bg-transparent hover:bg-[#EEF4FA] aria-expanded:bg-[#EEF4FA] aria-disabled:opacity-60 aria-disabled:cursor-default aria-disabled:hover:bg-transparent shrink-0 whitespace-nowrap',
            busy: !!busyText,
            below: stripBottom,
          }}
          items={[
            { label: 'Save draft', hint: isMac() ? '\u2318S' : 'Ctrl+S', onSelect: () => onSaveDraft?.(), disabled: saveBusy },
            { label: 'Save & close', onSelect: () => void saveClose.run(), disabled: saveClose.busy },
            { kind: 'separator' },
            { label: 'Preview document', onSelect: () => onPreview?.() },
            { label: 'Generate PDF', onSelect: () => onGeneratePdf?.(), disabled: pdfBusy },
            { kind: 'separator' },
            { kind: 'check', label: 'Spell check', checked: spellOpen, onSelect: toggleOmSpellCheck },
            { kind: 'separator' },
            { label: 'Copy to new number\u2026', onSelect: () => void copy.run(), disabled: copy.busy },
            { label: EXPORT_WORKING_COPY_LABEL, title: EXPORT_WORKING_COPY_TITLE, onSelect: exportCopy.run, disabled: exportCopy.busy },
            { kind: 'separator' },
            { label: 'Blank document\u2026', danger: true, onSelect: () => void startBlankOmSession() },
          ]}
        />
        <span className="min-w-0 md:overflow-hidden flex items-baseline gap-2 text-[13px] text-[#4A4A4A]">
          {docName ? (
            <span className="truncate hidden md:inline" title={docName}>
              {docName}
            </span>
          ) : null}
          <span className="font-mono whitespace-nowrap shrink-0 md:shrink md:min-w-0 md:truncate">{documentNumber}</span>
        </span>
        <span className="flex-1" />
        <OmDocToolsBar entries={entries} onJump={jumpSection} onJumpHit={jumpToHit} onExpandAll={expandAll} />
        <span
          aria-live="polite"
          title={status?.text || undefined}
          className={`hidden md:inline min-w-0 md:max-w-[360px] truncate text-right text-[12px] ${statusColor}`}
        >
          {status?.text}
        </span>
      </div>
      {/* Phones: the status gets its own line under the strip, up to 2 lines. When empty it is visually
          collapsed (sr-only) but stays in the accessibility tree, so the next busy text is announced. */}
      <div
        aria-live="polite"
        className={`md:hidden bg-white px-3 text-[12px] leading-4 ${statusColor} ${status?.text ? 'py-1 line-clamp-2' : 'sr-only'}`}
      >
        {status?.text}
      </div>
    </div>
  );
}
