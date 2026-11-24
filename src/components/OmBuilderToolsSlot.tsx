'use client';

import { useCallback, useContext, useEffect, useState } from 'react';
import { OmDocToolsBar, OM_DOC_PANEL_EVENT, toggleOmSpellCheck } from './OmDocToolsBar';
import { TableMenu, type TableMenuItem } from './TableMenu';
import { OmNavPaneToggle } from './OmNavPane';
import { useNavPaneFlag } from '@/lib/om-nav-pane-state';
import { useExportWorkingCopy } from './OmDownloadSnapshotButton';
import { useCopyBook } from './OmCopyBookButton';
import { useSaveClose } from './OmSaveCloseButton';
import { startBlankOmSession } from '@/lib/om-start-blank';
import { EXPORT_WORKING_COPY_LABEL, EXPORT_WORKING_COPY_TITLE } from '@/lib/om-official-snapshot';
import { goToSearchHit, useSectionSearchEntries } from '@/lib/om-section-search';
import { masterDisplayTitle, uiDocNumber } from '@/lib/om-unnumbered';
import { bookRole } from '@/lib/om-book-role';
import { isOwner } from '@/lib/owner';
import { SessionEmailContext } from '@/lib/session-email-context';
import { ManualStatusBadge, type BadgeKind } from './ManualStatusBadge';
import { PublishMasterControls } from './PublishMasterControls';
import { SaveCopyAsMasterDialog } from './SaveCopyAsMasterDialog';
import { MASTER_DIVISIONS, type MasterDivision } from '@/lib/om-master-link';
import type { SaveTone } from '@/lib/om-save-status-tone';
import type { SaveChipView } from '@/lib/om-save-state';
import { OmSaveStateChip } from './OmSaveStateChip';
import { splitRevisionTail } from '@/lib/om-doc-number-tail';
import type { CustomSection } from './OmSectionInsert';
import type { FixedSection } from '@/lib/om-template';
import type { SectionOverrides } from '@/lib/om-section-overrides';
import type { SectionSearchHit } from '@/lib/om-section-text';
import type { MediaMap } from '@/lib/om-media';
import type { OmCoverData, RevisionRow } from '@/lib/om-front-matter';
import { OM_BODY_TYPO, type OmBodySizePx } from '@/lib/om-body-typo';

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
  /** Save status colour: green 2 s (then a 300 ms fade) after a confirmed save, red after a failed one. */
  draftTone?: SaveTone;
  /** A save refusal that must be read in full (superseded revision); shown under the strip, wrapping. */
  draftAlert?: string;
  /** The save-state chip (Saved · time / Unsaved changes / Saving… / Not saved), right of the number. */
  saveChip?: SaveChipView;
  onRetrySave?: () => void;
  /** A read-only revision: the menu's saving and blanking actions are off. */
  readOnly?: boolean;
  /** Ctx for Working/Master badge and Publish controls. */
  docCtx?: { manualStatus?: unknown; masterName?: unknown; projectType?: unknown; workingOf?: unknown; documentNumber?: string };
  /** True when the builder has unsaved edits (disables Publish). */
  dirty?: boolean;
  savedAt?: () => string;
  onOpenedWorking?: (workingNumber: string) => void;
  onPublished?: (masterNumber: string) => void;
  /** Current book body text size (px). */
  bodyFontSize?: number;
  /** Apply a new body text size for the whole book. */
  onBodyFontSizeChange?: (px: OmBodySizePx) => void;
};

type Status = { src: string; text: string; failed: boolean } | null;

/**
 * Status-line class for the save tone. Green and red come on at once (so the text is full #1B7A43
 * for the whole 2 s); only the way back to the normal colour fades, over 300 ms (instant with
 * reduced motion). Kept in this file (a Tailwind content path) so its classes are generated.
 */
export function saveToneClass(tone: SaveTone, normal: string): string {
  if (tone === 'ok') return 'text-success transition-none';
  if (tone === 'error') return 'text-[#C41230] transition-none';
  return `${normal} transition-colors duration-300 motion-reduce:transition-none`;
}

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

/**
 * The strip sticks under the app header at its measured height (--appnav-h). On phones the app
 * header scrolls away (it is not sticky there), so the strip sticks to the top on its own.
 */
function useAppNavHeight() {
  useEffect(() => {
    const header = document.querySelector('header');
    if (!header) return;
    const set = () => {
      const sticky = getComputedStyle(header).position === 'sticky';
      document.documentElement.style.setProperty('--appnav-h', sticky ? `${header.getBoundingClientRect().height}px` : '0px');
    };
    set();
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(set);
    ro?.observe(header);
    window.addEventListener('resize', set);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', set);
    };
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
  draftTone = null,
  draftAlert = '',
  saveChip,
  onRetrySave,
  readOnly = false,
  docCtx,
  dirty = false,
  savedAt = () => '',
  onOpenedWorking,
  onPublished,
  bodyFontSize = OM_BODY_TYPO.bodyPx,
  onBodyFontSizeChange,
}: Props) {
  const email = useContext(SessionEmailContext);
  const [badgeKind, setBadgeKind] = useState<BadgeKind | null>(null);
  const [saveCopyOpen, setSaveCopyOpen] = useState(false);
  const [saveCopyToast, setSaveCopyToast] = useState('');
  useEffect(() => {
    if (!saveCopyToast) return;
    const t = window.setTimeout(() => setSaveCopyToast(''), 2500);
    return () => window.clearTimeout(t);
  }, [saveCopyToast]);
  const owner = isOwner(email);
  const role = documentNumber && docCtx ? bookRole(documentNumber, docCtx) : null;
  const showSaveCopyAsMaster = owner && role === 'document' && !!documentNumber;
  const defaultMasterName = `${(docName || 'Document').trim()} Master`;
  const projectType = String(docCtx?.projectType ?? '').trim().toUpperCase();
  const defaultDivision: MasterDivision | '' = (MASTER_DIVISIONS as readonly string[]).includes(projectType)
    ? (projectType as MasterDivision)
    : '';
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

  const entries = useSectionSearchEntries({
    fixed,
    fields,
    customSections,
    sectionOverrides,
    sectionGroups,
    mediaMap,
    cover,
    revisionRows,
    documentNumber,
  });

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
    (hit: SectionSearchHit) => goToSearchHit(hit, sectionGroups, setOpenMajors, setOpenSubs),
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
  const normalColor = status?.failed ? 'text-[#C41230]' : 'text-[#4A4A4A]';
  // The save status takes the save tone; other messages keep their own colour.
  const statusColor =
    status?.text === 'Unsaved changes'
      ? 'text-gray-600 transition-colors duration-300 motion-reduce:transition-none'
      : saveToneClass(status?.src === 'draft' ? draftTone : null, normalColor);
  return (
    <div
      id={STRIP}
      className="om-doc-strip sticky z-40 bg-white border-b border-gray-200 print:hidden"
      style={{ top: 'calc(var(--appnav-h, 0px) + var(--om-ro-bar-h, 0px))' }}
    >
      <div className="relative mx-auto flex min-h-11 md:min-h-0 md:h-10 items-center gap-3 px-2 md:px-3">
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
            { label: 'Save draft', hint: isMac() ? '\u2318S' : 'Ctrl+S', onSelect: () => onSaveDraft?.(), disabled: saveBusy || readOnly },
            { label: 'Save & close', onSelect: () => void saveClose.run(), disabled: saveClose.busy || readOnly },
            { kind: 'separator' },
            { label: 'Preview document', onSelect: () => onPreview?.() },
            { label: 'Generate PDF', onSelect: () => onGeneratePdf?.(), disabled: pdfBusy },
            { kind: 'separator' },
            { kind: 'check', label: 'Spell check', checked: spellOpen, onSelect: toggleOmSpellCheck },
            { kind: 'separator' },
            { label: 'Copy to new number\u2026', onSelect: () => void copy.run(), disabled: copy.busy },
            { label: EXPORT_WORKING_COPY_LABEL, title: EXPORT_WORKING_COPY_TITLE, onSelect: exportCopy.run, disabled: exportCopy.busy },
            ...(showSaveCopyAsMaster
              ? ([{ label: 'Save copy as Master\u2026', onSelect: () => setSaveCopyOpen(true) }] satisfies TableMenuItem[])
              : []),
            { kind: 'separator' },
            { label: 'Blank document\u2026', danger: true, onSelect: () => void startBlankOmSession(), disabled: readOnly },
          ]}
        />
        {/* A fixed slot (N6), so the chip after it stays put whatever the name's length. The name
            gives way first and the number keeps its revision (S4). */}
        <span
          data-testid="om-doc-name-slot"
          className="min-w-0 md:overflow-hidden flex items-baseline gap-2 text-[13px] text-[#4A4A4A] md:w-[16rem] lg:w-[25rem] xl:w-[34rem] md:shrink-0"
        >
          {documentNumber && docCtx && bookRole(documentNumber, docCtx) === 'master' ? (
            <span className="truncate hidden md:inline" title={masterDisplayTitle(docCtx)}>
              {masterDisplayTitle({ ...docCtx, documentNumber })}
            </span>
          ) : docName ? (
            <span className="truncate hidden md:inline min-w-[3ch] shrink-[4] max-xl:max-w-[8rem]" title={docName}>
              {docName}
            </span>
          ) : null}
          {documentNumber && docCtx && bookRole(documentNumber, docCtx) === 'master' ? null : (
            <span className="font-mono min-w-0 flex max-md:[overflow-wrap:anywhere]" title={uiDocNumber(documentNumber)} data-testid="om-doc-number">
              <span className="min-w-0 md:truncate">{splitRevisionTail(uiDocNumber(documentNumber)).head}</span>
              <span className="shrink-0">{splitRevisionTail(uiDocNumber(documentNumber)).tail}</span>
            </span>
          )}
          {documentNumber && docCtx && bookRole(documentNumber, docCtx) !== 'document' ? (
            <ManualStatusBadge
              kind={
                badgeKind ||
                (bookRole(documentNumber, docCtx) === 'master' ? 'master' : 'working')
              }
              owner={isOwner(email)}
            />
          ) : null}
        </span>
        {saveChip ? <OmSaveStateChip view={saveChip} onRetry={onRetrySave} onExport={exportCopy.run} /> : null}
        <span className="flex-1" />
        {onBodyFontSizeChange ? (
          <label
            className="hidden sm:inline-flex items-center gap-1.5 shrink-0 text-[12px] text-[#4A4A4A]"
            title="Body text size for the whole book (builder, preview, and print)"
          >
            <span className="whitespace-nowrap">Body text size</span>
            <select
              data-testid="om-body-font-size"
              className="h-8 md:h-7 rounded border border-gray-300 bg-white px-1.5 text-[12px] text-[#1C1C1C] focus:outline-none focus:ring-2 focus:ring-[#1565A3]"
              value={bodyFontSize}
              disabled={readOnly}
              onChange={(e) => onBodyFontSizeChange(Number(e.target.value) as OmBodySizePx)}
            >
              {OM_BODY_TYPO.choicesPx.map((px) => (
                <option key={px} value={px}>
                  {px}px{px === OM_BODY_TYPO.bodyPx ? ' (default)' : ''}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <OmDocToolsBar entries={entries} onJump={jumpSection} onJumpHit={jumpToHit} onExpandAll={expandAll} />
        {documentNumber && docCtx ? (
          <PublishMasterControls
            email={email}
            documentNumber={documentNumber}
            ctx={docCtx}
            dirty={dirty}
            savedAt={savedAt}
            onOpenedWorking={onOpenedWorking}
            onPublished={onPublished}
            onBadgeKind={setBadgeKind}
          />
        ) : null}
        <span
          aria-live="polite"
          title={status?.text || undefined}
          className={`hidden md:line-clamp-2 min-w-0 md:max-w-[360px] text-right text-[12px] leading-4 [overflow-wrap:anywhere] ${statusColor}`}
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
      {draftAlert ? (
        <div className="px-2 md:px-3 pb-2">
          <div
            role="alert"
            data-testid="om-superseded"
            className="max-w-5xl mx-auto px-4 py-2 rounded border border-amber-400 bg-amber-50 text-sm text-amber-900"
          >
            {draftAlert}
          </div>
        </div>
      ) : null}
      {showSaveCopyAsMaster ? (
        <SaveCopyAsMasterDialog
          open={saveCopyOpen}
          defaultName={defaultMasterName}
          defaultDivision={defaultDivision}
          sourceNumber={documentNumber!}
          onClose={() => setSaveCopyOpen(false)}
          onSaved={(masterNumber) => {
            setSaveCopyToast('Saved as Master.');
            if (masterNumber) onPublished?.(masterNumber);
          }}
        />
      ) : null}
      {saveCopyToast ? (
        <div
          role="status"
          className="fixed bottom-4 right-4 z-[90] rounded bg-[#1C1C1C] px-3 py-2 text-sm text-white shadow print:hidden"
        >
          {saveCopyToast}
        </div>
      ) : null}
    </div>
  );
}
