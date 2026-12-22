'use client';

import { omBuilderHref } from '@/lib/om-draft-boot';
import { displayDocNumber, isPlaceholderDocNumber } from '@/lib/om-unnumbered';
import { useEffect, useState, useCallback, useRef, useMemo } from 'react';
import Link from 'next/link';
import { type CustomSection, type AddSectionPayload } from './OmSectionInsert';
import { DraftsList } from './DraftsList';
import { OmBuilderCanvas } from './OmBuilderCanvas';
import {
  type MediaMap,
  type SectionMedia,
  emptyMedia,
  textAlignOf,
  sectionTextBoxes,
  shrinkMediaMapForSave,
  dropOversizedDraftImages,
  shrinkCoverImage,
  compressDataUrl,
  isTableLocked,
} from '@/lib/om-media';
import {
  type OmCoverData,
  type RevisionRow,
  emptyCover,
  defaultRevisionRows,
} from '@/lib/om-front-matter';
import { buildDocumentTableCaptions, buildOmDocumentHtml, nextDocumentTableCaption } from '@/lib/om-document-html';
import { listXrefTargets, resolveXref, xrefFullPage, type XrefModel } from '@/lib/om-xref';
import { jumpToXref, openCanvasMajor } from '@/lib/om-xref-jump';
import { OmCheckPanel } from './OmCheckPanel';
import { CANVAS_ROOT_ID } from './OmNavPane';
import { XrefContext, type XrefContextValue } from './om-xref-context';
import { exportOmPdf } from '@/lib/om-pdf-export';
import { brandProjectType } from '@/lib/om-brand-resolve';
import { markPdfBlobsSaved } from '@/lib/pdf-blob-client';
import { emptyFieldMap, majorBodyFieldId, type SectionLevel } from '@/lib/om-template';
import { selectOmTemplateFromCtx } from '@/lib/om-template-select';
import { customSubsections, levelChangeConfirmText } from '@/lib/om-change-level';
import {
  type SectionOverrides,
  emptySectionOverrides,
  resolveSectionTitle,
} from '@/lib/om-section-overrides';
import { canMoveCustomSibling } from '@/lib/om-section-numbering';
import { rebucketCustomSections, builderExtraMajors, isSoloPage } from '@/lib/om-custom-buckets';
import {
  addCustomShownEdit,
  changeLevelShownEdit,
  deleteCustomEdit,
  hideSectionsEdit,
  moveCustomEdit,
  zipBuilderEdit,
  builderEditState,
} from '@/lib/om-builder-edits';
import { localCopyWins, resolveDraftForLoad, type DraftLike } from '@/lib/om-draft-merge';
import {
  BASE_VERSION_PREFIX,
  blankFromIdentity,
  clearBlankUnsaved,
  dropLocalBookCopy,
  isBlankUnsaved,
  localCopyFingerprint,
  markCopyConfirmed,
  pictureCount,
  pruneLocalBookCopiesWithServer,
  setAsideLocalCopy,
  heldCopyNotice,
  clearHeldCopyNotice,
  readHeldCopyRaw,
} from '@/lib/om-local-book-cache';
import { IDENTITY_CHANGE_KEY } from '@/lib/om-book-identity';
import { applyHeldCopyToEditor, draftFromHeldCopy, heldCopyOffersKeep } from '@/lib/om-held-keep';
import { OmHeldCopyNotice } from './OmHeldCopyNotice';
import { bootDocumentNumberFromWindow } from '@/lib/om-draft-boot';
import {
  contextAfterLoad,
  isMissingManual,
  isOpenedFromManual,
  isServerKnown,
  needsServerHold,
  readBootContext,
  serverHoldMessage,
  serverKnownKey,
} from '@/lib/om-open-context';
import { applyLocalMediaMirror, saveLocalMediaMirror } from '@/lib/om-local-media';
import { applyMediaChangeMaterializingGaps } from '@/lib/om-outline-gap-media';
import { displayDensifiedFromState, notPrintedCustomIds } from '@/lib/om-major-headings';
import { handBackDeletedUnlocked, unlockConfirmText, unlockedTemplateIds, unlockTemplateSection } from '@/lib/om-unlock-template-section';
import {
  persistOmDraftLocal,
  isOmAutosaveOn,
  setMasterAutosaveLocked,
  OM_AUTOSAVE_EVENT,
  applyLocalDraftSidecars,
} from '@/lib/om-builder-autosave';
import { OM_SNAPSHOT_EVENT, type LiveCartaDraft } from '@/lib/om-official-snapshot';
import { fieldIdFromSectionNum } from '@/lib/om-parent-body';
import { setHiddenSectionIds } from '@/lib/om-visible-majors';
import { answerOpenBookProbes, createSaveNowResponder, markBookOpenedHere, requestSave } from '@/lib/om-open-book-save';
import { createSaveOverlayStore, saveOverlayOutcome } from '@/lib/om-save-overlay';
import { createSaveToneController, SAVE_FAILED_STATUS, type SaveTone } from '@/lib/om-save-status-tone';
import { OmSaveOverlayHost } from './OmSaveOverlay';
import {
  OM_CONTENT_EDITED_EVENT,
  OM_DISCARD_LOCAL_EVENT,
  OM_NEWER_COPY_EVENT,
  OM_SAVE_RESULT_EVENT,
  OM_SAVE_START_EVENT,
  OM_SERVER_VERSION_EVENT,
  versionWriteRunning,
  type ServerVersionDetail,
  clearOwedServerSave,
  dropOverwrittenOwedMark,
  hasOwedServerSave,
  LEGACY_PENDING_SERVER_SAVE_KEY,
  markOwedServerSave,
  owedCarriedByLocalCopy,
  owedServerSaveKey,
  recordOwedCarried,
  resultFromServerReply,
  runSaveCommand,
  type SaveResult,
} from '@/lib/om-save-command';
import { useSignedInEmail } from '@/lib/om-signed-in';
import { forgetRemovedCustoms, recordRemoved, recordRemovedCopy, recordRemovedUnder, removedItems, restoreRemoved, restoredEdit, restoreUndoAfterSave, restoreUndoStillValid, withRemovedAfter, withRemovedUnder, type RestoreUndoMark } from '@/lib/om-restore-removed';
import { markBuilderEdited } from '@/lib/om-builder-edited';
import { persistableDraftFingerprint } from '@/lib/om-persist-baseline';
import {
  decideLocalCopy,
  reconcileSavePayload,
  storedPayloadFromDraft,
  type OpenedSaveSlice,
  type SavedBookPayload,
} from '@/lib/om-save-payload';
import { OmMissingManual, type WorkingUnavailable } from './OmMissingManual';
import { MasterReadOnlyBar } from './MasterReadOnlyBar';
import { publishedOnYmd } from '@/lib/master-public-view';
import { SafetyLegendContext } from './om-safety-legend-context';
import { TablePrintContext, captionLookup, type TablePrintContextValue } from './om-table-print-context';
import {
  type OmBuilderContext,
  type FieldMap,
  type LoadedDraft,
  normalizeContext,
  defaultOpenMajors,
  defaultOpenSubs,
  applyDraftToState,
} from '@/lib/om-builder-model';
import { persistableBodyFontSize } from '@/lib/om-body-typo';
import {
  createDraftSaveRequestHandler,
  HELD_SAVE_MESSAGE,
  holdLiftAction,
  holdPollOutcome,
  NEWER_COPY_TITLE,
  NEWER_ELSEWHERE_MESSAGE,
  STALE_SAVE_MESSAGE,
  STALE_SAVE_STATUS,
  newerNoticeTakesFocus,
  type NewerNoticeTrigger,
  pendingSignInSave,
  markMissingOnServer,
  serverSaveBlocked,
  loadClockShift,
  type ServerClock,
} from '@/lib/om-held-save';
import { SUPERSEDED_CODE } from '@/lib/draft-number-guard';
import { BOOK_DELETED_CODE, BOOK_STALE_CODE } from '@/lib/book-access';
import { isOwner } from '@/lib/owner';
import { bookRole, looksPlaceholder } from '@/lib/om-book-role';
import { skipSilentMasterServerSave } from '@/lib/om-master-silent-save';
import { workingOf } from '@/lib/om-master-link';
import { stickyTopOffset } from '@/lib/om-section-text';

export type { OmBuilderContext };

/** What a stored copy opens as, for telling two copies apart (the same check AutoSave uses). */
function openedFingerprint(parsed: OmBuilderContext, draft: LoadedDraft): string {
  const noop = () => undefined;
  return persistableDraftFingerprint(
    applyDraftToState(parsed, draft, {
      setFields: noop,
      setMediaMap: noop,
      setCustomSections: noop,
      setCover: noop,
      setRevisionRows: noop,
      setCtx: noop,
      setSectionOverrides: noop,
    })
  );
}

function markServerKnown(documentNumber: string) {
  try {
    localStorage.setItem(serverKnownKey(documentNumber), '1');
  } catch {
    
  }
}

export function OmBuilder({ unsaved = false }: { unsaved?: boolean } = {}) {
  const [ctx, setCtx] = useState<OmBuilderContext | null>(null);
  const [checked, setChecked] = useState(false);
  // File > Blank document cleared this book here only: no AutoSave or owed save sends it until Save Draft.
  const blankPendingRef = useRef(false);
  const [missingDoc, setMissingDoc] = useState('');
  const [workingUnavailable, setWorkingUnavailable] = useState<WorkingUnavailable | null>(null);
  const [publishedOn, setPublishedOn] = useState('');
  // Opened without a definite answer from the server: AutoSave waits until the server confirms the book.
  const [serverHold, setServerHold] = useState<{ status: number | null; flagged: boolean } | null>(null);
  // The hold lifted, but the server copy was saved elsewhere after this tab's held save: stay, and say so.
  const [newerElsewhere, setNewerElsewhere] = useState(false);
  // This browser's copy had another template identity than the server copy: it was put aside on open.
  const [heldCopy, setHeldCopy] = useState<null | { kind: 'kept' | 'failed'; bytes: string | null; documentNumber: string; canKeep: boolean }>(null);
  const newerElsewhereRef = useRef(false);
  newerElsewhereRef.current = newerElsewhere;
  // Why the newer-elsewhere notice shows: the server refused a save as stale (another tab or computer
  // saved since this page loaded the book), rather than a held save the server answered late.
  const [staleSave, setStaleSave] = useState(false);
  // The last save was refused because a newer version was saved elsewhere (BOOK_STALE).
  const staleRefusedRef = useRef(false);
  // The stored version (server updatedAt) this page's book is based on: every draft save sends it as
  // baseVersion, and the server refuses (409 BOOK_STALE) when the book was saved elsewhere since.
  // The server version this page's copy is based on, and the book it belongs to (a number change in
  // this page starts a new book: no version until it opens or saves).
  const serverVersionRef = useRef<{ doc: string; version: string }>({ doc: '', version: '' });
  const newerNoticeRef = useRef<HTMLDivElement | null>(null);
  // What showed the newer-copy notice: it decides whether the notice takes focus.
  const newerTriggerRef = useRef<NewerNoticeTrigger>('save-command');
  // Don't save in the Leave dialog: this page's book was discarded, so nothing keeps or sends it again.
  const discardedRef = useRef(false);
  // Opened with changes kept in this browser that the server does not have yet: sent once on open.
  const [syncOnOpen, setSyncOnOpen] = useState(false);
  // The server refused the save because this revision is superseded: its message, shown in full.
  const [supersededMsg, setSupersededMsg] = useState('');
  // When this tab first kept a save in this browser during the hold (0: none).
  const heldSinceRef = useRef(0);
  const skipLocalOnLeaveRef = useRef(false);
  // The owed mark whose held work is on this screen: this tab's own held save, or the mark this
  // browser's copy carried when the book loaded from it. A landed save of this screen sent that work,
  // whoever's it is (see clearOwedServerSave). Each copy kept here records it (recordOwedCarried).
  const carriedOwedRef = useRef<{ doc: string; raw: string | null }>({ doc: '', raw: null });
  // An owed save is this person's: marked with their email, run and cleared only for them.
  const signedInEmail = useSignedInEmail();
  const emailRef = useRef(signedInEmail);
  emailRef.current = signedInEmail;
  // Called right after each copy this tab keeps here (written over the one that was there). Another
  // person's mark this screen does not carry goes: its held work was in the copy just written over.
  const keepCarried = useCallback((doc: string, savedAt: string) => {
    try {
      const c = carriedOwedRef.current;
      const carried = c.doc === doc ? c.raw : null;
      recordOwedCarried(doc, localStorage, carried, savedAt);
      dropOverwrittenOwedMark(doc, localStorage, emailRef.current, carried);
    } catch {
      
    }
  }, []);
  const [fields, setFields] = useState<FieldMap>(emptyFieldMap);
  const [customSections, setCustomSections] = useState<Record<number, CustomSection[]>>({});
  const [mediaMap, setMediaMap] = useState<MediaMap>({});
  const [cover, setCover] = useState<OmCoverData>(() => emptyCover());
  const [revisionRows, setRevisionRows] = useState<RevisionRow[]>([]);
  const [createdAt, setCreatedAt] = useState<string | undefined>(undefined);
  const [sectionOverrides, setSectionOverrides] = useState<SectionOverrides>(() => emptySectionOverrides());
  /**
   * After Restore all: the book as it was just before, for Undo, and the state it left (`after`, set
   * on the next render). Any later change to sections, overrides, text or images, or a Save Draft the server kept, drops it.
   */
  const [restoreAllUndo, setRestoreAllUndo] = useState<{
    count: number;
    customs: Record<number, CustomSection[]>;
    overrides: SectionOverrides;
    after?: RestoreUndoMark;
  } | null>(null);
  const [openMajors, setOpenMajors] = useState<Record<number, boolean>>(() => defaultOpenMajors());
  const [openSubs, setOpenSubs] = useState<Record<string, boolean>>(() => defaultOpenSubs());
  const [showPreview, setShowPreview] = useState(false);
  const [saveBusy, setSaveBusy] = useState(false);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [draftStatus, setDraftStatusText] = useState('');
  // One clear timer for the status line: a new status cancels the old one's clear, so an earlier
  // save's timer never wipes a newer message (a failed save's "Couldn't save." stays until the next save).
  const draftStatusTimerRef = useRef<number | undefined>(undefined);
  const setDraftStatus = useCallback((text: string) => {
    window.clearTimeout(draftStatusTimerRef.current);
    draftStatusTimerRef.current = undefined;
    setDraftStatusText(text);
  }, []);
  const clearDraftStatusLater = useCallback((ms: number) => {
    window.clearTimeout(draftStatusTimerRef.current);
    draftStatusTimerRef.current = window.setTimeout(() => {
      draftStatusTimerRef.current = undefined;
      setDraftStatusText('');
    }, ms);
  }, []);
  const previewRef = useRef<HTMLDivElement>(null);
  const mediaMapRef = useRef<MediaMap>({});
  const lastServerStampRef = useRef('');
  // The stored copy's stamp for the book on this page (from open or the last save), for Check.
  const serverSavedAtRef = useRef('');
  const serverBusyRef = useRef(false);
  const serverHoldRef = useRef(false);
  // Set with missingDoc and never cleared while mounted: postDraft reads it so no save recreates the book.
  const missingDocRef = useRef('');
  /** Persistable fingerprint after last pure open (or successful save). AutoSave skips when equal. */
  const loadedBaselineRef = useRef<string | null>(null);
  /** Current persistable fingerprint. Assigned during render; read by Close and the local backup. */
  const currentFingerprintRef = useRef<() => string>(() => '');
  // Keep my version put this browser's copy on screen: AutoSave leaves exactly that state alone. The
  // person's own Save (or any further edit of theirs) sends it. null: nothing is held back.
  const keptHoldRef = useRef<string | null>(null);
  // The book whose held copy Keep my version put on screen and no save has written yet.
  const keptHeldDocRef = useRef<string | null>(null);
  /** The server book's stored payload at open (or the last landed save). */
  const storedBookRef = useRef<SavedBookPayload | null>(null);
  /** GET /api/drafts/<doc> has finished for this open. */
  const bootDoneRef = useRef(false);
  /** Persistable slice (including ctx) at the last pure open or landed save, for reconciling a later save. */
  const openedSliceRef = useRef<OpenedSaveSlice | null>(null);
  const markMissing = useCallback((documentNumber: string) => {
    missingDocRef.current = documentNumber;
    setMissingDoc(documentNumber);
  }, []);
  /** The server copy this page is now based on (from open or a landed save), kept with the local copy. */
  const keepServerVersion = useCallback((documentNumber: string, version: string) => {
    serverVersionRef.current = { doc: documentNumber, version };
    try {
      if (version) localStorage.setItem(BASE_VERSION_PREFIX + documentNumber, version);
    } catch {
      // No localStorage: the version stays on this page only.
    }
  }, []);
  // A same-number field change rewrote the stored row: this page's copy is that row, so adopt its version.
  useEffect(() => {
    const onVersion = (e: Event) => {
      const d = (e as CustomEvent<ServerVersionDetail>).detail;
      if (!d?.version || d.documentNumber !== serverVersionRef.current.doc) return;
      keepServerVersion(d.documentNumber, d.version);
      if (d.updatedAt) serverSavedAtRef.current = d.updatedAt;
    };
    window.addEventListener(OM_SERVER_VERSION_EVENT, onVersion);
    return () => window.removeEventListener(OM_SERVER_VERSION_EVENT, onVersion);
  }, [keepServerVersion]);

  // The newer-copy notice is role=alert (announced) and the page hides its Unsaved strip while it
  // shows. It takes focus only after a refused Save Draft / Ctrl+S or the save run on open; after a
  // refused AutoSave the caret stays in the editor and typing goes on there.
  useEffect(() => {
    window.dispatchEvent(new CustomEvent(OM_NEWER_COPY_EVENT, { detail: newerElsewhere }));
    if (newerElsewhere && newerNoticeTakesFocus(newerTriggerRef.current)) newerNoticeRef.current?.focus({ preventScroll: false });
  }, [newerElsewhere]);
  useEffect(() => () => void window.dispatchEvent(new CustomEvent(OM_NEWER_COPY_EVENT, { detail: false })), []);

  useEffect(() => {
    mediaMapRef.current = mediaMap;
  }, [mediaMap]);

  useEffect(() => {
    setHiddenSectionIds(sectionOverrides.hidden || []);
  }, [sectionOverrides.hidden]);

  const persistLocalNow = useCallback((force = false) => {
    if (!ctx || discardedRef.current) return;
    // Nothing is written to this browser until the server copy has been read (GET /api/drafts/<doc>).
    if (!bootDoneRef.current) return;
    // Edited means the screen differs from the loaded book. A null baseline is treated as
    // edited so a book that never finished opening is not thrown away. No difference: no backup.
    if (!force) {
      const baseline = loadedBaselineRef.current;
      if (baseline != null && currentFingerprintRef.current() === baseline) return;
      if (!isOmAutosaveOn()) return;
    }
    try {
      // File > Blank document just replaced this book's copy here; the page leaving still shows the old book.
      if (!blankPendingRef.current && isBlankUnsaved((k) => localStorage.getItem(k), ctx.documentNumber)) return;
    } catch {
      // No localStorage: nothing to keep either.
    }
    const savedAt = new Date().toISOString();
    persistOmDraftLocal({
      documentNumber: ctx.documentNumber,
      ctx: { ...ctx, sectionOverrides },
      fields,
      customSections: rebucketCustomSections(customSections),
      mediaMap: mediaMapRef.current || mediaMap,
      cover,
      revisionRows,
      sectionOverrides,
      status: 'draft',
      savedAt,
    });
    keepCarried(ctx.documentNumber, savedAt);
  }, [ctx, fields, customSections, mediaMap, cover, revisionRows, sectionOverrides, keepCarried]);

  const snapshotRef = useRef<LiveCartaDraft | null>(null);
  snapshotRef.current = ctx
    ? {
        projectType: ctx.projectType,
        docType: ctx.docType || '',
        documentNumber: ctx.documentNumber,
        fields,
        customSections,
        sectionOverrides,
        cover,
        revisionRows,
        mediaMap: mediaMapRef.current || mediaMap,
      }
    : null;

  useEffect(() => {
    const onSnapshot = (event: Event) => {
      const detail = (event as CustomEvent<{ draft?: LiveCartaDraft | null }>).detail;
      if (!detail) return;
      detail.draft = snapshotRef.current;
    };
    window.addEventListener(OM_SNAPSHOT_EVENT, onSnapshot);
    return () => window.removeEventListener(OM_SNAPSHOT_EVENT, onSnapshot);
  }, [persistLocalNow]);

  const postDraftToServer = useCallback(
    async (silent: boolean): Promise<SaveResult> => {
      if (!ctx) return { kind: 'failed', reason: 'no-context' };
      if (discardedRef.current) return { kind: 'none' };
      if (serverBusyRef.current) return { kind: 'failed', reason: 'busy' };
      // A field change is rewriting the stored row: an AutoSave now would go on the old version and be
      // refused as stale. Skip it; the change it leaves behind schedules the next one.
      if (silent && versionWriteRunning()) return { kind: 'failed', reason: 'busy' };
      if (serverSaveBlocked(missingDocRef.current)) {
        // Refused: keep the work in this browser first, so "saved in this browser" is true.
        persistLocalNow(true);
        return { kind: 'failed', reason: 'missing-on-server' };
      }
      // Autosave is off on Masters: each silent save would go live for everyone. Explicit Save Draft only.
      if (skipSilentMasterServerSave(silent, ctx.documentNumber, ctx)) return { kind: 'none' };
      // When this save took its copy of the book: an owed save marked before it is paid once it lands.
      const copiedAt = Date.now();
      const liveMedia = mediaMapRef.current || mediaMap;
      let coverOut = await shrinkCoverImage(cover);
      if (String(coverOut.systemImageDataUrl || '').length > 400_000) {
        const smaller = await compressDataUrl(String(coverOut.systemImageDataUrl || ''), {
          maxEdge: 1200,
          quality: 0.68,
        });
        if (smaller.startsWith('data:image') && smaller.length < String(coverOut.systemImageDataUrl || '').length) {
          coverOut = { ...coverOut, systemImageDataUrl: smaller };
        }
      }
      if (coverOut.systemImageDataUrl !== cover.systemImageDataUrl) setCover(coverOut);
      const savedAt = new Date().toISOString();
      const currentSlice: OpenedSaveSlice = {
        fields,
        customSections,
        sectionOverrides,
        cover,
        revisionRows,
        mediaMap: liveMedia,
        ctxPersist: {
          documentNumber: ctx.documentNumber,
          projectType: ctx.projectType,
          docType: ctx.docType,
          wetTemplateId: ctx.wetTemplateId,
          psTemplateId: ctx.psTemplateId,
          wspTemplateId: ctx.wspTemplateId,
          blankDocument: ctx.blankDocument,
          ...(ctx.sourceOutline ? { sourceOutline: true as const } : {}),
          ...(persistableBodyFontSize(ctx.bodyFontSize)
            ? { bodyFontSize: persistableBodyFontSize(ctx.bodyFontSize) }
            : {}),
        },
        ctx: { ...ctx, sectionOverrides },
      };
      const stored = storedBookRef.current;
      const opened = openedSliceRef.current;
      let bodyFields = fields;
      let bodyCustoms = rebucketCustomSections(customSections);
      let bodyOverrides = sectionOverrides;
      let bodyCtx: Record<string, unknown> = { ...ctx, sectionOverrides };
      let bodyMedia = liveMedia;
      let bodyCover = coverOut;
      let bodyRevisions = revisionRows;
      let reconciledStored: SavedBookPayload | null = null;
      if (stored && opened && !blankPendingRef.current) {
        const reconciled = reconcileSavePayload({ stored, opened, current: currentSlice });
        bodyFields = reconciled.fields;
        bodyCustoms = rebucketCustomSections(reconciled.customSections as typeof customSections);
        bodyOverrides = reconciled.sectionOverrides as typeof sectionOverrides;
        bodyCtx = { ...reconciled.ctx, sectionOverrides: bodyOverrides };
        bodyMedia = (reconciled.mediaMap as typeof liveMedia) || liveMedia;
        bodyCover = (reconciled.cover as typeof coverOut) ?? coverOut;
        bodyRevisions = (reconciled.revisionRows as typeof revisionRows) ?? revisionRows;
        // Becomes the stored book only once the server has kept this save (below).
        reconciledStored = reconciled;
      }
      persistOmDraftLocal({
        documentNumber: ctx.documentNumber,
        ctx: bodyCtx,
        fields: bodyFields,
        customSections: bodyCustoms,
        mediaMap: bodyMedia,
        cover: bodyCover,
        revisionRows: bodyRevisions,
        sectionOverrides: bodyOverrides,
        status: 'draft',
        savedAt,
      });
      keepCarried(ctx.documentNumber, savedAt);
      // The copy kept here for this save; once the server has all of it, it may be dropped later.
      let sentCopy: string | null = null;
      try {
        sentCopy = localCopyFingerprint(localStorage, ctx.documentNumber);
      } catch {
        sentCopy = null;
      }
      let serverMedia = await shrinkMediaMapForSave(bodyMedia);
      const serverPayload: Record<string, unknown> = {
        documentNumber: ctx.documentNumber,
        ctx: bodyCtx,
        fields: bodyFields,
        customSections: bodyCustoms,
        mediaMap: serverMedia,
        cover: bodyCover,
        revisionRows: bodyRevisions,
        sectionOverrides: bodyOverrides,
        status: 'draft' as const,
        savedAt,
      };
      // Save Draft of a Blank document names the identity it changes, so the server accepts the switch.
      if (!silent && blankPendingRef.current) {
        try {
          const from = blankFromIdentity((k) => localStorage.getItem(k), ctx.documentNumber);
          if (from) serverPayload[IDENTITY_CHANGE_KEY] = from;
        } catch {
          // No localStorage: no change is named, and the server keeps the book's identity.
        }
      }
      // Master saves carry the stamp they were loaded at so a stale tab cannot overwrite a republish.
      if (bookRole(ctx.documentNumber, ctx) === 'master') {
        if (serverSavedAtRef.current) serverPayload.baseUpdatedAt = serverSavedAtRef.current;
      } else if (
        serverVersionRef.current.version &&
        serverVersionRef.current.doc === ctx.documentNumber &&
        !(newerElsewhereRef.current && !silent)
      ) {
        // Every other book carries the version it was based on, so a stale tab cannot save over a
        // newer copy. Not when the person chose Keep my version on the newer-copy notice: theirs wins.
        serverPayload.baseVersion = serverVersionRef.current.version;
      }
      const withoutMedia = JSON.stringify({ ...serverPayload, mediaMap: {} }).length;
      serverMedia = dropOversizedDraftImages(serverMedia, Math.max(80_000, 3_200_000 - withoutMedia));
      serverPayload.mediaMap = serverMedia;
      if (JSON.stringify(serverPayload).length > 3_400_000) {
        serverPayload.cover = { ...bodyCover, systemImageDataUrl: '' };
      }
      const allPicturesSent =
        pictureCount(serverPayload.mediaMap as MediaMap) === pictureCount(liveMedia) &&
        String((serverPayload.cover as OmCoverData).systemImageDataUrl || '') === String(bodyCover.systemImageDataUrl || '');
      // Once a server save is attempted, uploaded PDFs may be referenced by a draft: stop auto-deleting them.
      markPdfBlobsSaved();
      const send = async (payload: typeof serverPayload) => {
        const res = await fetch('/api/drafts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
          redirect: 'manual',
        });
        if (res.type === 'opaqueredirect' || res.status === 401 || res.status === 302 || res.status === 307) {
          return {
            res,
            needsAuth: true,
            data: { error: 'Sign in again, then Save Draft. This browser copy is safe.' },
          };
        }
        const raw = await res.text();
        let data: { ok?: boolean; error?: string; source?: string; code?: string; savedAt?: string; updatedAt?: string; serverVersion?: string } = {};
        let needsAuth = false;
        try {
          data = raw ? JSON.parse(raw) : {};
        } catch {
          const signedOut = raw.trim().startsWith('<');
          needsAuth = signedOut;
          data = {
            error: signedOut
              ? 'Sign in again, then Save Draft. This browser copy is safe.'
              : raw.replace(/\s+/g, ' ').slice(0, 180),
          };
        }
        return { res, data, needsAuth };
      };
      const paid = () => {
        try {
          const carried = carriedOwedRef.current;
          clearOwedServerSave(
            ctx.documentNumber,
            localStorage,
            copiedAt,
            emailRef.current,
            carried.doc === ctx.documentNumber ? carried.raw : null
          );
        } catch {
          // No localStorage: nothing was recorded as owed either.
        }
      };
      const goSignIn = () => {
        try {
          const doc = ctx.documentNumber;
          markOwedServerSave(doc, localStorage, Date.now(), emailRef.current);
          // The copy kept here at the start of this save holds the work this mark is for.
          const raw = localStorage.getItem(owedServerSaveKey(doc));
          carriedOwedRef.current = { doc, raw };
          recordOwedCarried(doc, localStorage, raw, savedAt);
        } catch {
          
        }
        const back = window.location.pathname + window.location.search;
        window.location.assign('/login?callbackUrl=' + encodeURIComponent(back || '/om-builder'));
      };
      const stamp = JSON.stringify({
        n: ctx.documentNumber,
        fields,
        customSections,
        cover: coverOut,
        revisionRows,
        sectionOverrides,
      });
      if (silent && stamp === lastServerStampRef.current) return { kind: 'saved', drive: false };
      serverBusyRef.current = true;
      // Set once the server keeps the book; a Save Draft the server kept with the restored book ends Restore all's Undo.
      let kept = false;
      try {
        const first = await send(serverPayload);
        let { res, data } = first;
        const { needsAuth } = first;
        if (needsAuth) {
          goSignIn();
          return { kind: 'needs-sign-in' };
        }
        const tooBig =
          res.status === 413 ||
          /too large|payload|entity too large/i.test(String(data.error || ''));
        if (!res.ok && tooBig) {
          const textOnly = {
            ...serverPayload,
            mediaMap: dropOversizedDraftImages(serverPayload.mediaMap as MediaMap, 1),
            cover: { ...(serverPayload.cover as OmCoverData), systemImageDataUrl: '' },
          };
          const retry = await send(textOnly);
          res = retry.res;
          data = retry.data;
          if (retry.needsAuth) {
            goSignIn();
            return { kind: 'needs-sign-in' };
          }
          if (res.ok && data.ok) {
            kept = true;
            if (reconciledStored) storedBookRef.current = reconciledStored;
            lastServerStampRef.current = stamp;
            serverSavedAtRef.current = String(data.updatedAt || data.savedAt || '');
            if (data.serverVersion) keepServerVersion(ctx.documentNumber, String(data.serverVersion));
            markServerKnown(ctx.documentNumber);
            paid();
            if (!silent) {
              blankPendingRef.current = false;
              clearBlankUnsaved(localStorage, ctx.documentNumber);
            }
            setDraftStatus(
              silent
                ? 'AutoSaved text. Pictures stayed in this browser.'
                : 'Book text saved. Pictures were too large for one upload and stayed in this browser.'
            );
            clearDraftStatusLater(8000);
            return resultFromServerReply({ ok: res.ok, status: res.status, data, textOnly: true });
          }
        }
        if (res.ok && data.ok) {
          kept = true;
          if (reconciledStored) storedBookRef.current = reconciledStored;
          lastServerStampRef.current = stamp;
          serverSavedAtRef.current = String(data.updatedAt || data.savedAt || '');
          if (data.serverVersion) keepServerVersion(ctx.documentNumber, String(data.serverVersion));
          markServerKnown(ctx.documentNumber);
          paid();
          setSupersededMsg('');
          // The copy Keep my version put back is saved now: it no longer needs offering on the next open.
          if (keptHeldDocRef.current === ctx.documentNumber) {
            keptHeldDocRef.current = null;
            clearHeldCopyNotice(localStorage, ctx.documentNumber, 'restored');
          }
          try {
            if (allPicturesSent) markCopyConfirmed(localStorage, ctx.documentNumber, sentCopy);
            if (!silent) {
              blankPendingRef.current = false;
              clearBlankUnsaved(localStorage, ctx.documentNumber);
            }
          } catch {
            // No localStorage: nothing recorded.
          }
          const onDrive = data.source === 'drive' || data.source === 'both';
          const masterLive =
            !silent &&
            isOwner(emailRef.current) &&
            bookRole(ctx.documentNumber, ctx) === 'master';
          setDraftStatus(
            !allPicturesSent
              ? silent
                ? 'AutoSaved text. Pictures stayed in this browser.'
                : 'Book text saved. Pictures were too large for one upload and stayed in this browser.'
              : masterLive
                ? 'Saved: live for everyone.'
                : onDrive
                  ? silent
                    ? 'AutoSaved to Google Drive'
                    : 'Draft saved to Google Drive.'
                  : silent
                    ? 'AutoSaved'
                    : 'Draft saved. Open this number again any time.'
          );
          clearDraftStatusLater(!allPicturesSent || !silent ? 8000 : 4000);
          return resultFromServerReply({ ok: res.ok, status: res.status, data });
        }
        // An HTTP-OK reply with data.ok false is not a server save either: browser-only.
        const result = resultFromServerReply({ ok: res.ok, status: res.status, data });
        // An unnumbered book this account cannot see: the same as a book gone from the server.
        // Deleted since this page opened it (or an unnumbered book this account cannot see): the
        // book is gone, and this save did not bring it back. The changes stay in this browser.
        if (res.status === 404 && (looksPlaceholder(ctx.documentNumber) || data.code === BOOK_DELETED_CODE)) {
          if (data.code === BOOK_DELETED_CODE) staleRefusedRef.current = true;
          markMissingOnServer(ctx.documentNumber, { persistLocal: (force) => persistLocalNow(force), markMissing });
          return result;
        }
        // Saved elsewhere since this page loaded the book: nothing was written. The changes stay on
        // screen and in this browser; the notice offers the newer copy or Save Draft to keep these.
        if (res.status === 409 && data.code === BOOK_STALE_CODE) {
          staleRefusedRef.current = true;
          if (!newerElsewhereRef.current) newerTriggerRef.current = silent ? 'autosave' : 'save-command';
          setStaleSave(true);
          setNewerElsewhere(true);
          setDraftStatus(STALE_SAVE_STATUS);
          return resultFromServerReply({ ok: res.ok, status: res.status, data });
        }
        // Superseded: the full message goes in the banner; the status line keeps it short.
        if (data.code === 'MASTER_STALE' && data.error) {
          setDraftStatus(String(data.error));
          clearDraftStatusLater(8000);
          return resultFromServerReply({ ok: res.ok, status: res.status, data });
        }
                const superseded = data.code === SUPERSEDED_CODE && !!data.error;
        if (superseded) setSupersededMsg(data.error || '');
        // A failed save says so and stays (red) until the next save lands.
        setDraftStatus(
          result.kind !== 'browser-only'
            ? ''
            : SAVE_FAILED_STATUS + ' ' + (superseded ? 'Saved in this browser only.' : 'Saved in this browser only. ' + result.reason)
        );
        if (result.kind !== 'browser-only') clearDraftStatusLater(8000);
        return result;
      } catch {
        setDraftStatus(SAVE_FAILED_STATUS + ' Saved in this browser only (server unreachable).');
        return { kind: 'browser-only', reason: 'The server could not be reached.' };
      } finally {
        serverBusyRef.current = false;
        // `bodyCustoms` / `bodyOverrides` here are the ones this save sent (reconciled when a stored book is open).
        const openedAfter: OpenedSaveSlice = {
          fields,
          customSections,
          sectionOverrides,
          cover: coverOut,
          revisionRows,
          mediaMap: liveMedia,
          ctxPersist: {
            documentNumber: ctx.documentNumber,
            projectType: ctx.projectType,
            docType: ctx.docType,
            wetTemplateId: ctx.wetTemplateId,
            psTemplateId: ctx.psTemplateId,
            wspTemplateId: ctx.wspTemplateId,
            blankDocument: ctx.blankDocument,
            ...(ctx.sourceOutline ? { sourceOutline: true as const } : {}),
            ...(persistableBodyFontSize(ctx.bodyFontSize)
              ? { bodyFontSize: persistableBodyFontSize(ctx.bodyFontSize) }
              : {}),
          },
          ctx: { ...ctx, sectionOverrides },
        };
        loadedBaselineRef.current = persistableDraftFingerprint(openedAfter);
        keptHoldRef.current = null;
        // A save the server did not keep leaves the opened slice as it was, so the next save still
        // sends this edit on top of the stored book.
        if (kept) openedSliceRef.current = openedAfter;
        setRestoreAllUndo((undo) => restoreUndoAfterSave(undo, { silent, kept, sent: { customs: bodyCustoms, overrides: bodyOverrides } }));
      }
    },
    [ctx, fields, customSections, mediaMap, cover, revisionRows, sectionOverrides, persistLocalNow, keepCarried, setDraftStatus, clearDraftStatusLater, markMissing, keepServerVersion]
  );

  // Every server save (Save Draft, Ctrl/Cmd+S, AutoSave, the other saves) colours the status line:
  // green 2 s on a confirmed save (then a 300 ms fade), red after a failed one until the next save lands.
  // Surface the open book role for page chrome (amber unsaved strip skips Masters).
  useEffect(() => {
    if (!ctx) {
      delete document.documentElement.dataset.omBookRole;
      return;
    }
    document.documentElement.dataset.omBookRole = bookRole(ctx.documentNumber, ctx);
    return () => {
      delete document.documentElement.dataset.omBookRole;
    };
  }, [ctx]);

  // Masters: force autosave off (PLAN §2b / spec §7.1) and show muted Unsaved changes while dirty.
  useEffect(() => {
    const isMaster = !!(ctx && bookRole(ctx.documentNumber, ctx) === 'master');
    setMasterAutosaveLocked(isMaster);
    return () => setMasterAutosaveLocked(false);
  }, [ctx]);
  useEffect(() => {
    if (!ctx || bookRole(ctx.documentNumber, ctx) !== 'master') return;
    if (unsaved) setDraftStatus('Unsaved changes');
  }, [unsaved, ctx, setDraftStatus]);

  const [saveTone, setSaveTone] = useState<SaveTone>(null);
  const [saveToneCtl] = useState(() => createSaveToneController({ onChange: setSaveTone }));
  useEffect(() => () => saveToneCtl.dispose(), [saveToneCtl]);
  const postDraft = useCallback(
    async (silent: boolean): Promise<SaveResult> => {
      const result = await postDraftToServer(silent);
      saveToneCtl.report(result);
      return result;
    },
    [postDraftToServer, saveToneCtl]
  );

  useEffect(() => {
    if (!ctx || !checked) return;
    const t = window.setTimeout(() => persistLocalNow(), 500);
    return () => window.clearTimeout(t);
  }, [ctx, checked, persistLocalNow]);

  // The persistable fingerprint of what is on screen now (set during render, so a listener or timer reads current state).
  const fingerprintOf = (media: MediaMap) =>
    ctx
      ? persistableDraftFingerprint({
          fields,
          customSections,
          sectionOverrides,
          cover,
          revisionRows,
          mediaMap: media,
          ctxPersist: {
            documentNumber: ctx.documentNumber,
            projectType: ctx.projectType,
            docType: ctx.docType,
            wetTemplateId: ctx.wetTemplateId,
            psTemplateId: ctx.psTemplateId,
            wspTemplateId: ctx.wspTemplateId,
            blankDocument: ctx.blankDocument,
            ...(ctx.sourceOutline ? { sourceOutline: true as const } : {}),
            ...(persistableBodyFontSize(ctx.bodyFontSize)
              ? { bodyFontSize: persistableBodyFontSize(ctx.bodyFontSize) }
              : {}),
          },
        })
      : '';
  currentFingerprintRef.current = () => fingerprintOf(mediaMapRef.current || mediaMap);
  // The screen versus the loaded book. Button edits change this and never fire input.
  // A null baseline fails safe and is treated as edited. The render's media state is the
  // screen; the ref can still be the previous one until its effect.
  const loadedBaseline = loadedBaselineRef.current;
  const contentEdited = loadedBaseline == null || fingerprintOf(mediaMap) !== loadedBaseline;
  // Leaving also covers work the fingerprint does not: a Blank document not saved yet, and a
  // save still owed to the server. Those set the page's unsaved flag with the screen unchanged.
  const leaveUnsaved = contentEdited || unsaved;
  useEffect(() => {
    window.dispatchEvent(new CustomEvent(OM_CONTENT_EDITED_EVENT, { detail: leaveUnsaved }));
  }, [leaveUnsaved]);
  // True while the screen is still exactly the version Keep my version put back: nothing automatic
  // (AutoSave timer, AutoSave toggle, an owed save) sends it. The person's own Save, or a further edit, does.
  const keptHeldBackRef = useRef<() => boolean>(() => false);
  keptHeldBackRef.current = () => keptHoldRef.current !== null && currentFingerprintRef.current() === keptHoldRef.current;

  // The server save this book still owes (held, or left at sign-in): run it once per open book when
  // there is no hold. Its key stays until a server save of this book lands (see postDraft).
  const owedRunForRef = useRef('');
  useEffect(() => {
    if (!ctx || !checked || newerElsewhere) return;
    const doc = ctx.documentNumber;
    let owed = false;
    try {
      // A save owed in the old per-tab value moves to this book's own key.
      if (sessionStorage.getItem(LEGACY_PENDING_SERVER_SAVE_KEY) === doc.trim()) {
        markOwedServerSave(doc, localStorage, Date.now(), signedInEmail);
        sessionStorage.removeItem(LEGACY_PENDING_SERVER_SAVE_KEY);
      }
      // Another person's owed save (shared browser) is left alone: not run, not cleared.
      owed = hasOwedServerSave(doc, (k) => localStorage.getItem(k), undefined, signedInEmail);
    } catch {
      owed = false;
    }
    const next = pendingSignInSave({ pending: owed ? doc : '', documentNumber: doc, held: !!serverHold });
    if (next === 'none') return;
    // Paused for the server: the owed save waits (it stays owed for the reload after a 200).
    if (next === 'hold') {
      setDraftStatus(HELD_SAVE_MESSAGE);
      return;
    }
    if (owedRunForRef.current === doc) return;
    // A Blank document not saved yet is not sent for an older owed save; Save Draft sends it.
    if (blankPendingRef.current) return;
    // The version Keep my version put back is the person's to save: it is not sent for an owed save.
    if (keptHeldBackRef.current()) return;
    owedRunForRef.current = doc;
    // Through the save command, so the page hears the result (unsaved flag) and a new hold holds it again.
    void runSaveCommandRef.current();
  }, [ctx, checked, serverHold, signedInEmail, newerElsewhere, setDraftStatus]);

  // Read by window listeners; set during render so it is current before any effect of this commit runs.
  serverHoldRef.current = !!serverHold;
  const persistLocalRef = useRef(persistLocalNow);
  persistLocalRef.current = persistLocalNow;

  // Set during render too: the owed-save effect above runs the save command in the same commit that
  // first sets ctx, and must not get the previous render's postDraft (no ctx yet).
  const postDraftRef = useRef(postDraft);
  postDraftRef.current = postDraft;

  // The one save command (Save Draft, Ctrl+S, Leave dialog, Save & Close, Copy): every caller goes
  // through 'mci-om-save-draft-now', so they share one busy guard and the hold / missing checks.
  const hasCtxRef = useRef(false);
  hasCtxRef.current = !!ctx;
  const saveRunningRef = useRef(false);
  const runSaveCommandRef = useRef<(req?: { manual?: boolean }) => Promise<SaveResult>>(async () => ({ kind: 'failed', reason: 'no-context' }));
  // The save overlay (spec rev1): only a save the user asked for opens it, never AutoSave.
  const [saveOverlay] = useState(() =>
    createSaveOverlayStore({
      reducedMotion: () =>
        typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
    })
  );
  useEffect(() => () => saveOverlay.controller.dispose(), [saveOverlay]);
  runSaveCommandRef.current = async (req) => {
    const overlayId = req?.manual ? saveOverlay.controller.start() : undefined;
    staleRefusedRef.current = false;
    saveRunningRef.current = true;
    setSaveBusy(true);
    setDraftStatus('');
    saveToneCtl.begin();
    window.dispatchEvent(new CustomEvent(OM_SAVE_START_EVENT));
    const doc = ctx?.documentNumber || '';
    let result: SaveResult = { kind: 'failed', reason: 'no-context' };
    try {
      result = await runSaveCommand({
        hasContext: () => hasCtxRef.current,
        isMissing: () => serverSaveBlocked(missingDocRef.current),
        isHeld: () => serverHoldRef.current,
        persistLocal: (force) => persistLocalRef.current(force),
        post: () => postDraftRef.current(false),
        markPending: () => {
          try {
            if (doc) {
              markOwedServerSave(doc, localStorage, Date.now(), emailRef.current);
              // This screen holds the work of that mark: keep the copy here again, saying so.
              carriedOwedRef.current = { doc, raw: localStorage.getItem(owedServerSaveKey(doc)) };
              persistLocalRef.current(true);
            }
            if (!heldSinceRef.current) heldSinceRef.current = Date.now();
          } catch {
            // No localStorage: the unsaved flag still stays on.
          }
        },
      });
      if (result.kind === 'held') {
        setDraftStatus(HELD_SAVE_MESSAGE);
        clearDraftStatusLater(8000);
      }
      if (result.kind === 'saved' || result.kind === 'saved-text-only') {
        setNewerElsewhere(false);
        setStaleSave(false);
      }
      return result;
    } catch {
      persistLocalRef.current(true);
      result = { kind: 'failed', reason: 'error' };
      return result;
    } finally {
      saveRunningRef.current = false;
      setSaveBusy(false);
      // A save refused as stale is not a connection problem: the newer-version notice says what happened.
      if (overlayId !== undefined)
        saveOverlay.controller.finish(staleRefusedRef.current ? 'quiet' : saveOverlayOutcome(result), overlayId);
      window.dispatchEvent(new CustomEvent(OM_SAVE_RESULT_EVENT, { detail: result }));
    }
  };

  useEffect(() => {
    const retryTimers = new Set<number>();
    const later = (fn: () => void, ms: number) => {
      const t = window.setTimeout(() => {
        retryTimers.delete(t);
        fn();
      }, ms);
      retryTimers.add(t);
    };
    // If another save is in flight, retry so the request is not dropped silently. While AutoSave is
    // paused for the server, the save stays in this browser.
    const onSave = createDraftSaveRequestHandler({
      isHeld: () => serverHoldRef.current,
      isBusy: () => serverBusyRef.current || versionWriteRunning(),
      save: () => void postDraftRef.current(false),
      onHeld: () => {
        persistLocalRef.current(true);
        setDraftStatus(HELD_SAVE_MESSAGE);
        clearDraftStatusLater(8000);
      },
      onGaveUp: () => {
        setDraftStatus('Saved in this browser only. Another save was still running; click Save Draft.');
        clearDraftStatusLater(8000);
      },
      later,
    });
    const saveNow = createSaveNowResponder(
      () => serverBusyRef.current || saveRunningRef.current || versionWriteRunning(),
      (req) => runSaveCommandRef.current(req),
      () => persistLocalRef.current(true)
    );
    window.addEventListener('mci-om-save-draft', onSave);
    window.addEventListener('mci-om-save-draft-now', saveNow.onSaveNow);
    return () => {
      window.removeEventListener('mci-om-save-draft', onSave);
      window.removeEventListener('mci-om-save-draft-now', saveNow.onSaveNow);
      // Unmount: stop Save Draft retries and any save-now request still waiting for an in-flight save.
      for (const t of retryTimers) window.clearTimeout(t);
      retryTimers.clear();
      saveNow.dispose();
    };
    // Both handlers read postDraftRef, so this runs once per mount and the cleanup means unmount.
  }, [setDraftStatus, clearDraftStatusLater]);

  // Tell a dashboard in another tab that this book is open here, so it does not rename it underneath us.
  const openDocNumber = ctx?.documentNumber || '';
  useEffect(() => {
    if (!openDocNumber) return;
    markBookOpenedHere(openDocNumber);
    return answerOpenBookProbes(() => openDocNumber);
  }, [openDocNumber]);

  // Don't save (Leave dialog): drop this book's copy in this browser and stop every save still to
  // come from this page (AutoSave timer, leaving-page copy), so the discarded changes never return.
  useEffect(() => {
    if (!openDocNumber) return;
    const onDiscard = () => {
      discardedRef.current = true;
      skipLocalOnLeaveRef.current = true;
      try {
        clearOwedServerSave(openDocNumber, localStorage, Date.now(), emailRef.current);
        dropLocalBookCopy(localStorage, openDocNumber);
      } catch {
        // No localStorage: nothing was kept here to drop.
      }
    };
    window.addEventListener(OM_DISCARD_LOCAL_EVENT, onDiscard);
    return () => window.removeEventListener(OM_DISCARD_LOCAL_EVENT, onDiscard);
  }, [openDocNumber]);

  // Opened with changes kept in this browser that never reached the server (the page closed or
  // reloaded before AutoSave sent them): show them as unsaved and, with AutoSave on, send them now.
  useEffect(() => {
    if (!syncOnOpen || !ctx || !checked) return;
    setSyncOnOpen(false);
    markBuilderEdited();
    if (!isOmAutosaveOn() || serverHoldRef.current || newerElsewhereRef.current || blankPendingRef.current) return;
    if (serverSaveBlocked(missingDocRef.current)) return;
    void runSaveCommandRef.current();
  }, [syncOnOpen, ctx, checked]);

  useEffect(() => {
    if (!ctx || !checked || serverHold || newerElsewhere) return;
    if (!isOmAutosaveOn()) return;
    const t = window.setTimeout(() => {
      if (blankPendingRef.current || discardedRef.current) return;
      // Structural gate: AutoSave only when persistable state differs from the loaded snapshot.
      // Open-time setters that leave stored bytes intact never POST; user edits do.
      const baseline = loadedBaselineRef.current;
      if (baseline != null) {
        const now = currentFingerprintRef.current();
        if (now === baseline) return;
        // Keep my version's state is the person's to save: AutoSave waits for a further edit of theirs.
        if (keptHoldRef.current !== null) {
          if (now === keptHoldRef.current) return;
          keptHoldRef.current = null;
        }
      }
      void postDraft(true);
    }, 10000);
    return () => window.clearTimeout(t);
  }, [ctx, checked, serverHold, newerElsewhere, fields, customSections, cover, revisionRows, sectionOverrides, mediaMap, postDraft]);

  // Ask the server again while on hold: a 200 turns AutoSave on, a 404 for a known book shows it as missing.
  useEffect(() => {
    if (!serverHold || !openDocNumber) return;
    let stop = false;
    const t = window.setInterval(async () => {
      try {
        const sentAt = Date.now();
        const res = await fetch('/api/drafts/' + encodeURIComponent(openDocNumber));
        const clock: ServerClock = { serverDate: res.headers?.get('date'), sentAt, receivedAt: Date.now() };
        if (stop) return;
        const known =
          res.status === 404 &&
          (serverHold.flagged || isServerKnown(openDocNumber, (k) => localStorage.getItem(k)));
        const outcome = holdPollOutcome(res.status, known);
        if (outcome === 'reload') {
          markServerKnown(openDocNumber);
          if (heldSinceRef.current) {
            const data = (await res.json().catch(() => null)) as { draft?: { updatedAt?: string; savedAt?: string } } | null;
            if (stop) return;
            if (holdLiftAction(heldSinceRef.current, data?.draft?.updatedAt || data?.draft?.savedAt, clock) === 'warn') {
              // Saved elsewhere after this tab's held save: a reload would drop what is on screen.
              newerTriggerRef.current = 'hold-lift';
              setNewerElsewhere(true);
              setServerHold(null);
              return;
            }
          }
          // Load the server copy properly instead of saving over it from what was painted here.
          window.location.reload();
        } else if (outcome === 'missing') {
          // ctx stays set from the hold; markMissing blocks every server save from here on. The work
          // is kept in this browser first (even with AutoSave off), so the screen's message is true.
          markMissingOnServer(openDocNumber, { persistLocal: (force) => persistLocalRef.current(force), markMissing });
          setServerHold(null);
        } else if (outcome === 'release') {
          setServerHold(null);
        } else {
          setServerHold((h) => (h ? { ...h, status: res.status } : h));
        }
      } catch {
        
      }
    }, 15000);
    return () => {
      stop = true;
      window.clearInterval(t);
    };
  }, [serverHold, openDocNumber, markMissing]);

  useEffect(() => {
    const onHide = () => {
      if (!skipLocalOnLeaveRef.current) persistLocalNow();
    };
    window.addEventListener('beforeunload', onHide);
    window.addEventListener('pagehide', onHide);
    const onVis = () => {
      if (document.visibilityState === 'hidden' && !skipLocalOnLeaveRef.current) persistLocalNow();
    };
    document.addEventListener('visibilitychange', onVis);
    const onToggle = () => {
      if (!isOmAutosaveOn() || serverHoldRef.current || newerElsewhereRef.current || blankPendingRef.current) return;
      if (keptHeldBackRef.current()) return;
      // Turning AutoSave on writes only when the screen differs from the loaded book.
      const baseline = loadedBaselineRef.current;
      if (baseline != null && currentFingerprintRef.current() === baseline) return;
      void postDraft(true);
    };
    window.addEventListener(OM_AUTOSAVE_EVENT, onToggle);
    return () => {
      window.removeEventListener('beforeunload', onHide);
      window.removeEventListener('pagehide', onHide);
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener(OM_AUTOSAVE_EVENT, onToggle);
    };
  }, [persistLocalNow, postDraft]);

  useEffect(() => {
    let cancelled = false;
    async function boot() {
      try {
        const bootDoc = bootDocumentNumberFromWindow();
        blankPendingRef.current = isBlankUnsaved((k) => localStorage.getItem(k), bootDoc || '');
        // A stored context written for another manual (another tab, a bookmark, a reload) is not used:
        // the opened manual's own saved details are. A launcher's one-time mark is used up here.
        const boot0 = readBootContext(bootDoc, localStorage);
        if (!boot0) {
          if (!cancelled) { bootDoneRef.current = true; setChecked(true); }
          return;
        }
        const rawCtx: Record<string, unknown> | null = boot0.ctx;
        const launched = boot0.launched;
        const firstCtx = rawCtx ? normalizeContext(rawCtx) : null;
        if (!rawCtx || !firstCtx) {
          if (!cancelled) { bootDoneRef.current = true; setChecked(true); }
          return;
        }
        const openedCtx: Record<string, unknown> = rawCtx;
        let parsed: OmBuilderContext = firstCtx;
        let localDraft: DraftLike | null = null;
        let localSavedAt: unknown = undefined;
        try {
          const draftRaw = localStorage.getItem('mci_om_draft_' + parsed.documentNumber);
          if (draftRaw) localDraft = JSON.parse(draftRaw);
          localSavedAt = localDraft?.savedAt;
        } catch {
          localDraft = null;
        }
        localDraft = applyLocalDraftSidecars(parsed.documentNumber, localDraft);
        if (localDraft) {
          localDraft = {
            ...localDraft,
            mediaMap: applyLocalMediaMirror(parsed.documentNumber, localDraft.mediaMap),
          };
        }
        const paint = (draft: LoadedDraft | null) => {
          const opened = applyDraftToState(parsed, draft, {
            setFields,
            setMediaMap,
            setCustomSections,
            setCover,
            setRevisionRows,
            setCtx,
            setSectionOverrides,
          });
          loadedBaselineRef.current = persistableDraftFingerprint(opened);
          openedSliceRef.current = { ...opened, ctx: { ...(parsed as unknown as Record<string, unknown>) } };
          setCreatedAt(draft?.createdAt);
          const dctx = (draft?.ctx || {}) as {
            projectType?: string;
            docType?: string;
            wetTemplateId?: string;
            psTemplateId?: string;
            wspTemplateId?: string;
            blankDocument?: boolean;
            sourceOutline?: unknown;
          };
          const pt = dctx.projectType || parsed.projectType;
          const dt = dctx.docType || parsed.docType;
          const wetId = dctx.wetTemplateId || parsed.wetTemplateId;
          const psId = dctx.psTemplateId || parsed.psTemplateId;
          const wspId = dctx.wspTemplateId || parsed.wspTemplateId;
          const blank = !!(dctx.blankDocument ?? parsed.blankDocument);
          const srcOut = dctx.sourceOutline ?? parsed.sourceOutline;
          setOpenMajors(defaultOpenMajors(pt, wetId, psId, blank, dt, parsed.documentNumber, wspId, srcOut));
          setOpenSubs(defaultOpenSubs(pt, wetId, psId, blank, dt, parsed.documentNumber, wspId, srcOut));
        };
        // Opened by link or reload: wait for the server before showing or saving anything, so a
        // renamed or deleted number is not brought back from a stale local copy.
        const fromManual = isOpenedFromManual(openedCtx);
        // Every open waits for GET /api/drafts/<doc>, launched here or not: nothing is shown,
        // written to this browser or auto-saved before the server copy has been read.
        const waitForServer = true;
        let serverDraft: DraftLike | null = null;
        let serverStatus: number | null = null;
        // The server version this browser's copy was based on, and the one the server holds now.
        let storedVersion = '';
        let openedVersion = '';
        try {
          storedVersion = localStorage.getItem(BASE_VERSION_PREFIX + parsed.documentNumber) || '';
        } catch {
          storedVersion = '';
        }
        let openClock: ServerClock | null = null;
        const ctrl = new AbortController();
        const timer = window.setTimeout(() => ctrl.abort(), 12000);
        let openWorkingUnavailable: WorkingUnavailable | null = null;
        try {
          const sentAt = Date.now();
          const res = await fetch('/api/drafts/' + encodeURIComponent(parsed.documentNumber), {
            signal: ctrl.signal,
          });
          openClock = { serverDate: res.headers?.get('date'), sentAt, receivedAt: Date.now() };
          serverStatus = res.status;
          const data = await res.json().catch(() => null);
          if (res.ok && data?.draft) {
            serverSavedAtRef.current = String(data.draft.updatedAt || data.draft.savedAt || '');
            openedVersion = String(data.draft.serverVersion || '');
            const pub = String(data.draft.publishedOn || '').trim() || publishedOnYmd(data.draft.updatedAt || data.draft.savedAt);
            if (pub) setPublishedOn(pub);
            serverDraft = {
              ...(data.draft.role === 'master' ? { role: 'master' as const } : {}),
              fields: data.draft.fields,
              customSections: data.draft.customSections,
              mediaMap: data.draft.mediaMap,
              cover: data.draft.cover,
              revisionRows: data.draft.revisionRows,
              ctx: data.draft.role === 'master' ? { ...data.draft.ctx, role: 'master' } : data.draft.ctx,
              sectionOverrides: data.draft.sectionOverrides,
              savedAt: data.draft.updatedAt || data.draft.savedAt,
              updatedAt: data.draft.updatedAt,
              createdAt: data.draft.createdAt,
            };
          } else if (res.status === 404) {
            // Server never distinguishes Working from missing. Use this browser's own context only.
            if (bookRole(parsed.documentNumber, openedCtx) === 'working') {
              const masterNumber = workingOf(openedCtx) || String(openedCtx.masterNumber || '').trim();
              openWorkingUnavailable = {
                owner: 'the owner',
                ...(masterNumber ? { masterNumber } : {}),
              };
            }
          }
        } catch {
          
        } finally {
          window.clearTimeout(timer);
        }
        let serverKnown = false;
        try {
          if (serverStatus === 200) localStorage.setItem(serverKnownKey(parsed.documentNumber), '1');
          serverKnown = isServerKnown(parsed.documentNumber, (k) => localStorage.getItem(k));
        } catch {
          serverKnown = false;
        }
        // Client-known Working + 404 also takes the missing path (Working-unavailable), even when
        // the stored context was written as a launcher for this number (not openedFromManual).
        if (isMissingManual({ openedCtx, serverStatus, serverKnown, launched }) || openWorkingUnavailable) {
          if (!cancelled) {
            try {
              localStorage.removeItem('mci_om_load_from_server');
            } catch {
              
            }
            missingDocRef.current = parsed.documentNumber;
            setMissingDoc(parsed.documentNumber);
            setWorkingUnavailable(openWorkingUnavailable);
            bootDoneRef.current = true;
            setChecked(true);
          }
          return;
        }
        if (!cancelled && needsServerHold({ serverStatus, launched })) {
          setServerHold({ status: serverStatus, flagged: fromManual });
        }
        // This browser's copy was saved by this browser's clock; a clock minutes off would otherwise
        // pick the wrong copy (and drop held work), so it is compared in server time.
        const shift = loadClockShift(openClock);
        // The book's template identity is the server copy's. Only a Blank document not saved yet
        // (an explicit change on this number) opens with another one.
        const identityChange = blankPendingRef.current;
        const serverIdentityCtx = serverDraft?.ctx && !identityChange ? serverDraft.ctx : undefined;
        let sessionAside: ReturnType<typeof setAsideLocalCopy> = false;
        if (serverDraft) {
          storedBookRef.current = storedPayloadFromDraft(serverDraft);
        }
        if (serverDraft && localDraft && !identityChange) {
          // A copy made here that is not the saved book is never shown, merged or sent. Another
          // template identity, or newer unsaved work on this book, is put aside (not applied) and
          // the page says so; the second can be put back with Keep my version. A copy that is not
          // newer than the saved book is set aside too, download only.
          const decision = decideLocalCopy(serverDraft, localDraft, parsed.documentNumber, shift);
          if (decision !== 'open-saved') {
            try {
              sessionAside = setAsideLocalCopy(localStorage, parsed.documentNumber);
            } catch {
              // No localStorage: the copy is not used either way.
            }
          }
          if (decision !== 'open-saved') {
            localDraft = null;
            localSavedAt = undefined;
          }
        }
        try {
          // Put aside here or by the Drafts list just before this open. The mark stays until
          // they have the file (Download copy) or put it back (Keep my version); Dismiss only
          // hides the banner for this visit.
          const kind = heldCopyNotice(localStorage, parsed.documentNumber) ?? (sessionAside ? sessionAside.stored : null);
          if (kind && !cancelled) {
            const bytes =
              (sessionAside ? sessionAside.held : null) ??
              (kind === 'kept' ? readHeldCopyRaw((k) => localStorage.getItem(k), parsed.documentNumber) : null);
            setHeldCopy({
              kind,
              bytes,
              documentNumber: parsed.documentNumber,
              canKeep: !identityChange && heldCopyOffersKeep(serverDraft, bytes, parsed.documentNumber, shift),
            });
          }
        } catch {
          // No localStorage: nothing was put aside.
        }
        // A Blank document not saved yet is shown as it is: nothing of the old server copy is filled back in.
        const blankWins = blankPendingRef.current && localCopyWins(serverDraft, localDraft, shift, { identityChange });
        const draft = (blankWins ? localDraft : resolveDraftForLoad(serverDraft, localDraft, shift)) as LoadedDraft | null;
        if (blankPendingRef.current && serverDraft && !localCopyWins(serverDraft, localDraft, shift, { identityChange })) {
          // The server copy is newer than the blank: it is the one shown, so nothing is left unsaved.
          blankPendingRef.current = false;
          clearBlankUnsaved(localStorage, parsed.documentNumber);
        }
        if (localCopyWins(serverDraft, localDraft, shift)) {
          try {
            const doc = parsed.documentNumber;
            carriedOwedRef.current = { doc, raw: owedCarriedByLocalCopy(doc, (k) => localStorage.getItem(k), localSavedAt) };
          } catch {
            
          }
        }
        let adopted = false;
        if (draft && (isOpenedFromManual(openedCtx) || serverIdentityCtx)) {
          const next = normalizeContext(contextAfterLoad(openedCtx, draft.ctx, serverIdentityCtx));
          if (next) {
            adopted = isOpenedFromManual(openedCtx) || JSON.stringify(next) !== JSON.stringify(parsed);
            parsed = next;
          }
        }
        // The shared context now names this book as the server has it, so nothing that reads it later
        // (Blank Doc, Rename, another tab) carries another book's division onto it.
        if (!cancelled && ((waitForServer && fromManual) || serverIdentityCtx)) {
          try {
            localStorage.setItem('mci_om_context', JSON.stringify(parsed));
          } catch {
            
          }
        }
        if (waitForServer) {
          if (!cancelled) {
            paint((draft || localDraft) as LoadedDraft | null);
            bootDoneRef.current = true;
            setChecked(true);
          }
        } else if (!cancelled && draft && (draft !== localDraft || adopted)) paint(draft);
        // This browser's copy is newer than the server's and holds changes the server never got:
        // they are based on the version this browser last had, and are sent once the page is up.
        const master = (serverDraft as { role?: string } | null)?.role === 'master' || bookRole(parsed.documentNumber, parsed) === 'master';
        const pendingHere =
          !!serverDraft && !!localDraft && !!draft && !blankPendingRef.current && !master &&
          localCopyWins(serverDraft, localDraft, shift) &&
          openedFingerprint(parsed, draft as LoadedDraft) !== openedFingerprint(parsed, serverDraft as LoadedDraft);
        if (pendingHere) serverVersionRef.current = { doc: parsed.documentNumber, version: storedVersion || openedVersion };
        else if (openedVersion) keepServerVersion(parsed.documentNumber, openedVersion);
        if (pendingHere && !cancelled) {
          // AutoSave compares with the copy loaded: none, so these changes count as not saved yet.
          loadedBaselineRef.current = null;
          setSyncOnOpen(true);
        }
        try {
          localStorage.removeItem('mci_om_load_from_server');
        } catch {
          
        }
        if (!cancelled) {
          // Older books' copies the server already holds are dropped, so this browser does not fill up.
          const openDoc = parsed.documentNumber;
          void pruneLocalBookCopiesWithServer(localStorage, {
            openDoc,
            readLegacy: (k) => sessionStorage.getItem(k),
          }).catch(() => undefined);
        }
      } catch {
        
      }
      if (!cancelled) { bootDoneRef.current = true; setChecked(true); }
    }
    boot();
    return () => {
      cancelled = true;
    };
  }, [keepServerVersion]);

  // Keep my version: the browser's own newer work on this book goes back into the editor as
  // unsaved edits. It is not saved here; Save Draft (or AutoSave, as for any edit) sends it.
  const keepHeldVersion = useCallback(() => {
    if (!heldCopy || !heldCopy.bytes || !ctx || heldCopy.documentNumber !== ctx.documentNumber) return;
    const draft = draftFromHeldCopy(heldCopy.bytes, heldCopy.documentNumber);
    if (!draft) return;
    const applied: Record<string, unknown> = {};
    applyHeldCopyToEditor(ctx, draft, openedSliceRef.current?.mediaMap, {
      setFields: (v) => {
        applied.fields = v;
        setFields(v);
      },
      setMediaMap: (v) => {
        applied.mediaMap = v;
        setMediaMap(v);
      },
      setCustomSections: (v) => {
        applied.customSections = v;
        setCustomSections(v);
      },
      setCover: (v) => {
        applied.cover = v;
        setCover(v);
      },
      setRevisionRows: (v) => {
        applied.revisionRows = v;
        setRevisionRows(v);
      },
      setCtx: (v) => {
        applied.ctx = v;
        setCtx(v);
      },
      setSectionOverrides: (v) => {
        applied.sectionOverrides = v;
        setSectionOverrides(v);
      },
    });
    const appliedCtx = (applied.ctx || ctx) as OmBuilderContext;
    keptHoldRef.current = persistableDraftFingerprint({
      fields: applied.fields as typeof fields,
      customSections: applied.customSections as typeof customSections,
      sectionOverrides: applied.sectionOverrides as typeof sectionOverrides,
      cover: applied.cover as typeof cover,
      revisionRows: applied.revisionRows as typeof revisionRows,
      mediaMap: applied.mediaMap as typeof mediaMap,
      ctxPersist: {
        documentNumber: appliedCtx.documentNumber,
        projectType: appliedCtx.projectType,
        docType: appliedCtx.docType,
        wetTemplateId: appliedCtx.wetTemplateId,
        psTemplateId: appliedCtx.psTemplateId,
        wspTemplateId: appliedCtx.wspTemplateId,
        blankDocument: appliedCtx.blankDocument,
        ...(appliedCtx.sourceOutline ? { sourceOutline: true as const } : {}),
        ...(persistableBodyFontSize(appliedCtx.bodyFontSize)
          ? { bodyFontSize: persistableBodyFontSize(appliedCtx.bodyFontSize) }
          : {}),
      },
    });
    markBuilderEdited();
    // The held record and its mark stay until a save of this book lands: a reload before then
    // opens the saved book and offers the copy again.
    keptHeldDocRef.current = heldCopy.documentNumber;
    setHeldCopy(null);
  }, [heldCopy, ctx]);

  const setField = useCallback((id: string, value: string) => {
    setFields((prev) => ({ ...prev, [id]: value }));
  }, []);

  const renameSection = useCallback((id: string, title: string) => {
    setSectionOverrides((prev) => ({ ...prev, titles: { ...prev.titles, [id]: title } }));
  }, []);
  const tpl = useMemo(
    () => selectOmTemplateFromCtx(ctx as unknown as Record<string, unknown> | null, ctx?.documentNumber),
    [
      ctx?.projectType,
      ctx?.wetTemplateId,
      ctx?.psTemplateId,
      ctx?.blankDocument,
      ctx?.docType,
      ctx?.documentNumber,
      ctx?.wspTemplateId,
      ctx?.sourceOutline,
    ]
  );

  // Shared media-change path: first owner edit of Hardware (etc.) with gap media
  // materializes merged list under owner and clears gap in the same write.
  const onMediaChange = useCallback((key: string, media: SectionMedia) => {
    const numbers = displayDensifiedFromState({
      tpl,
      customSections,
      sectionOverrides,
    }).numbers;
    setMediaMap((prev) => {
      const next = applyMediaChangeMaterializingGaps(prev, key, media, tpl, numbers);
      mediaMapRef.current = next;
      try {
        // The open manual's number, not the shared last-opened context (another tab may have changed it).
        if (openDocNumber) saveLocalMediaMirror(openDocNumber, next);
      } catch {
        
      }
      return next;
    });
  }, [openDocNumber, tpl, customSections, sectionOverrides]);
  const deleteSection = useCallback((id: string) => {
    const st = builderEditState(customSections, { numbers: sectionOverrides.numbers, hidden: sectionOverrides.hidden });
    const e = hideSectionsEdit(tpl, st, [id]);
    const layout = { fixed: tpl.fixed, customs: st.customs, numberOverrides: st.numbers, parentTitles: tpl.parentHeadings };
    const removedAfter = recordRemoved(layout, sectionOverrides.hidden, e.hidden, sectionOverrides.removedAfter);
    const removedUnder = recordRemovedUnder(layout, sectionOverrides.hidden, e.hidden, sectionOverrides.removedUnder);
    setHiddenSectionIds(e.hidden);
    setCustomSections((cur) => zipBuilderEdit(cur, e, tpl.fixed));
    setSectionOverrides((prev) =>
      withRemovedUnder(withRemovedAfter({ ...prev, hidden: e.hidden, numbers: e.numbers }, removedAfter), removedUnder)
    );
    markBuilderEdited();
  }, [tpl, customSections, sectionOverrides.hidden, sectionOverrides.numbers, sectionOverrides.removedAfter, sectionOverrides.removedUnder]);
  /** Media map change outside the editor (Make movable, deleting a made-movable copy): state, ref and local mirror. */
  const replaceMediaMap = useCallback((next: MediaMap) => {
    mediaMapRef.current = next;
    setMediaMap(next);
    try {
      if (openDocNumber) saveLocalMediaMirror(openDocNumber, next);
    } catch {
      // The mirror is a convenience; the draft save still carries the media.
    }
  }, [openDocNumber]);
  const unlockSection = useCallback(
    (id: string) => {
      const row = tpl.fixed.find(([fid]) => fid === id);
      const title = row ? resolveSectionTitle(id, row[3], sectionOverrides) : id;
      if (!window.confirm(unlockConfirmText(title))) return;
      const stamp = Date.now().toString(36);
      const next = unlockTemplateSection({ tpl, customSections, sectionOverrides, fields, mediaMap }, id, (fid) => `c${stamp}${fid}`);
      if ('refused' in next) {
        window.alert(`Can't make "${title}" movable: ${next.refused}`);
        return;
      }
      markBuilderEdited();
      setHiddenSectionIds(next.sectionOverrides.hidden);
      replaceMediaMap(next.mediaMap);
      setCustomSections(next.customSections);
      setSectionOverrides(next.sectionOverrides);
    },
    [tpl, customSections, sectionOverrides, fields, mediaMap, replaceMediaMap]
  );

  const hideIds = useCallback((ids: string[]) => {
    const st = builderEditState(customSections, { numbers: sectionOverrides.numbers, hidden: sectionOverrides.hidden });
    const e = hideSectionsEdit(tpl, st, ids);
    const layout = { fixed: tpl.fixed, customs: st.customs, numberOverrides: st.numbers, parentTitles: tpl.parentHeadings };
    const removedAfter = recordRemoved(layout, sectionOverrides.hidden, e.hidden, sectionOverrides.removedAfter);
    const removedUnder = recordRemovedUnder(layout, sectionOverrides.hidden, e.hidden, sectionOverrides.removedUnder);
    setHiddenSectionIds(e.hidden);
    setCustomSections((cur) => zipBuilderEdit(cur, e, tpl.fixed));
    setSectionOverrides((prev) =>
      withRemovedUnder(withRemovedAfter({ ...prev, hidden: e.hidden, numbers: e.numbers }, removedAfter), removedUnder)
    );
    markBuilderEdited();
  }, [tpl, customSections, sectionOverrides.hidden, sectionOverrides.numbers, sectionOverrides.removedAfter, sectionOverrides.removedUnder]);
  useEffect(() => {
    if (!restoreAllUndo) return;
    const now: RestoreUndoMark = { customs: customSections, overrides: sectionOverrides, fields, mediaMap };
    if (!restoreAllUndo.after) setRestoreAllUndo({ ...restoreAllUndo, after: now });
    else if (!restoreUndoStillValid(restoreAllUndo.after, now)) setRestoreAllUndo(null);
  }, [restoreAllUndo, customSections, sectionOverrides, fields, mediaMap]);
  const undoRestoreAll = useCallback(() => {
    if (!restoreAllUndo) return;
    setHiddenSectionIds(restoreAllUndo.overrides.hidden);
    setCustomSections(restoreAllUndo.customs);
    setSectionOverrides(restoreAllUndo.overrides);
    setRestoreAllUndo(null);
    // The book on the page now differs from the saved one: the unsaved-changes flag goes on.
    markBuilderEdited();
  }, [restoreAllUndo]);
  /** Brings removed sections back to their own places with their text and images (Restore removed). */
  const restoreSections = useCallback((ids: string[], all?: boolean) => {
    const res = restoreRemoved(
      { fixed: tpl.fixed, customs: Object.values(customSections).flat(), numberOverrides: sectionOverrides.numbers || {}, parentTitles: tpl.parentHeadings },
      sectionOverrides.hidden,
      ids,
      sectionOverrides.removedAfter,
      sectionOverrides.removedUnder
    );
    if (!res.restored.length) return;
    setRestoreAllUndo(all ? { count: res.restored.length, customs: customSections, overrides: sectionOverrides } : null);
    setHiddenSectionIds(res.hidden);
    const e = restoredEdit({ numbers: sectionOverrides.numbers || {}, hidden: sectionOverrides.hidden }, res);
    setCustomSections((cur) => zipBuilderEdit(cur, e, tpl.fixed));
    setSectionOverrides((prev) =>
      withRemovedUnder(withRemovedAfter({ ...prev, hidden: res.hidden, numbers: res.numberOverrides }, res.removedAfter), res.removedUnder)
    );
    markBuilderEdited();
  }, [tpl, customSections, sectionOverrides]);
  // Only what the list shows: hidden ids and titles (a rename keystroke elsewhere reruns this cheap list only).
  const removedSectionItems = useMemo(() => {
    if (!sectionOverrides.hidden.length) return [];
    const named = { titles: sectionOverrides.titles } as SectionOverrides;
    const titles = Object.fromEntries(tpl.fixed.map(([id, , num, title]) => [id, { num, title }]));
    const titleOf = (id: string) => {
      const hit = titles[id];
      if (hit) return resolveSectionTitle(id, hit.title, named);
      const num = id.startsWith('parent:') ? id.slice(7) : id.replace(/^s/, '').replace(/_/g, '.');
      return resolveSectionTitle(id, tpl.parentHeadings[num] || `Section ${num}`, named);
    };
    const unlocked = unlockedTemplateIds(customSections);
    return removedItems(tpl.fixed, sectionOverrides.hidden.filter((h) => !unlocked.has(h)), titleOf);
  }, [tpl, customSections, sectionOverrides.hidden, sectionOverrides.titles]);
  const toggleMajor = (n: number) => setOpenMajors((prev) => ({ ...prev, [n]: !prev[n] }));
  const toggleSub = (key: string) => setOpenSubs((prev) => ({ ...prev, [key]: !prev[key] }));

  const handleAddSection = useCallback(
    (major: number, data: AddSectionPayload) => {
      const contextNum = (data.insertAfter || String(major)).trim();
      if (data.page) {
        const page: CustomSection = {
          id: 'pg' + Date.now(),
          sectionNum: '0',
          title: (data.title || '').trim(),
          content: data.content || '',
          level: 1,
          page: true,
          ...(data.insertBefore
            ? { insertBefore: data.insertBefore }
            : { insertAfter: (data.insertAfter || 'front').trim() || 'front' }),
        };
        setCustomSections((prev) => {
          const list = [...(prev[0] || [])];
          const besideId = data.besideId;
          if (besideId) {
            const idx = list.findIndex((s) => s.id === besideId);
            if (idx >= 0) {
              list.splice(data.beside === 'before' ? idx : idx + 1, 0, page);
              return rebucketCustomSections({ ...prev, 0: list });
            }
          }
          list.push(page);
          return rebucketCustomSections({ ...prev, 0: list });
        });
        return;
      }
      if (data.box) {
        const anchor = contextNum.replace(/\.0$/, '');
        const majorN = parseInt(anchor.split('.')[0], 10) || major;
        const pid = !anchor.includes('.') ? majorBodyFieldId(majorN) : fieldIdFromSectionNum(anchor);
        const align = textAlignOf(data.align);
        const numbers = displayDensifiedFromState({
          tpl,
          customSections,
          sectionOverrides,
        }).numbers;
        setMediaMap((prev) => {
          const cur = prev[pid] || emptyMedia();
          const boxes = sectionTextBoxes(cur);
          const rest = { ...cur };
          delete rest.textBox;
          const edited: SectionMedia = {
            ...rest,
            textBoxes: [
              ...boxes,
              {
                id: 'tb' + Date.now(),
                content: data.content || '',
                align,
                border: data.border !== false,
              },
            ],
          };
          const next = applyMediaChangeMaterializingGaps(prev, pid, edited, tpl, numbers);
          mediaMapRef.current = next;
          return next;
        });
        return;
      }
      const e = addCustomShownEdit({ tpl, customSections, sectionOverrides }, {
        major,
        contextNum,
        level: data.level,
        title: data.title,
        content: data.content,
      });
      if ('refused' in e) {
        window.alert(e.refused);
        return;
      }
      markBuilderEdited();
      setCustomSections((prev) => zipBuilderEdit(prev, e, tpl.fixed));
      setSectionOverrides((prev) => ({ ...prev, numbers: e.numbers }));
    },
    [tpl, customSections, sectionOverrides]
  );

  const handleChangeLevel = useCallback(
    (major: number, id: string, level: SectionLevel) => {
      const state = { tpl, customSections, sectionOverrides };
      const all = displayDensifiedFromState(state).customs;
      const target = all.find((s) => s.id === id);
      if (!target || target.level === level) return;
      const e = changeLevelShownEdit(state, { major, id, level });
      if (!e) return;
      if ('refused' in e) {
        window.alert(e.refused);
        return;
      }
      const kids = customSubsections(target, all);
      if (!window.confirm(levelChangeConfirmText(target, level, kids.length, { level: e.placedLevel, num: e.placedNum }))) return;
      markBuilderEdited();
      setCustomSections((prev) => zipBuilderEdit(prev, e, tpl.fixed));
      // The user's level wins: a restore no longer takes this section (or its subsections) back.
      setSectionOverrides((prev) => forgetRemovedCustoms({ ...prev, numbers: e.numbers }, [id, ...kids.map((s) => s.id)]));
    },
    [tpl, customSections, sectionOverrides]
  );

  const handleDeleteCustom = useCallback(
    (major: number, id: string) => {
      const hit = Object.values(customSections)
        .flat()
        .find((s) => s.id === id);
      if (hit && isSoloPage(hit)) {
        setCustomSections((prev) => {
          const next: Record<number, CustomSection[]> = {};
          Object.entries(prev).forEach(([k, list]) => {
            next[Number(k)] = (list || []).filter((s) => s.id !== id);
          });
          return next;
        });
        return;
      }
      const st = builderEditState(customSections, { numbers: sectionOverrides.numbers, hidden: sectionOverrides.hidden });
      const e = deleteCustomEdit(tpl.fixed, st, { major, id, parentTitles: tpl.parentHeadings });
      markBuilderEdited();
      setCustomSections((prev) => zipBuilderEdit(prev, e, tpl.fixed));
      // A made-movable copy hands its text, title and pictures back to its template section, which Restore removed brings back.
      const back = handBackDeletedUnlocked(Object.values(customSections).flat(), e.customs, { fields, mediaMap, titles: sectionOverrides.titles });
      if (back) {
        setFields(back.fields);
        replaceMediaMap(back.mediaMap);
      }
      // A deleted copy is a template Delete of its row: Restore puts it back where the copy sat.
      const removedAfter = hit?.unlockedFrom
        ? recordRemovedCopy({ fixed: tpl.fixed, customs: st.customs, numberOverrides: st.numbers, parentTitles: tpl.parentHeadings }, st.hidden, hit, sectionOverrides.removedAfter)
        : sectionOverrides.removedAfter;
      if (e.hidden !== st.hidden) setHiddenSectionIds(e.hidden);
      setSectionOverrides((prev) =>
        withRemovedAfter({ ...prev, numbers: e.numbers, hidden: e.hidden, ...(back ? { titles: back.titles } : {}) }, removedAfter)
      );
    },
    [tpl.fixed, tpl.parentHeadings, customSections, sectionOverrides.numbers, sectionOverrides.hidden, sectionOverrides.titles, sectionOverrides.removedAfter, fields, mediaMap, replaceMediaMap]
  );

  const handleMoveCustom = useCallback(
    (major: number, id: string, dir: -1 | 1) => {
      const e = moveCustomEdit(tpl.fixed, builderEditState(customSections, { numbers: sectionOverrides.numbers, hidden: sectionOverrides.hidden }), { id, dir });
      if (!e) return;
      const all = Object.values(customSections).flat();
      const target = all.find((s) => s.id === id);
      const moved = target ? [id, ...customSubsections(target, all).map((s) => s.id)] : [id];
      markBuilderEdited();
      setCustomSections((prev) => zipBuilderEdit(prev, e, tpl.fixed));
      // Where the user moved it wins: a restore no longer takes this section (or its subsections) back.
      setSectionOverrides((prev) => forgetRemovedCustoms({ ...prev, numbers: e.numbers }, moved));
    },
    [tpl.fixed, customSections, sectionOverrides.numbers, sectionOverrides.hidden]
  );

  const canMove = useCallback(
    (_major: number, id: string, dir: -1 | 1) =>
      canMoveCustomSibling({
        id,
        dir,
        fixed: tpl.fixed,
        // All customs (not the bucket alone): L1 ↑/↓ walks past template majors too.
        customs: Object.values(customSections).flat(),
        numberOverrides: sectionOverrides.numbers || {},
        hiddenIds: sectionOverrides.hidden || [],
      }),
    [tpl.fixed, customSections, sectionOverrides.numbers, sectionOverrides.hidden]
  );

  const extraMajors = useMemo(
    () => builderExtraMajors(customSections, tpl, sectionOverrides.hidden),
    [customSections, tpl, sectionOverrides.hidden]
  );

  // Custom sections print leaves out take no number anywhere; keyed by their ids so typing doesn't renumber.
  const notPrintedKey = useMemo(
    () => [...notPrintedCustomIds({ tpl, customSections, sectionOverrides, fields, mediaMap })].sort().join('\n'),
    [tpl, customSections, sectionOverrides, fields, mediaMap]
  );
  const notPrinted = useMemo(() => new Set(notPrintedKey ? notPrintedKey.split('\n') : []), [notPrintedKey]);

  const xrefValue = useMemo<XrefContextValue>(() => {
    const model: XrefModel = {
      fixed: tpl.fixed,
      customSections,
      overrides: sectionOverrides,
      parentHeadings: tpl.parentHeadings,
      notPrinted,
    };
    const openMajor = (major: number) => openCanvasMajor(major, tpl.sectionGroups, setOpenMajors, setOpenSubs);
    const jump = (id: string, opts?: { outline?: boolean; bar?: boolean }) =>
      jumpToXref(id, model, { openMajor, notice: (m) => window.alert(m), outline: opts?.outline, bar: opts?.bar });
    const fullPage = (id: string) => xrefFullPage(id, model);
    return { targets: listXrefTargets(model), resolve: (id: string) => resolveXref(id, model), jump, fullPage };
  }, [tpl.fixed, tpl.parentHeadings, tpl.sectionGroups, customSections, sectionOverrides, notPrinted]);

  // Locked tables show their print view, so they need the caption print gives them. Only built when a table is locked.
  const anyTableLocked = useMemo(
    () => Object.values(mediaMap || {}).some((m) => (m?.tables || []).some((t) => isTableLocked(t))),
    [mediaMap]
  );
  const tablePrintValue = useMemo<TablePrintContextValue>(() => {
    if (!ctx) return {};
    const docOpts = { ctx, fields, fixed: tpl.fixed, customSections, sectionOverrides };
    // Lazy: run only when a new table is opened, so the canvas numbers it exactly as print will.
    const nextCaptionFor = (sectionKey: string) => nextDocumentTableCaption({ ...docOpts, mediaMap }, sectionKey);
    if (!anyTableLocked) return { nextCaptionFor };
    const captions = buildDocumentTableCaptions({ ...docOpts, mediaMap });
    return { captionFor: captionLookup(captions), nextCaptionFor };
  }, [ctx, anyTableLocked, fields, tpl.fixed, customSections, mediaMap, sectionOverrides]);

  const buildPreviewHTML = (): string => {
    if (!ctx) return '';
    return buildOmDocumentHtml({
      ctx,
      cover,
      revisionRows: revisionRows.length ? revisionRows : defaultRevisionRows(ctx, createdAt),
      fields,
      fixed: tpl.fixed,
      customSections,
      mediaMap,
      sectionOverrides,
    });
  };

  const generatePreview = () => {
    setShowPreview(true);
    // Land the preview's top (the cover banner) just under the sticky app header and document strip.
    setTimeout(() => {
      const el = previewRef.current;
      if (!el) return;
      el.style.scrollMarginTop = stickyTopOffset() + 'px';
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 50);
  };

  const generatePdf = async () => {
    if (!ctx) {
      alert('No document context \u2014 open O&M from the generator first.');
      return;
    }
    setPdfBusy(true);
    try {
      const html = buildPreviewHTML();
      const safeName = (displayDocNumber(ctx.documentNumber) || (isPlaceholderDocNumber(ctx.documentNumber) ? 'OM-Unnumbered' : 'OM')).replace(/[^a-zA-Z0-9._\-\u2013\u2014 ]/g, '_');
      await exportOmPdf(html, `${safeName}.pdf`, mediaMap, ctx.projectType, sectionOverrides, brandProjectType(ctx));
    } catch (err) {
      console.error(err);
      alert(err instanceof Error ? err.message : 'Generate PDF failed');
    } finally {
      setPdfBusy(false);
    }
  };

  const saveDraft = () => {
    void requestSave({ manual: true });
  };

  if (!checked) {
    return (
      <div className="flex items-center justify-center py-24">
        <p className="text-sm text-gray-600">Loading…</p>
      </div>
    );
  }

  if (missingDoc) {
    return (
      <OmMissingManual
        documentNumber={missingDoc}
        live={snapshotRef.current}
        workingUnavailable={workingUnavailable}
      />
    );
  }

  if (!ctx) {
    return (
      <main className="max-w-[960px] mx-auto p-6 space-y-6">
        <div className="bg-white border border-mci-border rounded-lg p-8 shadow-sm text-center">
          <h1 className="text-lg font-bold text-mci-charcoal mb-2">Document number required</h1>
          <p className="text-sm text-gray-600 mb-6">
            Generate a document number first, or open a saved draft below.
          </p>
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-sm font-semibold px-4 py-2 rounded bg-mci-red text-white hover:bg-mci-red-dark"
          >
            ← Document Number Generator
          </Link>
        </div>
        <DraftsList />
      </main>
    );
  }

  // The newer-copy notice: in the content column above Check (normal flow, never over the nav pane).
  const newerCopyNotice = newerElsewhere ? (
    <div
      ref={newerNoticeRef}
      role="alert"
      aria-labelledby="om-newer-elsewhere-title"
      aria-describedby="om-newer-elsewhere-body"
      tabIndex={-1}
      data-testid="om-newer-elsewhere"
      className="mb-3 flex flex-wrap items-start gap-x-6 gap-y-3 rounded border border-amber-400 bg-amber-50 px-4 py-3 text-sm text-amber-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
    >
      <div className="min-w-[16rem] flex-1">
        <p id="om-newer-elsewhere-title" className="font-semibold">
          {NEWER_COPY_TITLE}
        </p>
        <p id="om-newer-elsewhere-body" className="mt-0.5">
          {staleSave ? STALE_SAVE_MESSAGE : NEWER_ELSEWHERE_MESSAGE}
        </p>
      </div>
      <div className="ml-auto flex items-start gap-3">
        <div className="flex flex-col items-center">
          <button
            type="button"
            aria-describedby="om-load-newer-help"
            className="rounded border border-[#1565A3] bg-white px-3 py-1.5 text-sm font-semibold text-[#1565A3] hover:bg-blue-50"
            onClick={() => {
              const doc = ctx?.documentNumber || '';
              try {
                clearOwedServerSave(doc, localStorage, Date.now(), emailRef.current);
                dropLocalBookCopy(localStorage, doc);
              } catch {
                // No localStorage: the reload loads the server copy anyway.
              }
              skipLocalOnLeaveRef.current = true;
              window.location.reload();
            }}
          >
            Load newer copy
          </button>
          <span id="om-load-newer-help" className="mt-1 text-xs text-amber-900/80">
            Drops your changes
          </span>
        </div>
        <div className="flex flex-col items-center">
          <button
            type="button"
            aria-describedby="om-keep-mine-help"
            className="rounded border border-[#1565A3] bg-[#1565A3] px-3 py-1.5 text-sm font-semibold text-white hover:bg-[#0F4F82]"
            onClick={() => void requestSave({ manual: true })}
          >
            Keep my version
          </button>
          <span id="om-keep-mine-help" className="mt-1 text-xs text-amber-900/80">
            Saves your changes over the newer copy
          </span>
        </div>
      </div>
    </div>
  ) : null;

  return (
    <XrefContext.Provider value={xrefValue}>
    <SafetyLegendContext.Provider value={sectionOverrides.safetyLegend}>
    <TablePrintContext.Provider value={tablePrintValue}>
    {serverHold ? (
      <div
        role="status"
        data-testid="om-server-hold"
        className="max-w-5xl mx-auto mt-3 px-4 py-2 rounded border border-amber-400 bg-amber-50 text-sm text-amber-900"
      >
        {serverHoldMessage(serverHold.status)}
      </div>
    ) : null}
    {ctx && bookRole(ctx.documentNumber, ctx) === 'master' && !isOwner(emailRef.current) ? (
      <MasterReadOnlyBar masterNumber={ctx.documentNumber} publishedOn={publishedOn} projectType={ctx.projectType} />
    ) : null}
    <OmBuilderCanvas
      checkPanel={
        <>
        {heldCopy ? (
          <OmHeldCopyNotice
            kind={heldCopy.kind}
            documentNumber={heldCopy.documentNumber}
            heldBytes={heldCopy.bytes}
            onDismiss={() => setHeldCopy(null)}
            onDownloaded={() => setHeldCopy(null)}
            canKeep={heldCopy.canKeep}
            onKeep={keepHeldVersion}
          />
        ) : null}
        {newerCopyNotice}
        <OmCheckPanel
          key={ctx.documentNumber}
          documentNumber={ctx.documentNumber}
          role={bookRole(ctx.documentNumber, ctx)}
          ctx={ctx}
          savedAt={() => serverSavedAtRef.current}
          unsaved={unsaved}
          onJump={(target) => {
            const pages: Record<string, string> = { context: CANVAS_ROOT_ID, cover: 'om-sec-cover', revision: 'om-sec-revision', toc: 'om-sec-toc' };
            const page = pages[target];
            if (page) {
              (document.getElementById(page) || document.getElementById(CANVAS_ROOT_ID))?.scrollIntoView({ behavior: 'smooth', block: 'start' });
              return;
            }
            xrefValue.jump?.(target);
          }}
        />
        </>
      }
      ctx={ctx}
      fields={fields}
      setField={setField}
      customSections={customSections}
      setCustomSections={setCustomSections}
      mediaMap={mediaMap}
      onMediaChange={onMediaChange}
      cover={cover}
      setCover={setCover}
      revisionRows={revisionRows}
      createdAt={createdAt}
      setRevisionRows={setRevisionRows}
      sectionOverrides={sectionOverrides}
      setSectionOverrides={setSectionOverrides}
      setCtx={setCtx}
      handleAddSection={handleAddSection}
      handleDeleteCustom={handleDeleteCustom}
      handleMoveCustom={handleMoveCustom}
      handleChangeLevel={handleChangeLevel}
      canMove={canMove}
      extraMajors={extraMajors}
      openMajors={openMajors}
      openSubs={openSubs}
      setOpenMajors={setOpenMajors}
      setOpenSubs={setOpenSubs}
      toggleMajor={toggleMajor}
      toggleSub={toggleSub}
      hideIds={hideIds}
      renameSection={renameSection}
      deleteSection={deleteSection}
      unlockSection={unlockSection}
      removedItems={removedSectionItems}
      restoreSections={restoreSections}
      restoredAll={restoreAllUndo ? { count: restoreAllUndo.count, onUndo: undoRestoreAll } : undefined}
      showPreview={showPreview}
      previewRef={previewRef}
      buildPreviewHTML={buildPreviewHTML}
      generatePreview={generatePreview}
      generatePdf={generatePdf}
      saveDraft={saveDraft}
      saveBusy={saveBusy}
      pdfBusy={pdfBusy}
      draftStatus={draftStatus}
      draftTone={saveTone}
      draftAlert={supersededMsg}
      dirty={leaveUnsaved}
      savedAt={() => serverSavedAtRef.current}
      onOpenedWorking={(n) => {
        try {
          localStorage.setItem('mci_om_load_from_server', n);
          localStorage.setItem('mci_om_context', JSON.stringify({ documentNumber: n, num: n }));
        } catch { /* ignore */ }
        window.location.assign(omBuilderHref(n));
      }}
      onPublished={(n) => {
        if (!n) return;
        // Stay on Working; refresh link state via reload of link fetch only — toast already shown.
        void n;
      }}
    />
    <OmSaveOverlayHost
      store={saveOverlay}
      onRetry={() => void requestSave({ manual: true })}
      editorId={CANVAS_ROOT_ID}
    />
    </TablePrintContext.Provider>
    </SafetyLegendContext.Provider>
    </XrefContext.Provider>
  );
}
