'use client';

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
import { buildDocumentTableCaptions, buildOmDocumentHtml } from '@/lib/om-document-html';
import { listXrefTargets, resolveXref, xrefFullPage, type XrefModel } from '@/lib/om-xref';
import { jumpToXref, openCanvasMajor } from '@/lib/om-xref-jump';
import { XrefContext, type XrefContextValue } from './om-xref-context';
import { exportOmPdf } from '@/lib/om-pdf-export';
import { markPdfBlobsSaved } from '@/lib/pdf-blob-client';
import { getOmTemplate, emptyFieldMap, majorBodyFieldId, type SectionLevel } from '@/lib/om-template';
import { changeCustomLevel, customSubsections, levelChangeConfirmText } from '@/lib/om-change-level';
import {
  type SectionOverrides,
  emptySectionOverrides,
  resolveSectionTitle,
} from '@/lib/om-section-overrides';
import {
  insertCustomAfter,
  moveCustomSibling,
  deleteCustomAndResequence,
  canMoveCustomSibling,
  reflowSectionNumbers,
} from '@/lib/om-section-numbering';
import { rebucketCustomSections, builderExtraMajors, isSoloPage, zipCustomSections } from '@/lib/om-custom-buckets';
import { resolveDraftForLoad, type DraftLike } from '@/lib/om-draft-merge';
import { bootDocumentNumberFromWindow } from '@/lib/om-draft-boot';
import {
  contextAfterLoad,
  isMissingManual,
  isOpenedFromManual,
  missingManualMessage,
  isServerKnown,
  needsServerHold,
  readBootContext,
  serverHoldMessage,
  serverKnownKey,
} from '@/lib/om-open-context';
import { applyLocalMediaMirror, saveLocalMediaMirror } from '@/lib/om-local-media';
import {
  persistOmDraftLocal,
  isOmAutosaveOn,
  OM_AUTOSAVE_EVENT,
  applyLocalDraftSidecars,
} from '@/lib/om-builder-autosave';
import { OM_SNAPSHOT_EVENT, type LiveCartaDraft } from '@/lib/om-official-snapshot';
import { fieldIdFromSectionNum } from '@/lib/om-parent-body';
import { mergeHidden } from '@/lib/om-hide-sections';
import { setHiddenSectionIds } from '@/lib/om-visible-majors';
import { forgetRemovedCustoms, recordRemoved, recordRemovedUnder, removedItems, restoreRemoved, restoreUndoAfterSave, restoreUndoStillValid, withRemovedAfter, withRemovedUnder, type RestoreUndoMark } from '@/lib/om-restore-removed';
import { markBuilderEdited } from '@/lib/om-builder-edited';
import { answerOpenBookProbes, createSaveNowResponder, markBookOpenedHere } from '@/lib/om-open-book-save';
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
import {
  createDraftSaveRequestHandler,
  HELD_SAVE_MESSAGE,
  holdPollOutcome,
  pendingSignInSave,
  serverSaveBlocked,
} from '@/lib/om-held-save';

export type { OmBuilderContext };

function markServerKnown(documentNumber: string) {
  try {
    localStorage.setItem(serverKnownKey(documentNumber), '1');
  } catch {
    
  }
}

export function OmBuilder() {
  const [ctx, setCtx] = useState<OmBuilderContext | null>(null);
  const [checked, setChecked] = useState(false);
  const [missingDoc, setMissingDoc] = useState('');
  // Opened without a definite answer from the server: AutoSave waits until the server confirms the book.
  const [serverHold, setServerHold] = useState<{ status: number | null; flagged: boolean } | null>(null);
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
  const [draftStatus, setDraftStatus] = useState('');
  const previewRef = useRef<HTMLDivElement>(null);
  const mediaMapRef = useRef<MediaMap>({});
  const lastServerStampRef = useRef('');
  const serverBusyRef = useRef(false);
  const serverHoldRef = useRef(false);
  // Set with missingDoc and never cleared while mounted: postDraft reads it so no save recreates the book.
  const missingDocRef = useRef('');
  const markMissing = useCallback((documentNumber: string) => {
    missingDocRef.current = documentNumber;
    setMissingDoc(documentNumber);
  }, []);

  useEffect(() => {
    mediaMapRef.current = mediaMap;
  }, [mediaMap]);

  useEffect(() => {
    setHiddenSectionIds(sectionOverrides.hidden || []);
  }, [sectionOverrides.hidden]);

  const persistLocalNow = useCallback((force = false) => {
    if (!ctx) return;
    if (!force && !isOmAutosaveOn()) return;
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
      savedAt: new Date().toISOString(),
    });
  }, [ctx, fields, customSections, mediaMap, cover, revisionRows, sectionOverrides]);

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

  const postDraft = useCallback(
    async (silent: boolean) => {
      if (!ctx || serverBusyRef.current || serverSaveBlocked(missingDocRef.current)) return false;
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
      persistOmDraftLocal({
        documentNumber: ctx.documentNumber,
        ctx: { ...ctx, sectionOverrides },
        fields,
        customSections: rebucketCustomSections(customSections),
        mediaMap: liveMedia,
        cover: coverOut,
        revisionRows,
        sectionOverrides,
        status: 'draft',
        savedAt,
      });
      let serverMedia = await shrinkMediaMapForSave(liveMedia);
      const serverPayload = {
        documentNumber: ctx.documentNumber,
        ctx: { ...ctx, sectionOverrides },
        fields,
        customSections: rebucketCustomSections(customSections),
        mediaMap: serverMedia,
        cover: coverOut,
        revisionRows,
        sectionOverrides,
        status: 'draft' as const,
        savedAt,
      };
      const withoutMedia = JSON.stringify({ ...serverPayload, mediaMap: {} }).length;
      serverMedia = dropOversizedDraftImages(serverMedia, Math.max(80_000, 3_200_000 - withoutMedia));
      serverPayload.mediaMap = serverMedia;
      if (JSON.stringify(serverPayload).length > 3_400_000) {
        serverPayload.cover = { ...coverOut, systemImageDataUrl: '' };
      }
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
        let data: { ok?: boolean; error?: string; source?: string } = {};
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
      const goSignIn = () => {
        try {
          sessionStorage.setItem('mci_om_pending_server_save', ctx.documentNumber);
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
      if (silent && stamp === lastServerStampRef.current) return true;
      serverBusyRef.current = true;
      // Set once the server keeps the book; a Save Draft the server kept with the restored book ends Restore all's Undo.
      let kept = false;
      try {
        const first = await send(serverPayload);
        let { res, data } = first;
        const { needsAuth } = first;
        if (needsAuth) {
          goSignIn();
          return false;
        }
        const tooBig =
          res.status === 413 ||
          /too large|payload|entity too large/i.test(String(data.error || ''));
        if (!res.ok && tooBig) {
          const textOnly = {
            ...serverPayload,
            mediaMap: dropOversizedDraftImages(serverPayload.mediaMap, 1),
            cover: { ...serverPayload.cover, systemImageDataUrl: '' },
          };
          const retry = await send(textOnly);
          res = retry.res;
          data = retry.data;
          if (retry.needsAuth) {
            goSignIn();
            return false;
          }
          if (res.ok && data.ok) {
            kept = true;
            lastServerStampRef.current = stamp;
            markServerKnown(ctx.documentNumber);
            setDraftStatus(
              silent
                ? 'AutoSaved text. Pictures stayed in this browser.'
                : 'Book text saved. Pictures were too large for one upload and stayed in this browser.'
            );
            setTimeout(() => setDraftStatus(''), 8000);
            return true;
          }
        }
        if (res.ok && data.ok) {
          kept = true;
          lastServerStampRef.current = stamp;
          markServerKnown(ctx.documentNumber);
          const onDrive = data.source === 'drive' || data.source === 'both';
          setDraftStatus(
            onDrive
              ? silent
                ? 'AutoSaved to Google Drive'
                : 'Draft saved to Google Drive.'
              : silent
                ? 'AutoSaved'
                : 'Draft saved. Open this number again any time.'
          );
          setTimeout(() => setDraftStatus(''), silent ? 4000 : 8000);
          return true;
        }
        const reason =
          (typeof data.error === 'string' && data.error) ||
          (res.status ? 'Server said ' + res.status + '.' : 'The server did not keep this book.');
        setDraftStatus('Saved in this browser only. ' + reason);
        setTimeout(() => setDraftStatus(''), 8000);
        return res.ok;
      } catch {
        setDraftStatus('Saved in this browser only (server unreachable).');
        setTimeout(() => setDraftStatus(''), 8000);
        return false;
      } finally {
        serverBusyRef.current = false;
        // `customSections` / `sectionOverrides` here are the ones this save sent (this call's render).
        setRestoreAllUndo((undo) => restoreUndoAfterSave(undo, { silent, kept, sent: { customs: customSections, overrides: sectionOverrides } }));
      }
    },
    [ctx, fields, customSections, mediaMap, cover, revisionRows, sectionOverrides]
  );

  useEffect(() => {
    if (!ctx || !checked) return;
    const t = window.setTimeout(() => persistLocalNow(), 500);
    return () => window.clearTimeout(t);
  }, [ctx, checked, persistLocalNow]);

  useEffect(() => {
    if (!ctx || !checked) return;
    let pending = '';
    try {
      pending = sessionStorage.getItem('mci_om_pending_server_save') || '';
    } catch {
      pending = '';
    }
    const next = pendingSignInSave({ pending, documentNumber: ctx.documentNumber, held: !!serverHold });
    if (next === 'none') return;
    // Paused for the server: the pending save waits (it stays pending for the reload after a 200).
    if (next === 'hold') {
      setDraftStatus(HELD_SAVE_MESSAGE);
      return;
    }
    try {
      sessionStorage.removeItem('mci_om_pending_server_save');
    } catch {
      
    }
    void postDraft(false);
  }, [ctx, checked, postDraft, serverHold]);

  // Read by window listeners; set during render so it is current before any effect of this commit runs.
  serverHoldRef.current = !!serverHold;
  const persistLocalRef = useRef(persistLocalNow);
  persistLocalRef.current = persistLocalNow;

  const postDraftRef = useRef(postDraft);
  useEffect(() => {
    postDraftRef.current = postDraft;
  }, [postDraft]);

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
      isBusy: () => serverBusyRef.current,
      save: () => void postDraftRef.current(false),
      onHeld: () => {
        persistLocalRef.current(true);
        setDraftStatus(HELD_SAVE_MESSAGE);
        window.setTimeout(() => setDraftStatus(''), 8000);
      },
      onGaveUp: () => {
        setDraftStatus('Saved in this browser only. Another save was still running; click Save Draft.');
        window.setTimeout(() => setDraftStatus(''), 8000);
      },
      later,
    });
    const saveNow = createSaveNowResponder(
      () => serverBusyRef.current,
      () => postDraftRef.current(false)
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
  }, []);

  // Tell a dashboard in another tab that this book is open here, so it does not rename it underneath us.
  const openDocNumber = ctx?.documentNumber || '';
  useEffect(() => {
    if (!openDocNumber) return;
    markBookOpenedHere(openDocNumber);
    return answerOpenBookProbes(() => openDocNumber);
  }, [openDocNumber]);

  useEffect(() => {
    if (!ctx || !checked || serverHold) return;
    if (!isOmAutosaveOn()) return;
    const t = window.setTimeout(() => {
      void postDraft(true);
    }, 10000);
    return () => window.clearTimeout(t);
  }, [ctx, checked, serverHold, fields, customSections, cover, revisionRows, sectionOverrides, mediaMap, postDraft]);

  // Ask the server again while on hold: a 200 turns AutoSave on, a 404 for a known book shows it as missing.
  useEffect(() => {
    if (!serverHold || !openDocNumber) return;
    let stop = false;
    const t = window.setInterval(async () => {
      try {
        const res = await fetch('/api/drafts/' + encodeURIComponent(openDocNumber));
        if (stop) return;
        const known =
          res.status === 404 &&
          (serverHold.flagged || isServerKnown(openDocNumber, (k) => localStorage.getItem(k)));
        const outcome = holdPollOutcome(res.status, known);
        if (outcome === 'reload') {
          markServerKnown(openDocNumber);
          // Load the server copy properly instead of saving over it from what was painted here.
          window.location.reload();
        } else if (outcome === 'missing') {
          // ctx stays set from the hold; markMissing blocks every server save from here on.
          markMissing(openDocNumber);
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
    const onHide = () => persistLocalNow();
    window.addEventListener('beforeunload', onHide);
    window.addEventListener('pagehide', onHide);
    const onVis = () => {
      if (document.visibilityState === 'hidden') persistLocalNow();
    };
    document.addEventListener('visibilitychange', onVis);
    const onToggle = () => {
      if (isOmAutosaveOn() && !serverHoldRef.current) void postDraft(true);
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
        // A stored context written for another manual (another tab, a bookmark, a reload) is not used:
        // the opened manual's own saved details are. A launcher's one-time mark is used up here.
        const boot0 = readBootContext(bootDoc, localStorage);
        if (!boot0) {
          if (!cancelled) setChecked(true);
          return;
        }
        const rawCtx: Record<string, unknown> | null = boot0.ctx;
        const launched = boot0.launched;
        const firstCtx = rawCtx ? normalizeContext(rawCtx) : null;
        if (!rawCtx || !firstCtx) {
          if (!cancelled) setChecked(true);
          return;
        }
        const openedCtx: Record<string, unknown> = rawCtx;
        let parsed: OmBuilderContext = firstCtx;
        let localDraft: DraftLike | null = null;
        try {
          const draftRaw = localStorage.getItem('mci_om_draft_' + parsed.documentNumber);
          if (draftRaw) localDraft = JSON.parse(draftRaw);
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
          applyDraftToState(parsed, draft, {
            setFields,
            setMediaMap,
            setCustomSections,
            setCover,
            setRevisionRows,
            setCtx,
            setSectionOverrides,
          });
          setCreatedAt(draft?.createdAt);
          const dctx = (draft?.ctx || {}) as {
            projectType?: string;
            wetTemplateId?: string;
            psTemplateId?: string;
            blankDocument?: boolean;
          };
          const pt = dctx.projectType || parsed.projectType;
          const wetId = parsed.wetTemplateId || dctx.wetTemplateId;
          const psId = parsed.psTemplateId || dctx.psTemplateId;
          const blank = !!(parsed.blankDocument || dctx.blankDocument);
          setOpenMajors(defaultOpenMajors(pt, wetId, psId, blank));
          setOpenSubs(defaultOpenSubs(pt, wetId, psId, blank));
        };
        // Opened by link or reload: wait for the server before showing or saving anything, so a
        // renamed or deleted number is not brought back from a stale local copy.
        const fromManual = isOpenedFromManual(openedCtx);
        const waitForServer = !launched;
        if (!cancelled && !waitForServer) {
          paint(localDraft as LoadedDraft | null);
          setChecked(true);
        }
        let serverDraft: DraftLike | null = null;
        let serverStatus: number | null = null;
        const ctrl = new AbortController();
        const timer = window.setTimeout(() => ctrl.abort(), 12000);
        try {
          const res = await fetch('/api/drafts/' + encodeURIComponent(parsed.documentNumber), {
            signal: ctrl.signal,
          });
          serverStatus = res.status;
          if (res.ok) {
            const data = await res.json();
            if (data.draft) {
              serverDraft = {
                fields: data.draft.fields,
                customSections: data.draft.customSections,
                mediaMap: data.draft.mediaMap,
                cover: data.draft.cover,
                revisionRows: data.draft.revisionRows,
                ctx: data.draft.ctx,
                sectionOverrides: data.draft.sectionOverrides,
                savedAt: data.draft.updatedAt || data.draft.savedAt,
                updatedAt: data.draft.updatedAt,
                createdAt: data.draft.createdAt,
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
        if (isMissingManual({ openedCtx, serverStatus, serverKnown, launched })) {
          if (!cancelled) {
            try {
              localStorage.removeItem('mci_om_load_from_server');
            } catch {
              
            }
            missingDocRef.current = parsed.documentNumber;
            setMissingDoc(parsed.documentNumber);
            setChecked(true);
          }
          return;
        }
        if (!cancelled && needsServerHold({ serverStatus, launched })) {
          setServerHold({ status: serverStatus, flagged: fromManual });
        }
        const draft = resolveDraftForLoad(serverDraft, localDraft) as LoadedDraft | null;
        let adopted = false;
        if (draft && isOpenedFromManual(openedCtx) && draft.ctx) {
          const next = normalizeContext(contextAfterLoad(openedCtx, draft.ctx));
          if (next) {
            parsed = next;
            adopted = true;
          }
        }
        if (waitForServer) {
          if (!cancelled) {
            if (fromManual) {
              try {
                localStorage.setItem('mci_om_context', JSON.stringify(parsed));
              } catch {
                
              }
            }
            paint((draft || localDraft) as LoadedDraft | null);
            setChecked(true);
          }
        } else if (!cancelled && draft && (draft !== localDraft || adopted)) paint(draft);
        try {
          localStorage.removeItem('mci_om_load_from_server');
        } catch {
          
        }
      } catch {
        
      }
      if (!cancelled) setChecked(true);
    }
    boot();
    return () => {
      cancelled = true;
    };
  }, []);

  const setField = useCallback((id: string, value: string) => {
    setFields((prev) => ({ ...prev, [id]: value }));
  }, []);

  const onMediaChange = useCallback((key: string, media: SectionMedia) => {
    setMediaMap((prev) => {
      const next = { ...prev, [key]: media };
      mediaMapRef.current = next;
      try {
        // The open manual's number, not the shared last-opened context (another tab may have changed it).
        if (openDocNumber) saveLocalMediaMirror(openDocNumber, next);
      } catch {
        
      }
      return next;
    });
  }, [openDocNumber]);

  const handleDocumentNumberChange = useCallback((n: string) => {
    setCtx((prev) => {
      if (!prev) return prev;
      const next = { ...prev, documentNumber: n };
      try {
        localStorage.setItem('mci_om_context', JSON.stringify(next));
      } catch {
        
      }
      return next;
    });
  }, []);

  const renameSection = useCallback((id: string, title: string) => {
    setSectionOverrides((prev) => ({ ...prev, titles: { ...prev.titles, [id]: title } }));
  }, []);
  const tpl = useMemo(
    () =>
      getOmTemplate(ctx?.projectType, {
        wetTemplateId: ctx?.wetTemplateId,
        psTemplateId: ctx?.psTemplateId,
        blankDocument: ctx?.blankDocument,
        docType: ctx?.docType,
        documentNumber: ctx?.documentNumber,
        wspTemplateId: ctx?.wspTemplateId,
      }),
    [
      ctx?.projectType,
      ctx?.wetTemplateId,
      ctx?.psTemplateId,
      ctx?.blankDocument,
      ctx?.docType,
      ctx?.documentNumber,
      ctx?.wspTemplateId,
    ]
  );
  const deleteSection = useCallback((id: string) => {
    const hidden = sectionOverrides.hidden.includes(id)
      ? sectionOverrides.hidden
      : [...sectionOverrides.hidden, id];
    const flowed = reflowSectionNumbers(
      tpl.fixed,
      Object.values(customSections).flat(),
      sectionOverrides.numbers || {},
      hidden,
      tpl.parentHeadings
    );
    const layout = { fixed: tpl.fixed, customs: Object.values(customSections).flat(), numberOverrides: sectionOverrides.numbers || {}, parentTitles: tpl.parentHeadings };
    const removedAfter = recordRemoved(layout, sectionOverrides.hidden, hidden, sectionOverrides.removedAfter);
    const removedUnder = recordRemovedUnder(layout, sectionOverrides.hidden, hidden, sectionOverrides.removedUnder);
    setCustomSections((cur) =>
      zipCustomSections(cur, flowed.customs, { fixed: tpl.fixed, numberOverrides: flowed.numberOverrides, hiddenIds: hidden })
    );
    setSectionOverrides((prev) =>
      withRemovedUnder(withRemovedAfter({ ...prev, hidden, numbers: flowed.numberOverrides }, removedAfter), removedUnder)
    );
  }, [tpl, customSections, sectionOverrides.hidden, sectionOverrides.numbers, sectionOverrides.removedAfter, sectionOverrides.removedUnder]);
  const hideIds = useCallback((ids: string[]) => {
    const hidden = mergeHidden(sectionOverrides.hidden, ids);
    const flowed = reflowSectionNumbers(
      tpl.fixed,
      Object.values(customSections).flat(),
      sectionOverrides.numbers || {},
      hidden,
      tpl.parentHeadings
    );
    const layout = { fixed: tpl.fixed, customs: Object.values(customSections).flat(), numberOverrides: sectionOverrides.numbers || {}, parentTitles: tpl.parentHeadings };
    const removedAfter = recordRemoved(layout, sectionOverrides.hidden, hidden, sectionOverrides.removedAfter);
    const removedUnder = recordRemovedUnder(layout, sectionOverrides.hidden, hidden, sectionOverrides.removedUnder);
    setHiddenSectionIds(hidden);
    setCustomSections((cur) =>
      zipCustomSections(cur, flowed.customs, { fixed: tpl.fixed, numberOverrides: flowed.numberOverrides, hiddenIds: hidden })
    );
    setSectionOverrides((prev) =>
      withRemovedUnder(withRemovedAfter({ ...prev, hidden, numbers: flowed.numberOverrides }, removedAfter), removedUnder)
    );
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
    setCustomSections((cur) =>
      zipCustomSections(cur, res.customs, { fixed: tpl.fixed, numberOverrides: res.numberOverrides, hiddenIds: res.hidden })
    );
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
    return removedItems(tpl.fixed, sectionOverrides.hidden, titleOf);
  }, [tpl, sectionOverrides.hidden, sectionOverrides.titles]);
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
        setMediaMap((prev) => {
          const cur = prev[pid] || emptyMedia();
          const boxes = sectionTextBoxes(cur);
          const rest = { ...cur };
          delete rest.textBox;
          const next: MediaMap = {
            ...prev,
            [pid]: {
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
            },
          };
          mediaMapRef.current = next;
          return next;
        });
        return;
      }
      const allCustoms = Object.values(customSections).flat();
      const result = insertCustomAfter({
        major,
        contextNum,
        level: data.level,
        title: data.title,
        content: data.content,
        fixed: tpl.fixed,
        customs: allCustoms,
        numberOverrides: sectionOverrides.numbers || {},
        hiddenIds: sectionOverrides.hidden || [],
      });
      if (result.refused) {
        window.alert(result.refused);
        return;
      }
      setCustomSections((prev) =>
        zipCustomSections(prev, result.customs, {
          fixed: tpl.fixed,
          numberOverrides: result.numberOverrides,
          hiddenIds: sectionOverrides.hidden || [],
        })
      );
      setSectionOverrides((prev) => ({ ...prev, numbers: result.numberOverrides }));
    },
    [tpl.fixed, customSections, sectionOverrides.numbers, sectionOverrides.hidden]
  );

  const handleChangeLevel = useCallback(
    (major: number, id: string, level: SectionLevel) => {
      const all = Object.values(customSections).flat();
      const target = all.find((s) => s.id === id);
      if (!target || target.level === level) return;
      const result = changeCustomLevel({
        id,
        nextLevel: level,
        major,
        fixed: tpl.fixed,
        customs: all,
        numberOverrides: sectionOverrides.numbers || {},
        hiddenIds: sectionOverrides.hidden || [],
      });
      if (!result) return;
      if (result.refused) {
        window.alert(result.refused);
        return;
      }
      const kids = customSubsections(target, all);
      if (!window.confirm(levelChangeConfirmText(target, level, kids.length))) return;
      setCustomSections((prev) =>
        zipCustomSections(prev, result.customs, {
          fixed: tpl.fixed,
          numberOverrides: result.numberOverrides,
          hiddenIds: sectionOverrides.hidden || [],
        })
      );
      // The user's level wins: a restore no longer takes this section (or its subsections) back.
      setSectionOverrides((prev) => forgetRemovedCustoms({ ...prev, numbers: result.numberOverrides }, [id, ...kids.map((s) => s.id)]));
    },
    [tpl.fixed, customSections, sectionOverrides.numbers, sectionOverrides.hidden]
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
      const result = deleteCustomAndResequence({
        major,
        idToDelete: id,
        fixed: tpl.fixed,
        customs: Object.values(customSections).flat(),
        numberOverrides: sectionOverrides.numbers || {},
        hiddenIds: sectionOverrides.hidden || [],
      });
      setCustomSections((prev) =>
        zipCustomSections(prev, result.customs, {
          fixed: tpl.fixed,
          numberOverrides: result.numberOverrides,
          hiddenIds: sectionOverrides.hidden || [],
        })
      );
      setSectionOverrides((prev) => ({ ...prev, numbers: result.numberOverrides }));
    },
    [tpl.fixed, customSections, sectionOverrides.numbers, sectionOverrides.hidden]
  );

  const handleMoveCustom = useCallback(
    (major: number, id: string, dir: -1 | 1) => {
      const result = moveCustomSibling({
        id,
        dir,
        fixed: tpl.fixed,
        customs: Object.values(customSections).flat(),
        numberOverrides: sectionOverrides.numbers || {},
        hiddenIds: sectionOverrides.hidden || [],
      });
      if (!result) return;
      const all = Object.values(customSections).flat();
      const target = all.find((s) => s.id === id);
      const moved = target ? [id, ...customSubsections(target, all).map((s) => s.id)] : [id];
      setCustomSections((prev) =>
        zipCustomSections(prev, result.customs, {
          fixed: tpl.fixed,
          numberOverrides: result.numberOverrides,
          hiddenIds: sectionOverrides.hidden || [],
        })
      );
      // Where the user moved it wins: a restore no longer takes this section (or its subsections) back.
      setSectionOverrides((prev) => forgetRemovedCustoms({ ...prev, numbers: result.numberOverrides }, moved));
    },
    [tpl.fixed, customSections, sectionOverrides.numbers, sectionOverrides.hidden]
  );

  const canMove = useCallback(
    (major: number, id: string, dir: -1 | 1) =>
      canMoveCustomSibling({
        id,
        dir,
        fixed: tpl.fixed,
        customs: customSections[major] || [],
        numberOverrides: sectionOverrides.numbers || {},
        hiddenIds: sectionOverrides.hidden || [],
      }),
    [tpl.fixed, customSections, sectionOverrides.numbers, sectionOverrides.hidden]
  );

  const extraMajors = useMemo(
    () => builderExtraMajors(customSections, tpl, sectionOverrides.hidden),
    [customSections, tpl.majorSectionCount, sectionOverrides.hidden]
  );

  const xrefValue = useMemo<XrefContextValue>(() => {
    const model: XrefModel = {
      fixed: tpl.fixed,
      customSections,
      overrides: sectionOverrides,
      parentHeadings: tpl.parentHeadings,
    };
    const openMajor = (major: number) => openCanvasMajor(major, tpl.sectionGroups, setOpenMajors, setOpenSubs);
    const jump = (id: string) => jumpToXref(id, model, { openMajor, notice: (m) => window.alert(m) });
    const fullPage = (id: string) => xrefFullPage(id, model);
    return { targets: listXrefTargets(model), resolve: (id: string) => resolveXref(id, model), jump, fullPage };
  }, [tpl.fixed, tpl.parentHeadings, tpl.sectionGroups, customSections, sectionOverrides]);

  // Locked tables show their print view, so they need the caption print gives them. Only built when a table is locked.
  const anyTableLocked = useMemo(
    () => Object.values(mediaMap || {}).some((m) => (m?.tables || []).some((t) => isTableLocked(t))),
    [mediaMap]
  );
  const tablePrintValue = useMemo<TablePrintContextValue>(() => {
    if (!ctx || !anyTableLocked) return {};
    const captions = buildDocumentTableCaptions({ ctx, fields, fixed: tpl.fixed, customSections, mediaMap, sectionOverrides });
    return { captionFor: captionLookup(captions) };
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
    setTimeout(() => previewRef.current?.scrollIntoView({ behavior: 'smooth' }), 50);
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
      await exportOmPdf(html, `${safeName}.pdf`, mediaMap, ctx.projectType, sectionOverrides);
    } catch (err) {
      console.error(err);
      alert(err instanceof Error ? err.message : 'Generate PDF failed');
    } finally {
      setPdfBusy(false);
    }
  };

  const saveDraft = async () => {
    if (!ctx) {
      alert('No document context \u2014 open O&M from the generator first.');
      return;
    }
    setSaveBusy(true);
    setDraftStatus('');
    try {
      await postDraft(false);
    } finally {
      setSaveBusy(false);
    }
  };

  if (!checked) {
    return (
      <div className="flex items-center justify-center py-24">
        <p className="text-sm text-gray-400">Loading…</p>
      </div>
    );
  }

  if (missingDoc) {
    return (
      <main className="max-w-[960px] mx-auto p-6">
        <div className="bg-white border border-mci-border rounded-lg p-8 shadow-sm text-center" data-testid="om-missing-manual">
          <h1 className="text-lg font-bold text-mci-charcoal mb-2">Manual not found</h1>
          <p className="text-sm text-gray-600 mb-6">{missingManualMessage(missingDoc)}</p>
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-2 text-sm font-semibold px-4 py-2 rounded bg-mci-red text-white hover:bg-mci-red-dark"
          >
            ← Dashboard
          </Link>
        </div>
      </main>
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
    <OmBuilderCanvas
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
      handleDocumentNumberChange={handleDocumentNumberChange}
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
    />
    </TablePrintContext.Provider>
    </SafetyLegendContext.Provider>
    </XrefContext.Provider>
  );
}
