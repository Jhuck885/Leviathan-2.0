'use client';

import { useEffect, useState, useCallback, useRef, useMemo } from 'react';
import Link from 'next/link';
import { type CustomSection, type AddSectionPayload } from './OmSectionInsert';
import { DraftsList } from './DraftsList';
import { OmBuilderCanvas } from './OmBuilderCanvas';
import {
  type MediaMap,
  type SectionMedia,
  mediaMapForDraftSave,
  shrinkCoverImage,
} from '@/lib/om-media';
import {
  type OmCoverData,
  type RevisionRow,
  emptyCover,
  defaultRevisionRows,
} from '@/lib/om-front-matter';
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { exportOmPdf } from '@/lib/om-pdf-export';
import { getOmTemplate, emptyFieldMap } from '@/lib/om-template';
import {
  type SectionOverrides,
  emptySectionOverrides,
} from '@/lib/om-section-overrides';
import {
  insertCustomAfter,
  moveCustomSibling,
  deleteCustomAndResequence,
  canMoveCustomSibling,
} from '@/lib/om-section-numbering';
import { rebucketCustomSections, standaloneCustomMajors } from '@/lib/om-custom-buckets';
import { resolveDraftForLoad, type DraftLike } from '@/lib/om-draft-merge';
import { bootDocumentNumberFromWindow } from '@/lib/om-draft-boot';
import { saveLocalMediaMirror } from '@/lib/om-local-media';
import {
  persistOmDraftLocal,
  isOmAutosaveOn,
  OM_AUTOSAVE_EVENT,
  applyLocalDraftSidecars,
} from '@/lib/om-builder-autosave';
import { mergeHidden } from '@/lib/om-hide-sections';
import { setHiddenSectionIds } from '@/lib/om-visible-majors';
import {
  type OmBuilderContext,
  type FieldMap,
  type LoadedDraft,
  normalizeContext,
  defaultOpenMajors,
  defaultOpenSubs,
  applyDraftToState,
} from '@/lib/om-builder-model';

export type { OmBuilderContext };

export function OmBuilder() {
  const [ctx, setCtx] = useState<OmBuilderContext | null>(null);
  const [checked, setChecked] = useState(false);
  const [fields, setFields] = useState<FieldMap>(emptyFieldMap);
  const [customSections, setCustomSections] = useState<Record<number, CustomSection[]>>({});
  const [mediaMap, setMediaMap] = useState<MediaMap>({});
  const [cover, setCover] = useState<OmCoverData>(() => emptyCover());
  const [revisionRows, setRevisionRows] = useState<RevisionRow[]>([]);
  const [sectionOverrides, setSectionOverrides] = useState<SectionOverrides>(() => emptySectionOverrides());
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

  const postDraft = useCallback(
    async (silent: boolean) => {
      if (!ctx || serverBusyRef.current) return false;
      const coverOut = await shrinkCoverImage(cover);
      if (coverOut.systemImageDataUrl !== cover.systemImageDataUrl) setCover(coverOut);
      const savedAt = new Date().toISOString();
      persistOmDraftLocal({
        documentNumber: ctx.documentNumber,
        ctx: { ...ctx, sectionOverrides },
        fields,
        customSections: rebucketCustomSections(customSections),
        mediaMap: mediaMapRef.current || mediaMap,
        cover: coverOut,
        revisionRows,
        sectionOverrides,
        status: 'draft',
        savedAt,
      });
      const liveMedia = mediaMapRef.current || mediaMap;
      const serverPayload = {
        documentNumber: ctx.documentNumber,
        ctx: { ...ctx, sectionOverrides },
        fields,
        customSections: rebucketCustomSections(customSections),
        mediaMap: mediaMapForDraftSave(liveMedia),
        cover: coverOut,
        revisionRows,
        sectionOverrides,
        status: 'draft' as const,
        savedAt,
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
      try {
        const res = await fetch('/api/drafts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(serverPayload),
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok && data.ok) {
          lastServerStampRef.current = stamp;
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
        setDraftStatus(
          'Saved in this browser only. ' + (data.error || 'The server did not keep this book.')
        );
        setTimeout(() => setDraftStatus(''), 8000);
        return res.ok;
      } catch {
        setDraftStatus('Saved in this browser only (server unreachable).');
        setTimeout(() => setDraftStatus(''), 8000);
        return false;
      } finally {
        serverBusyRef.current = false;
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
    const onSave = () => {
      void postDraft(false);
    };
    const onSaveNow = (event: Event) => {
      const done = (event as CustomEvent<{ done?: (ok: boolean) => void }>).detail?.done;
      void postDraft(false).then((ok) => done?.(ok));
    };
    window.addEventListener('mci-om-save-draft', onSave);
    window.addEventListener('mci-om-save-draft-now', onSaveNow);
    return () => {
      window.removeEventListener('mci-om-save-draft', onSave);
      window.removeEventListener('mci-om-save-draft-now', onSaveNow);
    };
  }, [postDraft]);

  useEffect(() => {
    if (!ctx || !checked) return;
    if (!isOmAutosaveOn()) return;
    const t = window.setTimeout(() => {
      void postDraft(true);
    }, 10000);
    return () => window.clearTimeout(t);
  }, [ctx, checked, fields, customSections, cover, revisionRows, sectionOverrides, mediaMap, postDraft]);

  useEffect(() => {
    const onHide = () => persistLocalNow();
    window.addEventListener('beforeunload', onHide);
    window.addEventListener('pagehide', onHide);
    const onVis = () => {
      if (document.visibilityState === 'hidden') persistLocalNow();
    };
    document.addEventListener('visibilitychange', onVis);
    const onToggle = () => {
      if (isOmAutosaveOn()) void postDraft(true);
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
        let raw = '';
        try {
          raw = localStorage.getItem('mci_om_context') || '';
        } catch {
          raw = '';
        }
        if (!bootDoc && !raw) {
          if (!cancelled) setChecked(true);
          return;
        }
        let parsed: OmBuilderContext | null = null;
        if (raw) {
          try {
            parsed = normalizeContext(JSON.parse(raw));
          } catch {
            parsed = null;
          }
        }
        if (bootDoc) {
          parsed = parsed
            ? { ...parsed, documentNumber: bootDoc }
            : normalizeContext({ documentNumber: bootDoc });
        }
        if (!parsed) {
          if (!cancelled) setChecked(true);
          return;
        }
        let localDraft: DraftLike | null = null;
        try {
          const draftRaw = localStorage.getItem('mci_om_draft_' + parsed.documentNumber);
          if (draftRaw) localDraft = JSON.parse(draftRaw);
        } catch {
          localDraft = null;
        }
        localDraft = applyLocalDraftSidecars(parsed.documentNumber, localDraft);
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
        if (!cancelled) {
          paint(localDraft as LoadedDraft | null);
          setChecked(true);
        }
        let serverDraft: DraftLike | null = null;
        const ctrl = new AbortController();
        const timer = window.setTimeout(() => ctrl.abort(), 12000);
        try {
          const res = await fetch('/api/drafts/' + encodeURIComponent(parsed.documentNumber), {
            signal: ctrl.signal,
          });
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
              };
            }
          }
        } catch {
          /* offline or slow — the book already on this browser stays open */
        } finally {
          window.clearTimeout(timer);
        }
        const draft = resolveDraftForLoad(serverDraft, localDraft) as LoadedDraft | null;
        if (!cancelled && draft && draft !== localDraft) paint(draft);
        try {
          localStorage.removeItem('mci_om_load_from_server');
        } catch {
          /* ignore */
        }
      } catch {
        /* ignore */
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
        const doc =
          (typeof window !== 'undefined' &&
            localStorage.getItem('mci_om_context') &&
            JSON.parse(localStorage.getItem('mci_om_context') || '{}').documentNumber) ||
          '';
        if (doc) saveLocalMediaMirror(String(doc), next);
      } catch {
        /* ignore */
      }
      return next;
    });
  }, []);

  const handleDocumentNumberChange = useCallback((n: string) => {
    setCtx((prev) => {
      if (!prev) return prev;
      const next = { ...prev, documentNumber: n };
      try {
        localStorage.setItem('mci_om_context', JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  }, []);

  const renameSection = useCallback((id: string, title: string) => {
    setSectionOverrides((prev) => ({ ...prev, titles: { ...prev.titles, [id]: title } }));
  }, []);
  const deleteSection = useCallback((id: string) => {
    setSectionOverrides((prev) => ({
      ...prev,
      hidden: prev.hidden.includes(id) ? prev.hidden : [...prev.hidden, id],
    }));
  }, []);
  const hideIds = useCallback((ids: string[]) => {
    setSectionOverrides((prev) => {
      const hidden = mergeHidden(prev.hidden, ids);
      setHiddenSectionIds(hidden);
      return { ...prev, hidden };
    });
  }, []);
  const toggleMajor = (n: number) => setOpenMajors((prev) => ({ ...prev, [n]: !prev[n] }));
  const toggleSub = (key: string) => setOpenSubs((prev) => ({ ...prev, [key]: !prev[key] }));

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

  const handleAddSection = useCallback(
    (major: number, data: AddSectionPayload) => {
      const contextNum = (data.insertAfter || String(major)).trim();
      const allCustoms =
        data.level === 1
          ? Object.values(customSections).flat()
          : customSections[major] || [];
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
      setCustomSections((prev) => {
        if (data.level === 1) {
          const map: Record<number, CustomSection[]> = {};
          result.customs.forEach((s) => {
            const dest = parseInt(String(s.sectionNum).split('.')[0], 10) || major;
            if (!map[dest]) map[dest] = [];
            map[dest].push(s);
          });
          return rebucketCustomSections({ ...prev, ...map });
        }
        return rebucketCustomSections({ ...prev, [major]: result.customs });
      });
      setSectionOverrides((prev) => ({ ...prev, numbers: result.numberOverrides }));
    },
    [tpl.fixed, customSections, sectionOverrides.numbers, sectionOverrides.hidden]
  );

  const handleDeleteCustom = useCallback(
    (major: number, id: string) => {
      const result = deleteCustomAndResequence({
        major,
        idToDelete: id,
        fixed: tpl.fixed,
        customs: customSections[major] || [],
        numberOverrides: sectionOverrides.numbers || {},
        hiddenIds: sectionOverrides.hidden || [],
      });
      setCustomSections((prev) => rebucketCustomSections({ ...prev, [major]: result.customs }));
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
        customs: customSections[major] || [],
        numberOverrides: sectionOverrides.numbers || {},
        hiddenIds: sectionOverrides.hidden || [],
      });
      if (!result) return;
      setCustomSections((prev) => rebucketCustomSections({ ...prev, [major]: result.customs }));
      setSectionOverrides((prev) => ({ ...prev, numbers: result.numberOverrides }));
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
    () => standaloneCustomMajors(customSections, tpl.majorSectionCount, sectionOverrides.hidden),
    [customSections, tpl.majorSectionCount, sectionOverrides.hidden]
  );

  const buildPreviewHTML = (): string => {
    if (!ctx) return '';
    return buildOmDocumentHtml({
      ctx,
      cover,
      revisionRows: revisionRows.length ? revisionRows : defaultRevisionRows(ctx),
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
      const safeName = (ctx.documentNumber || 'OM').replace(/[^a-zA-Z0-9._\-\u2013\u2014 ]/g, '_');
      await exportOmPdf(html, `${safeName}.pdf`, mediaMap, ctx.projectType);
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
      setRevisionRows={setRevisionRows}
      sectionOverrides={sectionOverrides}
      setCtx={setCtx}
      handleDocumentNumberChange={handleDocumentNumberChange}
      handleAddSection={handleAddSection}
      handleDeleteCustom={handleDeleteCustom}
      handleMoveCustom={handleMoveCustom}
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
  );
}
