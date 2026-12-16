'use client';

import { bookRole } from '@/lib/om-book-role';
import { isOwner } from '@/lib/owner';
import { SessionEmailContext } from '@/lib/session-email-context';
import { masterDisplayTitle } from '@/lib/om-unnumbered';
import type { SaveTone } from '@/lib/om-save-status-tone';
import { psBannerLabel } from '@/lib/om-ps-banner';
import { useCallback, useContext, useLayoutEffect, useMemo, useState, type CSSProperties, type Dispatch, type ReactNode, type RefObject, type SetStateAction } from 'react';
import { OmSectionInsert, soloPagesOf, type CustomSection, type AddSectionPayload } from './OmSectionInsert';
import { RichTextArea } from './RichTextArea';
import { XREF_TOKEN, plainTitleReadsAsRich, richAllBold, visibleRichText } from '@/lib/om-rich-text';
import { SafetyLegendEditor } from './SafetyLegendEditor';
import { SafetyLegendPreview } from './SafetyLegendPreview';
import { SetSafetyLegendContext } from './om-safety-legend-context';
import { CustomSectionsBlock } from './CustomSectionsBlock';
import { OmFieldBlock, TextBoxEditor, confirmRemoveTemplateSection } from './OmFieldBlock';
import { OmSectionRow } from './OmSectionRow';
import { LandscapeCanvasContext, OM_CANVAS_MAX_PX, OmPortraitInWide, landscapeCanvasStyle } from './OmLandscapeBadge';
import { SectionMediaControls } from './SectionMediaControls';
import { TablePrintContext } from './om-table-print-context';
import { SectionFigureCards } from './SectionFigureCards';
import { OmCoverPanel } from './OmCoverPanel';
import { DocumentContextBar } from './DocumentContextBar';
import { OmBuilderToolsSlot } from './OmBuilderToolsSlot';
import { OmNavPane, CANVAS_ROOT_ID } from './OmNavPane';
import { useNavPaneFlag } from '@/lib/om-nav-pane-state';
import { OmStripToIntro } from './OmStripToIntro';
import { OmRestoreRemoved } from './OmRestoreRemoved';
import { removedSectionCount, type RemovedItem } from '@/lib/om-restore-removed';
import { unlockedTemplateIds } from '@/lib/om-unlock-template-section';
import { OmTocPanel } from './OmTocPanel';
import {
  type MediaMap,
  type SectionMedia,
  getMedia,
  sectionTextBoxes,
  tableHeaderBlue,
  emptyMedia,
  pageFlowOf,
  OM_FONT_STACK,
  isTableLocked,
} from '@/lib/om-media';
import {
  type OmCoverData,
  type RevisionRow,
  defaultRevisionRows,
} from '@/lib/om-front-matter';
import { majorBodyFieldId, type SectionLevel } from '@/lib/om-template';
import type { SectionAction } from '@/lib/om-unlock-template-section';
import { legendCoverageInput, legendPlacement } from '@/lib/om-document-html';
import { selectOmTemplate } from '@/lib/om-template-select';
import { brandEditorLinkColor } from '@/lib/brand-logos';
import { brandProjectType } from '@/lib/om-brand-resolve';
import { displaySectionNum, parentOf, parentSlotId } from '@/lib/om-section-numbering';
import { displayDensifiedFromState, canvasStepsFromState, majorDeleteKeeps, notPrintedCustomIds } from '@/lib/om-major-headings';
import { absorbOutlineGapMedia } from '@/lib/om-outline-gap-media';
import {
  type SectionOverrides,
  buildEffectiveToc,
  isHidden,
  isLandscape,
  landscapeParentNum,
  landscapeSectionNums,
  withLandscape,
  resolveSectionTitle,
  resolveSectionNum,
  resolveParentNum,
} from '@/lib/om-section-overrides';
import { idsForMajor, idsExceptIntroduction, idsForAllSections, majorSubsectionCount } from '@/lib/om-hide-sections';
import { getWetTemplateMeta } from '@/lib/om-wet-templates';
import {
  customsForCustomOnlyStep,
  levelOneReplacementsForTemplate,
  rebucketCustomSections,
  underTemplateMajorCustoms,
} from '@/lib/om-custom-buckets';
import { isOrphanPage, pageAnchorKeys, pageAnchorNum, pageIsAt } from '@/lib/om-page-anchors';
import { customsBetween } from '@/lib/om-section-numbering';
import { fieldIdFromSectionNum, groupNeedsParentBody, impliedParentNum } from '@/lib/om-parent-body';
import { isHiddenParentGroup } from '@/lib/om-hide-sections';
import { displaySubGroupLabel, subgroupTitleOnly, titleFromTemplateLabel } from '@/lib/om-subgroup-label';
import type { OmBuilderContext } from '@/lib/om-builder-model';
import { OM_BODY_CSS_VAR, OM_BODY_TYPO, resolveBodyPx } from '@/lib/om-body-typo';
import { applyTocPageNumbers, pdfPageCountsBySection, pdfPagesInsertedBefore } from '@/lib/om-toc-paginate';
import { mountOmPreviewPrint } from '@/lib/om-pdf-export';
import { measureTocPagesAsPrint, printFilename } from '@/lib/om-page-layout';

type FieldMap = Record<string, string>;

/** Tables on a full page print without a caption. */
const PAGE_TABLE_PRINT = { page: true } as const;

export function SoloPageCard({
  page,
  media,
  projectType,
  brandType,
  onMediaChange,
  onPatch,
  onRemove,
  onAddBeside,
  afterNum,
}: {
  page: CustomSection;
  media: SectionMedia;
  projectType: string;
  /** Brand for colours (brandProjectType); defaults to projectType. */
  brandType?: string;
  onMediaChange: (next: SectionMedia) => void;
  onPatch: (patch: Partial<CustomSection>) => void;
  onRemove: () => void;
  onAddBeside: (side: 'before' | 'after') => void;
  /** The shown number of the section the page is placed after (a custom id reads as its number). */
  afterNum?: string;
}) {
  const boxes = sectionTextBoxes(media);
  const flow = pageFlowOf(media);
  const pageBefore = !(page.insertAfter && page.insertAfter !== 'front');
  // A title saved before titles took rich text stays a plain field when markers or link syntax in it would change it
  // (decided when the card opens, so typing in it never swaps the field); a page with a rich title always shows it.
  const [plainAtOpen] = useState(() => typeof page.titleRich !== 'string' && !plainTitleReadsAsRich(page.title || ''));
  const plainTitle = plainAtOpen && typeof page.titleRich !== 'string';
  // A page before the sections has one toolbar slot under its label, always there so nothing moves on focus:
  // the title's controls while the title (or its controls) has focus, else the page text's.
  const sharedBar = pageBefore && !plainTitle;
  const [slotEl, setSlotEl] = useState<HTMLDivElement | null>(null);
  const [titleActive, setTitleActive] = useState(false);
  const movePageBlock = (index: number, dir: -1 | 1) => {
    const j = index + dir;
    if (j < 0 || j >= flow.length) return;
    const next = flow.slice();
    const swap = next[index];
    next[index] = next[j];
    next[j] = swap;
    onMediaChange({ ...media, pageFlow: next });
  };
  return (
    <div id={`om-sec-${page.id}`} className="mt-2 rounded border border-[#1565A3]/40 bg-white p-2">
      <div className="flex items-center justify-between gap-2 mb-1">
        <span className="text-[10px] font-semibold text-gray-500">
          {page.insertAfter && page.insertAfter !== 'front' ? `Page after ${afterNum || page.insertAfter}` : 'Page before the sections'}
        </span>
        <button type="button" onClick={onRemove} className="text-[10px] font-semibold text-red-700">
          Remove page
        </button>
      </div>
      {sharedBar ? <div ref={setSlotEl} data-om-toolbar-slot="" className="min-h-[32px]" /> : null}
      {sharedBar ? (
        <div
          className="mb-1"
          onFocus={() => setTitleActive(true)}
          onBlur={(e) => {
            const to = e.relatedTarget as Node | null;
            if (to && (e.currentTarget.contains(to) || slotEl?.contains(to))) return;
            setTitleActive(false);
          }}
        >
          <RichTextArea
            rows={1}
            trackBodySize={false}
            baseSize={14}
            boldDefault={!page.titleBoldMarks}
            toolbarSlot={{ el: slotEl, shown: titleActive }}
            value={typeof page.titleRich === 'string' ? page.titleRich : (page.title || '').trim()}
            xrefButton={false}
            onChange={(titleRich, meta) => {
              // The plain title (cross-reference notices, builder search) has no reference tokens.
              const title = visibleRichText(titleRich).replace(XREF_TOKEN, '');
              // Bold marks only while part of the title is regular; an emptied or all-bold title is bold by default again.
              const marks = meta ? !meta.boldDefault : !!page.titleBoldMarks && !!title.trim() && !richAllBold(titleRich.split('\n'));
              onPatch({ titleRich, title, titleBoldMarks: marks || undefined });
            }}
            placeholder="Optional title"
            className={`w-full !min-h-[34px] text-[14px] ${page.titleBoldMarks ? 'font-normal' : 'font-bold'} py-1.5 pr-2.5 border border-mci-border rounded focus:outline-none focus:border-mci-red bg-white`}
          />
        </div>
      ) : (
        <input
          value={page.title || ''}
          // The typed title is what prints: a rich title kept from before is dropped.
          onChange={(e) => onPatch({ title: e.target.value, titleRich: undefined, titleBoldMarks: undefined })}
          placeholder="Optional title"
          className={`w-full text-xs px-2 py-1 border border-gray-200 rounded mb-1${pageBefore ? ' font-bold' : ''}`}
        />
      )}
      {flow.map((item, index) => (
        <div key={`${item.kind}:${item.id}`} className="mt-2">
          {item.kind === 'table' && isTableLocked((media.tables || []).find((table) => table.id === item.id)) ? null : (
          <div className="flex justify-end gap-1 mb-0.5">
            <button type="button" title="Move up" disabled={index === 0} onClick={() => movePageBlock(index, -1)} className="text-[11px] font-semibold px-1.5 border border-gray-300 rounded disabled:opacity-30">↑</button>
            <button type="button" title="Move down" disabled={index === flow.length - 1} onClick={() => movePageBlock(index, 1)} className="text-[11px] font-semibold px-1.5 border border-gray-300 rounded disabled:opacity-30">↓</button>
          </div>
          )}
          {item.kind === 'body' ? (
            <RichTextArea alignButtons toolbarSlot={sharedBar ? { el: slotEl, shown: !titleActive } : undefined} rows={4} value={page.content || ''} onChange={(content) => onPatch({ content })} placeholder="Page text" />
          ) : null}
          {item.kind === 'box'
            ? boxes.filter((box) => box.id === item.id).map((box) => (
                <TextBoxEditor
                  key={box.id}
                  box={box}
                  onChange={(next) =>
                    onMediaChange({
                      ...media,
                      textBox: undefined,
                      pageFlow: flow,
                      textBoxes: next ? boxes.map((row) => (row.id === box.id ? next : row)) : boxes.filter((row) => row.id !== box.id),
                    })
                  }
                />
              ))
            : null}
          {item.kind === 'image'
            ? (media.images || []).filter((img) => img.id === item.id).map((img) => (
                <SectionFigureCards
                  key={img.id}
                  media={media}
                  side={img.placement === 'before' ? 'before' : 'after'}
                  onlyId={img.id}
                  hideMove
                  onChange={(next) => {
                    const gone = !(next.images || []).some((row) => row.id === img.id);
                    onMediaChange({
                      ...media,
                      images: next.images,
                      pageFlow: gone ? flow.filter((block) => !(block.kind === 'image' && block.id === img.id)) : flow,
                    });
                  }}
                />
              ))
            : null}
          {item.kind === 'table'
            ? (media.tables || []).filter((table) => table.id === item.id).map((table) => (
                <TablePrintContext.Provider key={table.id} value={PAGE_TABLE_PRINT}>
                <SectionMediaControls
                  editorOnly
                  tablesOnly
                  headerBlue={tableHeaderBlue(brandType || projectType)}
                  media={{ ...emptyMedia(), tables: [table], blockOrder: [{ kind: 'table', id: table.id }] }}
                  onChange={(next) => {
                    const updated = (next.tables || [])[0];
                    onMediaChange({
                      ...media,
                      pageFlow: flow,
                      tables: updated ? media.tables.map((row) => (row.id === table.id ? updated : row)) : media.tables.filter((row) => row.id !== table.id),
                    });
                  }}
                />
                </TablePrintContext.Provider>
              ))
            : null}
        </div>
      ))}
      <SectionMediaControls
        media={{ ...emptyMedia(), alerts: media.alerts || [] }}
        headerBlue={tableHeaderBlue(brandType || projectType)}
        sectionItems={[
          { label: 'Page before', onSelect: () => onAddBeside('before') },
          {
            label: 'Text box',
            onSelect: () => {
              const id = 'tb' + Date.now();
              onMediaChange({
                ...media,
                textBox: undefined,
                textBoxes: [...boxes, { id, content: '', align: 'left', border: true }],
                pageFlow: [...flow, { kind: 'box', id }],
              });
            },
          },
          { label: 'Page after', onSelect: () => onAddBeside('after') },
          { label: 'Add section', onSelect: () => {}, disabled: true, reason: 'Full pages have no sections under them. Use Page before or Page after.' },
        ]}
        onChange={(next) => {
          const known = new Set((media.tables || []).map((table) => table.id));
          const added = (next.tables || []).filter((table) => table && !known.has(table.id));
          onMediaChange({
            ...media,
            alerts: next.alerts || [],
            images: [...(media.images || []), ...(next.images || [])],
            tables: [...(media.tables || []), ...added],
            textBoxes: sectionTextBoxes(media),
            textBox: undefined,
            pageFlow: [...flow, ...added.map((table) => ({ kind: 'table' as const, id: table.id }))],
          });
        }}
      />
    </div>
  );
}

export function OmBuilderCanvas(props: {
  ctx: OmBuilderContext;
  fields: FieldMap;
  setField: (id: string, value: string) => void;
  customSections: Record<number, CustomSection[]>;
  setCustomSections: Dispatch<SetStateAction<Record<number, CustomSection[]>>>;
  mediaMap: MediaMap;
  onMediaChange: (key: string, media: SectionMedia) => void;
  cover: OmCoverData;
  setCover: (v: OmCoverData) => void;
  revisionRows: RevisionRow[];
  createdAt?: string;
  setRevisionRows: (rows: RevisionRow[]) => void;
  sectionOverrides: SectionOverrides;
  setSectionOverrides: Dispatch<SetStateAction<SectionOverrides>>;
  setCtx: Dispatch<SetStateAction<OmBuilderContext | null>>;
  handleAddSection: (major: number, data: AddSectionPayload) => void;
  handleDeleteCustom: (major: number, id: string) => void;
  handleMoveCustom: (major: number, id: string, dir: -1 | 1) => void;
  handleChangeLevel: (major: number, id: string, level: SectionLevel) => void;
  canMove: (major: number, id: string, dir: -1 | 1) => boolean;
  extraMajors: number[];
  openMajors: Record<number, boolean>;
  openSubs: Record<string, boolean>;
  setOpenMajors: Dispatch<SetStateAction<Record<number, boolean>>>;
  setOpenSubs: Dispatch<SetStateAction<Record<string, boolean>>>;
  toggleMajor: (n: number) => void;
  toggleSub: (key: string) => void;
  hideIds: (ids: string[]) => void;
  renameSection: (id: string, title: string) => void;
  deleteSection: (id: string) => void;
  /** ↑ ↓ and the level buttons on a template section. */
  actOnSection: (id: string, action: SectionAction) => void;
  removedItems?: RemovedItem[];
  restoreSections?: (ids: string[], all?: boolean) => void;
  restoredAll?: { count: number; label?: string; onUndo: () => void };
  showPreview: boolean;
  previewRef: RefObject<HTMLDivElement | null>;
  buildPreviewHTML: () => string;
  generatePreview: () => void;
  generatePdf: () => void;
  saveDraft: () => void;
  saveBusy: boolean;
  pdfBusy: boolean;
  draftStatus: string;
  /** Save status colour: green after a confirmed save, red after a failed one. */
  draftTone?: SaveTone;
  draftAlert?: string;
  /** Check panel (builder-only; not in print). */
  checkPanel?: ReactNode;
  dirty?: boolean;
  savedAt?: () => string;
  onOpenedWorking?: (workingNumber: string) => void;
  onPublished?: (masterNumber: string) => void;
}) {
  const {
    ctx, fields, setField, customSections, setCustomSections, mediaMap, onMediaChange,
    cover, setCover, revisionRows, createdAt, setRevisionRows, sectionOverrides, setSectionOverrides, setCtx,
    handleAddSection, handleDeleteCustom, handleMoveCustom, handleChangeLevel,
    canMove, extraMajors, openMajors, openSubs, setOpenMajors, setOpenSubs,
    toggleMajor, toggleSub, hideIds, renameSection, deleteSection, actOnSection, removedItems, restoreSections, restoredAll,
    showPreview, previewRef, buildPreviewHTML, generatePreview, generatePdf, saveDraft,
    saveBusy, pdfBusy, draftStatus, draftTone, draftAlert, checkPanel,
    dirty, savedAt, onOpenedWorking, onPublished,
  } = props;
  const owner = isOwner(useContext(SessionEmailContext));
  const masterReadOnly = bookRole(ctx.documentNumber, ctx) === 'master' && !owner;

  // Portrait / Landscape of one section (and its subsections) in print and the text PDF.
  const toggleLandscape = (id: string) => setSectionOverrides((prev) => withLandscape(prev, id, !isLandscape(id, prev)));

  const [counted, setCounted] = useState<Record<string, number> | null>(null);
  const [counting, setCounting] = useState(false);
  const navPane = useNavPaneFlag();

  const previewHtml = showPreview ? buildPreviewHTML() : '';

  useLayoutEffect(() => {
    const root = previewRef.current;
    if (!showPreview) {
      if (root) while (root.firstChild) root.removeChild(root.firstChild);
      const live = document.getElementById('om-landscape-print-css');
      if (live) live.remove();
      const printCss = document.getElementById('om-preview-print-css');
      if (printCss) printCss.remove();
      return;
    }
    if (!root) return;
    // Same print CSS + shells as Generate PDF (prepareOmPrintDocument).
    mountOmPreviewPrint(root, previewHtml, brandProjectType(ctx));
    let cancel = false;
    // TOC page numbers: same applyMeasuredTocPages step Generate PDF runs after PRINT_STEPS
    // (measureTocPagesAsPrint), then stamp onto the Preview host — not a second host measure.
    const filename = printFilename(ctx.documentNumber);
    void measureTocPagesAsPrint(previewHtml, {
      filename,
      projectType: ctx.projectType,
      isCancelled: () => cancel,
    }).then((byNum) => {
      if (cancel || !previewRef.current) return;
      applyTocPageNumbers(previewRef.current, byNum);
      setCounted(byNum);
    });
    return () => {
      cancel = true;
    };
  }, [showPreview, previewHtml, previewRef, ctx.projectType, ctx.documentNumber]);

  const updateCount = useCallback(async () => {
    setCounting(true);
    try {
      const html = buildPreviewHTML();
      const byNum = await measureTocPagesAsPrint(html, {
        filename: printFilename(ctx.documentNumber),
        projectType: ctx.projectType,
      });
      setCounted(byNum);
      if (showPreview && previewRef.current) applyTocPageNumbers(previewRef.current, byNum);
    } catch (err) {
      console.warn('TOC count failed', err);
    } finally {
      setCounting(false);
    }
  }, [buildPreviewHTML, ctx.documentNumber, ctx.projectType, showPreview, previewRef]);

  // One template per book setup: a new one on every render would re-run everything keyed on it
  // (the navigation pane's section text and its page layout among them).
  const tpl = useMemo(
    () =>
      selectOmTemplate(ctx.projectType, {
        wetTemplateId: ctx.wetTemplateId,
        psTemplateId: ctx.psTemplateId,
        blankDocument: ctx.blankDocument,
        docType: ctx.docType,
        documentNumber: ctx.documentNumber,
        sourceOutline: ctx.sourceOutline,
      }),
    [ctx.projectType, ctx.wetTemplateId, ctx.psTemplateId, ctx.blankDocument, ctx.docType, ctx.documentNumber, ctx.sourceOutline]
  );
  const fixedNumById = Object.fromEntries(tpl.fixed.map(([id, , num]) => [id, num]));
  const fixedTitleById = Object.fromEntries(tpl.fixed.map(([id, , , title]) => [id, title]));
  // Custom sections print leaves out take no number; keyed by their ids so typing doesn't renumber.
  const notPrintedKey = useMemo(
    () => [...notPrintedCustomIds({ tpl, customSections, sectionOverrides, fields, mediaMap })].sort().join('\n'),
    [tpl, customSections, sectionOverrides, fields, mediaMap]
  );
  const notPrinted = useMemo(() => new Set(notPrintedKey ? notPrintedKey.split('\n') : []), [notPrintedKey]);
  const densified = useMemo(
    () => displayDensifiedFromState({ tpl, customSections, sectionOverrides, notPrinted }),
    [tpl, customSections, sectionOverrides, notPrinted]
  );
  const unnumberedIds = densified.unnumbered;
  const displayNumbers = densified.numbers;
  /** The number a template section or parent heading shows (the one display map); '' when it is not shown. */
  const shownNumOf = useCallback((id: string) => (displayNumbers[id] || '').trim(), [displayNumbers]);
  const densifiedCustoms = densified.customSections;
  // id -> number the nav/TOC show; canvas labels only (stored rows keep their sectionNum).
  const displayNums = useMemo(() => {
    const out: Record<string, string> = {};
    Object.values(densifiedCustoms).forEach((list) =>
      (list || []).forEach((c) => {
        out[c.id] = c.sectionNum;
      })
    );
    return out;
  }, [densifiedCustoms]);
  // Display-only: gap-key media under densified owner. Never write this map back on open.
  const viewMediaMap = useMemo(
    () => absorbOutlineGapMedia(mediaMap, tpl, displayNumbers),
    [mediaMap, tpl, displayNumbers]
  );
  // Sections where print skips a section legend because the template's 1.3 legend prints there,
  // and sections that never print (so a legend flag there never prints), from the same print walk.
  const legendInputKey = JSON.stringify(legendCoverageInput({ ctx, fields, fixed: tpl.fixed, customSections, mediaMap: viewMediaMap, sectionOverrides }));
  const { covered: templateLegendIds, dropped: legendDroppedIds } = useMemo(
    () => legendPlacement(JSON.parse(legendInputKey)),
    [legendInputKey]
  );
  const isTrt = (ctx.projectType || '').toUpperCase() === 'TRT';
  // Brand colours follow the same resolver as the logos (division still drives the outline).
  const brandType = brandProjectType(ctx);
  const isCp = (ctx.projectType || '').toUpperCase() === 'CP';
  const wetLabel =
    tpl.wetTemplateLabel ||
    getWetTemplateMeta(ctx.wetTemplateId || null)?.label ||
    (isTrt ? 'WET O&M' : null);

  const customsFlat = useMemo(
    () => Object.values(customSections).flat().map((s) => ({ id: s.id, sectionNum: s.sectionNum })),
    [customSections]
  );
  // Display densify for shown numbers (print/TOC/canvas share this map). Stored overrides stay pure.
  const displayOverrides = useMemo(
    () => ({ ...sectionOverrides, numbers: displayNumbers }),
    [sectionOverrides, displayNumbers]
  );
  /** Same planner insertCustomAfter uses — OmSectionInsert preview slot must call this. */
  const insertPreviewFrom = useMemo(
    () => ({
      fixed: tpl.fixed,
      // The shown (nav) numbers and the customs renumbered with them: one numbering, same as handleAddSection plans in.
      customs: Object.values(densifiedCustoms).flat(),
      numberOverrides: displayNumbers,
      hiddenIds: sectionOverrides.hidden || [],
    }),
    [tpl.fixed, densifiedCustoms, displayNumbers, sectionOverrides.hidden]
  );
  // Subsections of a landscape section print landscape with it; their toggle shows that (inherited).
  const landscapeNums = useMemo(
    () =>
      landscapeSectionNums(displayOverrides, (id) => {
        const f = tpl.fixed.find(([fid]) => fid === id);
        if (f) return resolveSectionNum(id, f[2], displayOverrides);
        const m = /^s(\d+)$/.exec(id);
        if (m) return resolveSectionNum(id, m[1], displayOverrides);
        return customsFlat.find((c) => c.id === id)?.sectionNum ?? null;
      }),
    [displayOverrides, tpl, customsFlat]
  );
  const landscapeFrom = useCallback((num: string) => landscapeParentNum(num, landscapeNums), [landscapeNums]);
  const tocEntries = useMemo(
    () =>
      // The shown numbers (one map): a custom section print leaves out is not a Pages row.
      buildEffectiveToc(tpl.officialToc, tpl.fixed, displayOverrides, densifiedCustoms, undefined, unnumberedIds),
    [tpl, displayOverrides, densifiedCustoms, unnumberedIds]
  );
  const pdfBySec = useMemo(
    () => pdfPageCountsBySection(viewMediaMap, tpl.fixed, customsFlat, sectionOverrides),
    [viewMediaMap, tpl, customsFlat, sectionOverrides]
  );
  const pdfBefore = useMemo(() => {
    const out: Record<string, number> = {};
    tocEntries.forEach((entry) => {
      out[entry.num] = pdfPagesInsertedBefore(entry.num, pdfBySec);
    });
    return out;
  }, [tocEntries, pdfBySec]);

  const patchSlice = (major: number, slice: CustomSection[], nextSlice: CustomSection[]) => {
    const ids = new Set(slice.map((s) => s.id));
    setCustomSections((prev) => {
      const cur = prev[major] || [];
      const kept = cur.filter((s) => !ids.has(s.id));
      return rebucketCustomSections({ ...prev, [major]: [...kept, ...nextSlice] });
    });
  };

  const renderSoloPage = (page: CustomSection) => (
    <OmPortraitInWide key={page.id}>
    <SoloPageCard
      page={page}
      afterNum={pageAnchorNum(String(page.insertAfter || ''), Object.values(customSections).flat())}
      media={getMedia(viewMediaMap, page.id)}
      projectType={ctx.projectType}
      brandType={brandType}
      onMediaChange={(next) => onMediaChange(page.id, next)}
      onPatch={(patch) =>
        setCustomSections((prev) => {
          const next: Record<number, CustomSection[]> = {};
          Object.entries(prev).forEach(([k, list]) => {
            next[Number(k)] = (list || []).map((s) => (s.id === page.id ? { ...s, ...patch } : s));
          });
          return next;
        })
      }
      onRemove={() => {
        onMediaChange(page.id, emptyMedia());
        handleDeleteCustom(0, page.id);
      }}
      onAddBeside={(side) =>
        handleAddSection(1, {
          sectionNum: '0',
          title: '',
          level: 1,
          page: true,
          besideId: page.id,
          beside: side,
          ...(page.insertBefore
            ? { insertBefore: page.insertBefore }
            : { insertAfter: page.insertAfter || 'front' }),
        })
      }
    />
    </OmPortraitInWide>
  );

  // A page placed at a section that is not shown (or never was), or after a parent-only heading,
  // shows in the Standalone pages list (print puts it at the end) and nowhere else.
  const anchorKeys = pageAnchorKeys(tpl.fixed, Object.values(customSections).flat(), displayNumbers, sectionOverrides.hidden || []);

  // id: a custom section, whose pages store its id once its number changed.
  const pagesAt = (anchor: string, id?: string) =>
    soloPagesOf(customSections)
      .filter((page) => !page.insertBefore && pageIsAt(page.insertAfter || 'front', anchor, id) && !isOrphanPage(page, anchorKeys))
      .map((page) => renderSoloPage(page));

  const pagesBefore = (anchor: string, id?: string) =>
    soloPagesOf(customSections)
      .filter((page) => pageIsAt(page.insertBefore, anchor, id) && !isOrphanPage(page, anchorKeys))
      .map((page) => renderSoloPage(page));

  const setSafetyLegend = (next: SectionOverrides['safetyLegend']) =>
    setSectionOverrides((prev) => {
      const rest = { ...prev };
      delete rest.safetyLegend;
      return next ? { ...rest, safetyLegend: next } : rest;
    });

  return (
    <SetSafetyLegendContext.Provider value={setSafetyLegend}>
      {navPane ? (
        <OmNavPane
          fixed={tpl.fixed}
          fields={fields}
          customSections={customSections}
          sectionOverrides={displayOverrides}
          sectionGroups={tpl.sectionGroups}
          mediaMap={viewMediaMap}
          cover={cover}
          revisionRows={revisionRows}
          documentNumber={ctx.documentNumber}
          setOpenMajors={setOpenMajors}
          setOpenSubs={setOpenSubs}
          buildPreviewHTML={buildPreviewHTML}
          projectType={ctx.projectType}
          brandType={brandType}
        />
      ) : null}
      <OmBuilderToolsSlot
        fixed={tpl.fixed}
        fields={fields}
        customSections={customSections}
        sectionOverrides={displayOverrides}
        sectionGroups={tpl.sectionGroups}
        extraMajors={extraMajors}
        mediaMap={viewMediaMap}
        cover={cover}
        revisionRows={revisionRows}
        documentNumber={ctx.documentNumber}
        docName={
          bookRole(ctx.documentNumber, ctx) === 'master'
            ? masterDisplayTitle(ctx)
            : (ctx.client || '')
        }
        setOpenMajors={setOpenMajors}
        setOpenSubs={setOpenSubs}
        onPreview={generatePreview}
        onGeneratePdf={generatePdf}
        pdfBusy={pdfBusy}
        onSaveDraft={saveDraft}
        saveBusy={saveBusy}
        draftStatus={draftStatus}
        draftTone={draftTone}
        draftAlert={draftAlert}
        docCtx={ctx}
        dirty={!!dirty}
        savedAt={savedAt}
        onOpenedWorking={onOpenedWorking}
        onPublished={onPublished}
        bodyFontSize={resolveBodyPx(ctx.bodyFontSize)}
        onBodyFontSizeChange={(px) =>
          setCtx((prev) => {
            if (!prev) return prev;
            const next = { ...prev };
            if (px === OM_BODY_TYPO.bodyPx) delete next.bodyFontSize;
            else next.bodyFontSize = px;
            return next;
          })
        }
      />
      {/* A docked navigation pane sets --om-nav-ml so the column centres beside it; unset, the margin stays auto. */}
      <div
        id={CANVAS_ROOT_ID}
        className="mx-auto px-3.5 py-4"
        style={
          {
            maxWidth: OM_CANVAS_MAX_PX,
            marginLeft: 'var(--om-nav-ml, auto)',
            [OM_BODY_CSS_VAR]: `${resolveBodyPx(ctx.bodyFontSize)}px`,
            ...(brandEditorLinkColor(brandType) ? { '--om-link-color': brandEditorLinkColor(brandType) } : {}),
          } as CSSProperties
        }
      >
        {checkPanel}
        <DocumentContextBar ctx={ctx} onCtxChange={setCtx} />

        <div className="mb-4">
          <OmCoverPanel
            cover={cover}
            onCoverChange={setCover}
            revisionRows={revisionRows.length ? revisionRows : defaultRevisionRows(ctx, createdAt)}
            onRevisionChange={setRevisionRows}
            documentNumber={ctx.documentNumber}
            projectType={ctx.projectType}
            wetTemplateId={ctx.wetTemplateId}
            workingOf={ctx.workingOf}
            projectNumber={ctx.projectNumber}
            manualStatus={ctx.manualStatus}
            role={ctx.role}
            readOnly={masterReadOnly}
          />
        </div>
        <div className="mb-3 rounded border border-[#00468B]/40 bg-blue-50 px-3 py-2 text-[11px] text-[#0d3d66]">
          <strong>Template:</strong>{' '}
          {isTrt ? (
            <>
              WET (TRT){wetLabel ? <> — <em>{wetLabel}</em></> : null}
            </>
          ) : isCp ? (
            ctx.psTemplateId === 'blank' ? 'CP — Blank' : 'CP — Internal VMS OMM'
          ) : (
            psBannerLabel(ctx.psTemplateId, ctx.blankDocument)
          )}
        </div>

        <OmTocPanel
          entries={tocEntries}
          counted={counted}
          pdfBefore={pdfBefore}
          pdfOn={pdfBySec}
          pages={sectionOverrides.pages || {}}
          onPage={(sectionId, value) =>
            setSectionOverrides((prev) => {
              const pages = { ...(prev.pages || {}) };
              if (value) pages[sectionId] = value;
              else delete pages[sectionId];
              return { ...prev, pages };
            })
          }
          onClear={() => setSectionOverrides((prev) => ({ ...prev, pages: {} }))}
          onUpdate={() => void updateCount()}
          counting={counting}
          omitted={sectionOverrides.omitToc === true}
          onOmit={(omit) => setSectionOverrides((prev) => ({ ...prev, omitToc: omit }))}
        />

        <OmStripToIntro
          hiddenCount={removedSectionCount(tpl.fixed, sectionOverrides.hidden.filter((h) => !unlockedTemplateIds(customSections).has(h)))}
          onKeepIntro={() => hideIds(idsExceptIntroduction(tpl.fixed))}
          onRemoveAll={() => hideIds(idsForAllSections(tpl.fixed, tpl.majorSectionCount))}
          hiddenIds={sectionOverrides.hidden}
          restoredAll={restoredAll}
          restoreSlot={
            removedItems?.length && restoreSections ? <OmRestoreRemoved items={removedItems} onRestore={restoreSections} /> : undefined
          }
        />

        <div className="mb-3 rounded border border-[#1565A3]/40 bg-white p-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#1565A3]">Standalone pages</p>
            <button
              type="button"
              onClick={() =>
                handleAddSection(1, {
                  sectionNum: '0',
                  title: '',
                  level: 1,
                  page: true,
                  insertAfter: 'front',
                })
              }
              className="text-[11px] font-semibold px-2.5 py-1 rounded border border-[#1565A3] bg-white text-[#1565A3] hover:bg-blue-50"
            >
              + Page before sections
            </button>
          </div>
          <p className="text-[10px] text-gray-500 mt-1 mb-2">
            Pages before the sections. + Page before and + Page after add another page in that spot. Not numbered.
          </p>
          {pagesAt('front')}
          {soloPagesOf(customSections)
            .filter((page) => isOrphanPage(page, anchorKeys))
            .map((page) => renderSoloPage(page))}
        </div>

        {(() => {
          const groupSubs = new Map(tpl.sectionGroups.map((g) => [g.major, g.subs]));
          const ordered = canvasStepsFromState({
            tpl,
            customSections,
            sectionOverrides,
            notPrinted,
          }).map(({ major, customOnly, shown, also }) => ({
            major,
            shown,
            also: also || [],
            subs: customOnly ? [] : groupSubs.get(major) || [],
            customOnly,
          }));

          // A custom-only block: the sections shown under major `shown` from bucket `major` and from any
          // `also` buckets, as one list in shown-number order (the order print and the TOC use). Each row
          // keeps its own bucket's handlers.
          const customOnlyBlock = (major: number, shown: number, also: number[] = []) => {
            const bucketOf = new Map<string, number>();
            const slices = [major, ...also].map((bucket) => {
              // Filter on the same densified numbers the steps (and nav/TOC) use; keep stored rows.
              const shownIds = new Set(
                customsForCustomOnlyStep(densifiedCustoms[bucket] || [], shown).map((s) => s.id)
              );
              const list = customsForCustomOnlyStep(customSections[bucket] || []).filter((s) => shownIds.has(s.id));
              list.forEach((s) => bucketOf.set(s.id, bucket));
              return { bucket, list };
            });
            const onlySections = slices.flatMap((x) => x.list);
            const own = (id: string) => bucketOf.get(id) ?? major;
            const ownOfAdd = (data: AddSectionPayload) => {
              const ref = String(data.insertBefore || data.insertAfter || '');
              const hit = bucketOf.has(ref) ? ref : onlySections.find((s) => (displayNums[s.id] ?? s.sectionNum) === ref)?.id;
              return hit ? own(hit) : major;
            };
            return (
              <div key={'extra-' + major + '-' + (shown ?? 'x')}>
                <CustomSectionsBlock
                  templateLegendIds={templateLegendIds}
                  legendDroppedIds={legendDroppedIds}
                  major={shown && shown > 0 ? shown : major}
                  fixedNums={[]}
                  fixed={tpl.fixed}
                  hiddenIds={sectionOverrides.hidden}
                  landscapeIds={sectionOverrides.landscape}
                  onToggleLandscape={toggleLandscape}
                  landscapeFrom={landscapeFrom}
                  sections={onlySections}
                  onChange={(next) =>
                    slices.forEach(({ bucket, list }) =>
                      patchSlice(
                        bucket,
                        list,
                        next.filter((s) => (bucketOf.has(s.id) ? own(s.id) === bucket : bucket === major))
                      )
                    )
                  }
                  onDeleteCustom={(id) => handleDeleteCustom(own(id), id)}
                  onMoveCustom={(id, dir) => handleMoveCustom(own(id), id, dir)}
                  onChangeLevel={(id, level) => handleChangeLevel(own(id), id, level)}
                  canMoveCustom={(id, dir) => canMove(own(id), id, dir)}
                  mediaMap={viewMediaMap}
                  onMediaChange={onMediaChange}
                  projectType={ctx.projectType}
                  brandType={brandType}
                  onAddSection={(data) => handleAddSection(ownOfAdd(data), data)}
                  previewFrom={insertPreviewFrom}
                  afterSection={pagesAt}
                  beforeSection={pagesBefore}
                  displayNums={displayNums}
                  unnumberedIds={unnumberedIds}
                />
                <OmSectionInsert
                  major={shown && shown > 0 ? shown : major}
                  contextNum={String(shown && shown > 0 ? shown : major)}
                  fixedNums={[]}
                  existing={onlySections}
                  previewFrom={insertPreviewFrom}
                  onAdd={(data) => handleAddSection(major, data)}
                />
              </div>
            );
          };
          // Under a template major (a saved book whose deleted major's sections were never refiled), the
          // other buckets' sections paint after its block; any edit refiles them into the template bucket.
          const alsoBlocks = (also: number[], shown: number) => also.map((b) => customOnlyBlock(b, shown));

          return ordered.map(({ major, shown, subs, also, customOnly: onlyCustom }) => {
            if (onlyCustom) return customOnlyBlock(major, shown, also);
            const majorId = majorBodyFieldId(major);
          const isPackSection = tpl.isPackMajor(major);
          const majorTitle = resolveSectionTitle(
            majorId,
            tpl.majorTitles[major] || `Section ${major}`,
            sectionOverrides
          );
          const filteredSubs = subs
            .map((sub) => {
              const parentHidden = isHiddenParentGroup(sub.key, sectionOverrides.hidden);
              return {
                ...sub,
                fields: sub.fields.filter(
                  ([id]) => id !== majorId && !isHidden(id, sectionOverrides) && !parentHidden
                ),
              };
            })
            .filter(
              (sub) =>
                sub.fields.length > 0 ||
                (!isHiddenParentGroup(sub.key, sectionOverrides.hidden) &&
                  groupNeedsParentBody(sub.key, [], tpl.fixed))
            );

          // Place by the renumbered copy the nav/TOC use; paint and edit the stored rows by id.
          const storedById = new Map((customSections[major] || []).map((c) => [c.id, c]));
          const majorCustoms = underTemplateMajorCustoms(
            densifiedCustoms[major] || [],
            major,
            displayNumbers
          );
          const orderedFields: { id: string; num: string }[] = [];
          const seenParent = new Set<string>();
          const renderedParent = new Set<string>();
          // Shown numbers come only from the one display map: the field's own number, the reserved parent slot's,
          // or the parent of its first shown child's; never the template key or a stored number.
          const parentDisplay = (templateNum: string) => {
            const own = shownNumOf(fieldIdFromSectionNum(templateNum)) || shownNumOf(parentSlotId(templateNum));
            if (own) return own;
            const child = tpl.fixed.find(
              ([cid, , tn]) => tn.startsWith(templateNum + '.') && !isHidden(cid, sectionOverrides) && shownNumOf(cid)
            );
            if (child) return parentOf(shownNumOf(child[0])) || '';
            // A heading with nothing shown under it does not print; its stored number only anchors the
            // sections that follow it in the editor (for example a title-duplicate card marked "does not print").
            return resolveParentNum(templateNum, tpl.fixed, displayOverrides);
          };
          const pushParent = (templateNum: string) => {
            const pid = fieldIdFromSectionNum(templateNum);
            if (seenParent.has(pid)) return;
            seenParent.add(pid);
            orderedFields.push({ id: pid, num: parentDisplay(templateNum) });
          };
          filteredSubs.forEach((sub) => {
            if (groupNeedsParentBody(sub.key, sub.fields.map(([id]) => id), tpl.fixed)) {
              pushParent(sub.key);
            }
            sub.fields.forEach(([id]) => {
              const templateNum = fixedNumById[id] || sub.key;
              const implied = impliedParentNum(templateNum, tpl.fixed);
              if (implied) pushParent(implied);
              orderedFields.push({
                id,
                num: shownNumOf(id),
              });
            });
          });
          const firstFieldNum = orderedFields[0]?.num || null;
          const lastFieldNum = orderedFields[orderedFields.length - 1]?.num || String(shown && shown > 0 ? shown : major);
          const paintedCustomIds = new Set<string>();

          const renderSlice = (afterNum: string, beforeNum: string | null) => {
            const slice = customsBetween(majorCustoms, afterNum, beforeNum).flatMap((s) => {
              const stored = storedById.get(s.id);
              if (!stored || paintedCustomIds.has(s.id)) return [];
              paintedCustomIds.add(s.id);
              return [stored];
            });
            if (!slice.length) return null;
            return (
              <CustomSectionsBlock
                templateLegendIds={templateLegendIds}
                legendDroppedIds={legendDroppedIds}
                major={major}
                fixedNums={tpl.fixedNumsForMajor(major)}
                fixed={tpl.fixed}
                hiddenIds={sectionOverrides.hidden}
                landscapeIds={sectionOverrides.landscape}
                onToggleLandscape={toggleLandscape}
                landscapeFrom={landscapeFrom}
                sections={slice}
                onChange={(next) => patchSlice(major, slice, next)}
                onDeleteCustom={(id) => handleDeleteCustom(major, id)}
                onMoveCustom={(id, dir) => handleMoveCustom(major, id, dir)}
                    onChangeLevel={(id, level) => handleChangeLevel(major, id, level)}
                canMoveCustom={(id, dir) => canMove(major, id, dir)}
                mediaMap={viewMediaMap}
                onMediaChange={onMediaChange}
                projectType={ctx.projectType}
                brandType={brandType}
                onAddSection={(data) => handleAddSection(major, data)}
                previewFrom={insertPreviewFrom}
                afterSection={pagesAt}
                    beforeSection={pagesBefore}
                    displayNums={displayNums}
                  unnumberedIds={unnumberedIds}
              />
            );
          };

          const renderField = (id: string, num: string, title: string, legendSlot?: ReactNode) => {
            const globalIdx = orderedFields.findIndex((f) => f.id === id);
            const nextNum =
              globalIdx >= 0 && globalIdx < orderedFields.length - 1
                ? orderedFields[globalIdx + 1].num
                : null;
            return (
              <div key={id}>
                {pagesBefore(num)}
                <OmFieldBlock
                  id={id}
                  label={[num, title].filter(Boolean).join(' ')}
                  value={fields[id] || ''}
                  onChange={(v) => setField(id, v)}
                  rows={id === 's6_1' || id === 's5_1' ? 6 : 3}
                  mediaMap={viewMediaMap}
                  onMediaChange={onMediaChange}
                  projectType={ctx.projectType}
                  brandType={brandType}
                  major={major}
                  sectionNum={num}
                  fixedNums={tpl.fixedNumsForMajor(major)}
                  existingCustoms={customSections[major] || []}
                  onAddSection={(data) => handleAddSection(major, data)}
                  previewFrom={insertPreviewFrom}
                  projectDescription={ctx.description}
                  client={ctx.client}
                  isFixed
                  templateLegend={templateLegendIds.has(id)}
                  legendDropped={legendDroppedIds.has(id)}
                  legendSlot={legendSlot}
                  sectionTitle={title}
                  onRename={(t) => renameSection(id, t)}
                  onMove={(dir) => actOnSection(id, { kind: 'move', dir })}
                  onLevel={(level) => actOnSection(id, { kind: 'level', level })}
                  onDelete={() => deleteSection(id)}
                  landscape={isLandscape(id, sectionOverrides)}
                  onToggleLandscape={() => toggleLandscape(id)}
                  landscapeFrom={landscapeFrom(num)}
                />
                {pagesAt(num)}
                {renderSlice(num, nextNum)}
              </div>
            );
          };

          // A landscape major is widened as a whole; a card holding a widened landscape subsection
          // does not clip it (its bar keeps the rounded top instead).
          const majorWide = isLandscape(majorId, sectionOverrides) && !isHidden(majorId, sectionOverrides);
          const unclip =
            !majorWide &&
            (orderedFields.some((f) => isLandscape(f.id, sectionOverrides) || !!landscapeFrom(f.num)) ||
              (customSections[major] || []).some((s) => !s.box && (isLandscape(s.id, sectionOverrides) || !!landscapeFrom(s.sectionNum))));
          return (
            <div key={major}>
              <LandscapeCanvasContext.Provider value={majorWide}>
              <div
                data-om-landscape-canvas={majorWide ? '' : undefined}
                data-om-major=""
                className={`bg-white border border-mci-border rounded-md mb-2.5${unclip ? '' : ' overflow-hidden'}`}
                style={majorWide ? landscapeCanvasStyle() : undefined}
              >
                <OmSectionRow
                  num={displaySectionNum((displayNumbers[majorId] || '').trim() || String(major))}
                  title={majorTitle}
                  major
                  className={`bg-mci-charcoal cursor-pointer select-none${
                    unclip ? (openMajors[major] ? ' rounded-t-[5px]' : ' rounded-[5px]') : ''
                  }`}
                  rootProps={{ 'data-om-major-bar': '', 'data-om-bar-for': majorId, onClick: () => toggleMajor(major) }}
                  move={{ canUp: true, canDown: true, onMove: (dir) => actOnSection(majorId, { kind: 'move', dir }) }}
                  levels={{ current: 1, onLevel: (level) => actOnSection(majorId, { kind: 'level', level }) }}
                  landscape={{
                    own: isLandscape(majorId, sectionOverrides) && !isHidden(majorId, sectionOverrides),
                    from: null,
                    onToggle: () => toggleLandscape(majorId),
                  }}
                  onRename={(t) => t && renameSection(majorId, t)}
                  onDelete={() => {
                    const ids = idsForMajor(tpl.fixed, major);
                    const subs = majorSubsectionCount(tpl.fixed, major, sectionOverrides);
                    // Its added sections stay (Delete hides template sections only): the confirm says so.
                    const kept = majorDeleteKeeps({ tpl, customSections, sectionOverrides }, major, ids);
                    if (confirmRemoveTemplateSection(displaySectionNum((displayNumbers[majorId] || '').trim() || String(major)), majorTitle, subs, kept)) hideIds(ids);
                  }}
                  trailing={<span aria-hidden className={`text-sm opacity-70 ${openMajors[major] ? 'rotate-180' : ''}`}>▾</span>}
                />
                {openMajors[major] && (
                  <div>
                    <div className="px-3.5 py-3 border-b-2 border-[#00468B]/30 bg-[#eef4fa]">
                      {pagesBefore(String(major))}
                      <OmFieldBlock
                        id={majorId}
                        label=""
                        value={fields[majorId] || ''}
                        onChange={(v) => setField(majorId, v)}
                        rows={3}
                        placeholder={isPackSection ? 'Optional intro notes' : `Optional intro under Section ${major}`}
                        mediaMap={viewMediaMap}
                        onMediaChange={onMediaChange}
                        projectType={ctx.projectType}
                        brandType={brandType}
                        major={major}
                        sectionNum={(displayNumbers[majorId] || '').trim() || String(major)}
                        pageAnchor={String(major)}
                        fixedNums={tpl.fixedNumsForMajor(major)}
                        existingCustoms={customSections[major] || []}
                        onAddSection={(data) => handleAddSection(major, data)}
                        previewFrom={insertPreviewFrom}
                        projectDescription={ctx.description}
                        client={ctx.client}
                        isFixed
                        rowInBar
                        sectionTitle={majorTitle}
                        onRename={(t) => renameSection(majorId, t)}
                        onDelete={() => hideIds(idsForMajor(tpl.fixed, major))}
                        landscape={isLandscape(majorId, sectionOverrides)}
                        onToggleLandscape={() => toggleLandscape(majorId)}
                        landscapeFrom={landscapeFrom((displayNumbers[majorId] || '').trim() || String(major))}
                      />
                      {pagesAt(String(major))}
                      {(() => {
                        // Decide by shown numbers (the ones the custom-only steps use) so a section is painted
                        // once; paint and edit the stored row.
                        const levelOne = levelOneReplacementsForTemplate(
                          densifiedCustoms[major] || [],
                          major,
                          displayNumbers
                        ).flatMap((s) => {
                          const stored = storedById.get(s.id);
                          return stored ? [stored] : [];
                        });
                        if (!levelOne.length) return null;
                        return (
                          <CustomSectionsBlock
                            templateLegendIds={templateLegendIds}
                            legendDroppedIds={legendDroppedIds}
                            major={major}
                            fixedNums={tpl.fixedNumsForMajor(major)}
                            fixed={tpl.fixed}
                            hiddenIds={sectionOverrides.hidden}
                            landscapeIds={sectionOverrides.landscape}
                            onToggleLandscape={toggleLandscape}
                            landscapeFrom={landscapeFrom}
                            sections={levelOne}
                            onChange={(next) => patchSlice(major, levelOne, next)}
                            onDeleteCustom={(id) => handleDeleteCustom(major, id)}
                            onMoveCustom={(id, dir) => handleMoveCustom(major, id, dir)}
                    onChangeLevel={(id, level) => handleChangeLevel(major, id, level)}
                            canMoveCustom={(id, dir) => canMove(major, id, dir)}
                            mediaMap={viewMediaMap}
                            onMediaChange={onMediaChange}
                            projectType={ctx.projectType}
                            brandType={brandType}
                            onAddSection={(data) => handleAddSection(major, data)}
                            previewFrom={insertPreviewFrom}
                            afterSection={pagesAt}
                    beforeSection={pagesBefore}
                    displayNums={displayNums}
                  unnumberedIds={unnumberedIds}
                          />
                        );
                      })()}
                      {/* Added sections before the first template section, by the number the major shows
                          (a template major shown under an earlier number once a major before it is deleted).
                          Text boxes anchored at the template number still paint here. */}
                      {renderSlice(String(shown), firstFieldNum)}
                      {shown !== major ? renderSlice(String(major), firstFieldNum) : null}
                    </div>
                    {filteredSubs.map((sub) => {
                      const parentId = fieldIdFromSectionNum(sub.key);
                      const needsParent = groupNeedsParentBody(
                        sub.key,
                        sub.fields.map(([id]) => id),
                        tpl.fixed
                      );
                      const parentTitle = subgroupTitleOnly(
                        sub.label,
                        sub.key,
                        tpl.parentHeadings
                      );
                      const rows: ReturnType<typeof renderField>[] = [];
                      // The 1.3 legend editor, and the legend itself where print puts it: under the 1.3 heading,
                      // before the 1.3 text (the print walk marks 1.3 as covered only when it prints the legend).
                      const legendBlock =
                        sub.key === '1.3' ? (
                          <div className="space-y-1">
                            <SafetyLegendEditor value={sectionOverrides.safetyLegend} onChange={setSafetyLegend} />
                            {templateLegendIds.has(parentId) ? <SafetyLegendPreview legend={sectionOverrides.safetyLegend} /> : null}
                          </div>
                        ) : null;
                      let legendPlaced = false;
                      if (needsParent && !renderedParent.has(parentId)) {
                        renderedParent.add(parentId);
                        legendPlaced = !!legendBlock;
                        rows.push(
                          renderField(
                            parentId,
                            parentDisplay(sub.key),
                            resolveSectionTitle(parentId, parentTitle, sectionOverrides),
                            legendBlock
                          )
                        );
                      }
                      sub.fields.forEach(([id, label]) => {
                        const templateNum = fixedNumById[id] || sub.key;
                        const implied = impliedParentNum(templateNum, tpl.fixed);
                        if (implied) {
                          const pid = fieldIdFromSectionNum(implied);
                          if (!renderedParent.has(pid)) {
                            renderedParent.add(pid);
                            const ptitle = tpl.parentHeadings[implied] || implied;
                            rows.push(
                              renderField(
                                pid,
                                parentDisplay(implied),
                                resolveSectionTitle(pid, ptitle, sectionOverrides)
                              )
                            );
                          }
                        }
                        const num = shownNumOf(id);
                        const defTitle = fixedTitleById[id] || titleFromTemplateLabel(label, templateNum);
                        const title = resolveSectionTitle(id, defTitle, sectionOverrides);
                        rows.push(renderField(id, num, title));
                      });
                      return (
                        <div key={sub.key} className="border-b border-gray-100 last:border-0">
                          <div
                            data-om-sub-bar={sub.key}
                            className="px-3.5 py-2.5 bg-gray-50 flex items-center justify-between cursor-pointer text-xs font-semibold text-gray-800 hover:bg-gray-100"
                            onClick={() => toggleSub(sub.key)}
                          >
                            {displaySubGroupLabel({
                              key: sub.key,
                              label: sub.label,
                              visibleFields: sub.fields.map(([id]) => ({
                                id,
                                templateNum: fixedNumById[id] || sub.key,
                              })),
                              displayForTemplateKey: parentDisplay,
                              displayForField: (id) => shownNumOf(id),
                              parentHeadings: tpl.parentHeadings,
                            })}
                            <span className="text-gray-600">{openSubs[sub.key] ? '\u25be' : '\u25b8'}</span>
                          </div>
                          {openSubs[sub.key] && (
                            <div className="px-3.5 py-3 space-y-3">
                              {legendPlaced ? null : legendBlock}
                              {rows}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
              </LandscapeCanvasContext.Provider>
              {orderedFields.length ? renderSlice(lastFieldNum, null) : null}
              <OmSectionInsert
                major={major}
                contextNum={lastFieldNum}
                fixedNums={tpl.fixedNumsForMajor(major)}
                existing={customSections[major] || []}
                previewFrom={insertPreviewFrom}
                onAdd={(data) => handleAddSection(major, data)}
              />
              {alsoBlocks(also, shown)}
            </div>
            );
          });
        })()}

        {showPreview && (
          <div
            ref={previewRef}
            className="om-preview bg-white border border-mci-border rounded-md p-6 mt-6 mb-4"
            style={{ fontFamily: OM_FONT_STACK }}
          />
        )}
      </div>

    </SetSafetyLegendContext.Provider>
  );
}
