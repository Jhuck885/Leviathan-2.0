'use client';

import { useEffect, useState, useCallback, useRef, useMemo } from 'react';
import Link from 'next/link';
import { OmSectionInsert, type CustomSection, type AddSectionPayload } from './OmSectionInsert';
import { CustomSectionsBlock } from './CustomSectionsBlock';
import { OmFieldBlock } from './OmFieldBlock';
import { OmCoverPanel } from './OmCoverPanel';
import { DraftsList } from './DraftsList';
import { DocumentContextBar } from './DocumentContextBar';
import { OmBuilderToolsSlot } from './OmBuilderToolsSlot';
import { OmStripToIntro } from './OmStripToIntro';
import {
  type MediaMap,
  type SectionMedia,
  OM_FONT_STACK,
  mediaMapForDraftSave,
} from '@/lib/om-media';
import {
  type OmCoverData,
  type RevisionRow,
  emptyCover,
  defaultRevisionRows,
} from '@/lib/om-front-matter';
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { exportOmPdf } from '@/lib/om-pdf-export';
import { getOmTemplate, emptyFieldMap, majorBodyFieldId } from '@/lib/om-template';
import { initialOmFields, initialOmMedia } from '@/lib/om-defaults';
import {
  type SectionOverrides,
  emptySectionOverrides,
  normalizeSectionOverrides,
  isHidden,
  resolveSectionTitle,
  resolveSectionNum,
} from '@/lib/om-section-overrides';
import {
  insertCustomAfter,
  moveCustomSibling,
  deleteCustomAndResequence,
  canMoveCustomSibling,
} from '@/lib/om-section-numbering';
import { rebucketCustomSections } from '@/lib/om-custom-buckets';
import { getWetTemplateMeta } from '@/lib/om-wet-templates';
import { resolveDraftForLoad, type DraftLike } from '@/lib/om-draft-merge';
import { bootDocumentNumberFromWindow } from '@/lib/om-draft-boot';
import { applyLocalMediaMirror, saveLocalMediaMirror } from '@/lib/om-local-media';
import { idsForMajor, idsExceptIntroduction, mergeHidden } from '@/lib/om-hide-sections';

export interface OmBuilderContext {
  documentNumber: string;
  projectType: string;
  projectNumber: string;
  client: string;
  description: string;
  docType: string;
  docTypeName: string;
  revision: string;
  revisionLabel: string;
  wetTemplateId?: string;
}

type FieldMap = Record<string, string>;

function normalizeContext(raw: Record<string, unknown>): OmBuilderContext | null {
  const documentNumber = String(raw.documentNumber || raw.num || '');
  if (!documentNumber) return null;
  const wetTemplateId = raw.wetTemplateId ? String(raw.wetTemplateId) : undefined;
  return {
    documentNumber,
    projectType: String(raw.projectType || raw.proj || ''),
    projectNumber: String(raw.projectNumber || raw.projNum || ''),
    client: String(raw.client || ''),
    description: String(raw.description || raw.desc || ''),
    docType: String(raw.docType || raw.type || ''),
    docTypeName: String(raw.docTypeName || raw.typeName || ''),
    revision: String(raw.revision || raw.rev || ''),
    revisionLabel: String(raw.revisionLabel || ''),
    wetTemplateId,
  };
}

function migrateCustoms(raw: unknown): Record<number, CustomSection[]> {
  if (!raw || typeof raw !== 'object') return {};
  const out: Record<number, CustomSection[]> = {};
  Object.entries(raw as Record<string, unknown[]>).forEach(([k, list]) => {
    const major = parseInt(k, 10);
    if (!Array.isArray(list)) return;
    out[major] = list.map((item: any, i: number) => {
      const lvl: 1 | 2 | 3 = item.level === 1 ? 1 : item.level === 3 ? 3 : 2;
      return {
        id: String(item.id || 'c' + Date.now() + i),
        sectionNum: String(item.sectionNum || `${major}.${10 + i}`),
        title: String(item.title || 'Custom'),
        content: String(item.content || ''),
        level: lvl,
        insertAfter: item.insertAfter ? String(item.insertAfter) : undefined,
      };
    });
  });
  return rebucketCustomSections(out);
}

function defaultOpenMajors(projectType?: string, wetTemplateId?: string): Record<number, boolean> {
  const o: Record<number, boolean> = {};
  getOmTemplate(projectType, { wetTemplateId }).sectionGroups.forEach((g) => {
    o[g.major] = true;
  });
  return o;
}

function defaultOpenSubs(projectType?: string, wetTemplateId?: string): Record<string, boolean> {
  const o: Record<string, boolean> = {};
  getOmTemplate(projectType, { wetTemplateId }).sectionGroups.forEach((g) => {
    g.subs.forEach((s) => {
      o[s.key] = true;
    });
  });
  return o;
}

type LoadedDraft = {
  fields?: Record<string, string>;
  customSections?: unknown;
  mediaMap?: MediaMap;
  cover?: Partial<OmCoverData>;
  revisionRows?: RevisionRow[];
  ctx?: Record<string, unknown>;
  sectionOverrides?: unknown;
  savedAt?: string;
  updatedAt?: string;
};

function extractOverrides(draft: LoadedDraft | null): SectionOverrides {
  if (!draft) return emptySectionOverrides();
  if (draft.sectionOverrides) return normalizeSectionOverrides(draft.sectionOverrides);
  if (draft.ctx && typeof draft.ctx === 'object' && (draft.ctx as any).sectionOverrides) {
    return normalizeSectionOverrides((draft.ctx as any).sectionOverrides);
  }
  return emptySectionOverrides();
}

function applyDraftToState(
  parsed: OmBuilderContext,
  draft: LoadedDraft | null,
  setters: {
    setFields: (v: FieldMap) => void;
    setMediaMap: (v: MediaMap) => void;
    setCustomSections: (v: Record<number, CustomSection[]>) => void;
    setCover: (v: OmCoverData) => void;
    setRevisionRows: (v: RevisionRow[]) => void;
    setCtx: (v: OmBuilderContext) => void;
    setSectionOverrides: (v: SectionOverrides) => void;
  }
) {
  let ctx = parsed;
  if (draft?.ctx && typeof draft.ctx === 'object') {
    const fromServer = normalizeContext(draft.ctx);
    if (fromServer) {
      ctx = {
        ...fromServer,
        documentNumber: parsed.documentNumber || fromServer.documentNumber,
        wetTemplateId: fromServer.wetTemplateId || parsed.wetTemplateId,
      };
    }
  }
  setters.setCtx(ctx);
  setters.setSectionOverrides(extractOverrides(draft));
  setters.setFields(
    initialOmFields(
      {
        projectType: ctx.projectType,
        description: ctx.description,
        client: ctx.client,
        wetTemplateId: ctx.wetTemplateId,
      },
      draft?.fields || null
    )
  );
  const mergedMedia = applyLocalMediaMirror(ctx.documentNumber, draft?.mediaMap || {});
  setters.setMediaMap(initialOmMedia(ctx.projectType, mergedMedia));
  if (draft?.customSections) setters.setCustomSections(migrateCustoms(draft.customSections));
  if (draft?.cover && typeof draft.cover === 'object') {
    setters.setCover({ ...emptyCover(), ...draft.cover });
  }
  if (Array.isArray(draft?.revisionRows) && draft.revisionRows.length) {
    setters.setRevisionRows(draft.revisionRows);
  } else {
    setters.setRevisionRows(defaultRevisionRows(ctx));
  }
}

export function OmBuilder() {
  const [ctx, setCtx] = useState<OmBuilderContext | null>(null);
  const [checked, setChecked] = useState(false);
  const [fields, setFields] = useState<FieldMap>(emptyFieldMap);
  const [customSections, setCustomSections] = useState<Record<number, CustomSection[]>>({});
  const [mediaMap, setMediaMap] = useState<MediaMap>({});
  const [cover, setCover] = useState<OmCoverData>(emptyCover);
  const [revisionRows, setRevisionRows] = useState<RevisionRow[]>([]);
  const [sectionOverrides, setSectionOverrides] = useState<SectionOverrides>(emptySectionOverrides);
  const [openMajors, setOpenMajors] = useState<Record<number, boolean>>(() => defaultOpenMajors());
  const [openSubs, setOpenSubs] = useState<Record<string, boolean>>(() => defaultOpenSubs());
  const [showPreview, setShowPreview] = useState(false);
  const [saveBusy, setSaveBusy] = useState(false);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [draftStatus, setDraftStatus] = useState('');
  const previewRef = useRef<HTMLDivElement>(null);
  const mediaMapRef = useRef<MediaMap>({});

  useEffect(() => {
    mediaMapRef.current = mediaMap;
  }, [mediaMap]);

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
        let serverDraft: DraftLike | null = null;
        try {
          const res = await fetch('/api/drafts/' + encodeURIComponent(parsed.documentNumber));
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
          /* offline */
        }
        let localDraft: DraftLike | null = null;
        try {
          const draftRaw = localStorage.getItem('mci_om_draft_' + parsed.documentNumber);
          if (draftRaw) localDraft = JSON.parse(draftRaw);
        } catch {
          localDraft = null;
        }
        const draft = resolveDraftForLoad(serverDraft, localDraft) as LoadedDraft | null;
        if (!cancelled) {
          applyDraftToState(parsed, draft, {
            setFields,
            setMediaMap,
            setCustomSections,
            setCover,
            setRevisionRows,
            setCtx,
            setSectionOverrides,
          });
          const pt =
            (draft?.ctx as { projectType?: string } | undefined)?.projectType || parsed.projectType;
          const wetId =
            (draft?.ctx as { wetTemplateId?: string } | undefined)?.wetTemplateId ||
            parsed.wetTemplateId;
          setOpenMajors(defaultOpenMajors(pt, wetId));
          setOpenSubs(defaultOpenSubs(pt, wetId));
        }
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
  const restoreSection = useCallback((id: string) => {
    setSectionOverrides((prev) => ({ ...prev, hidden: prev.hidden.filter((x) => x !== id) }));
  }, []);
  const hideIds = useCallback((ids: string[]) => {
    setSectionOverrides((prev) => ({ ...prev, hidden: mergeHidden(prev.hidden, ids) }));
  }, []);
  const toggleMajor = (n: number) => setOpenMajors((prev) => ({ ...prev, [n]: !prev[n] }));
  const toggleSub = (key: string) => setOpenSubs((prev) => ({ ...prev, [key]: !prev[key] }));

  const tpl = useMemo(
    () => getOmTemplate(ctx?.projectType, { wetTemplateId: ctx?.wetTemplateId }),
    [ctx?.projectType, ctx?.wetTemplateId]
  );

  const handleAddSection = useCallback(
    (major: number, data: AddSectionPayload) => {
      const contextNum = (data.insertAfter || String(major)).trim();
      const result = insertCustomAfter({
        major,
        contextNum,
        level: data.level,
        title: data.title,
        content: data.content,
        fixed: tpl.fixed,
        customs: customSections[major] || [],
        numberOverrides: sectionOverrides.numbers || {},
      });
      setCustomSections((prev) => rebucketCustomSections({ ...prev, [major]: result.customs }));
      setSectionOverrides((prev) => ({ ...prev, numbers: result.numberOverrides }));
    },
    [tpl.fixed, customSections, sectionOverrides.numbers]
  );

  const handleDeleteCustom = useCallback(
    (major: number, id: string) => {
      const result = deleteCustomAndResequence({
        major,
        idToDelete: id,
        fixed: tpl.fixed,
        customs: customSections[major] || [],
        numberOverrides: sectionOverrides.numbers || {},
      });
      setCustomSections((prev) => rebucketCustomSections({ ...prev, [major]: result.customs }));
      setSectionOverrides((prev) => ({ ...prev, numbers: result.numberOverrides }));
    },
    [tpl.fixed, customSections, sectionOverrides.numbers]
  );

  const handleMoveCustom = useCallback(
    (major: number, id: string, dir: -1 | 1) => {
      const result = moveCustomSibling({
        id,
        dir,
        fixed: tpl.fixed,
        customs: customSections[major] || [],
        numberOverrides: sectionOverrides.numbers || {},
      });
      if (!result) return;
      setCustomSections((prev) => rebucketCustomSections({ ...prev, [major]: result.customs }));
      setSectionOverrides((prev) => ({ ...prev, numbers: result.numberOverrides }));
    },
    [tpl.fixed, customSections, sectionOverrides.numbers]
  );

  const canMove = useCallback(
    (major: number, id: string, dir: -1 | 1) =>
      canMoveCustomSibling({
        id,
        dir,
        fixed: tpl.fixed,
        customs: customSections[major] || [],
        numberOverrides: sectionOverrides.numbers || {},
      }),
    [tpl.fixed, customSections, sectionOverrides.numbers]
  );

  const extraMajors = useMemo(
    () =>
      Object.keys(customSections)
        .map((k) => parseInt(k, 10))
        .filter((n) => n > tpl.majorSectionCount)
        .sort((a, b) => a - b),
    [customSections, tpl.majorSectionCount]
  );

  const fixedNumById = useMemo(
    () => Object.fromEntries(tpl.fixed.map(([id, _l, num]) => [id, num])),
    [tpl]
  );
  const fixedTitleById = useMemo(
    () => Object.fromEntries(tpl.fixed.map(([id, _l, _n, title]) => [id, title])),
    [tpl]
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
      alert('No document context — open O&M from the generator first.');
      return;
    }
    setPdfBusy(true);
    try {
      const html = buildPreviewHTML();
      const safeName = (ctx.documentNumber || 'OM').replace(/[^a-zA-Z0-9._\-–— ]/g, '_');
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
      alert('No document context — open O&M from the generator first.');
      return;
    }
    setSaveBusy(true);
    setDraftStatus('');
    const liveMedia = mediaMapRef.current || mediaMap;
    const serverPayload = {
      documentNumber: ctx.documentNumber,
      ctx: { ...ctx, sectionOverrides },
      fields,
      customSections: rebucketCustomSections(customSections),
      mediaMap: mediaMapForDraftSave(liveMedia),
      cover,
      revisionRows,
      sectionOverrides,
      status: 'draft' as const,
      savedAt: new Date().toISOString(),
    };
    const localPayload = { ...serverPayload, mediaMap: liveMedia };
    try {
      localStorage.setItem('mci_om_draft_' + ctx.documentNumber, JSON.stringify(localPayload));
      localStorage.setItem('mci_om_context', JSON.stringify(ctx));
      saveLocalMediaMirror(ctx.documentNumber, liveMedia);
    } catch (err) {
      console.error('Local save failed:', err);
    }
    try {
      const res = await fetch('/api/drafts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(serverPayload),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.database) setDraftStatus('Draft saved (server + browser figures).');
      else if (res.status === 503)
        setDraftStatus('Saved in this browser only — set DATABASE_URL on Vercel for shared drafts.');
      else if (!res.ok)
        setDraftStatus('Saved locally. Server error: ' + (data.error || res.statusText || 'unknown'));
      else setDraftStatus('Draft saved (local fallback).');
      setTimeout(() => setDraftStatus(''), 8000);
    } catch {
      setDraftStatus('Saved in this browser only (server unreachable).');
      setTimeout(() => setDraftStatus(''), 8000);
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

  const isTrt = (ctx.projectType || '').toUpperCase() === 'TRT';
  const wetLabel =
    tpl.wetTemplateLabel ||
    getWetTemplateMeta(ctx.wetTemplateId || null)?.label ||
    (isTrt ? 'WET O&M' : null);

  return (
    <>
      <div className="max-w-[960px] mx-auto px-3.5 py-4 pb-28">
        <DocumentContextBar ctx={ctx} onCtxChange={setCtx} />

        <div className="mb-4">
          <OmCoverPanel
            cover={cover}
            onCoverChange={setCover}
            revisionRows={revisionRows.length ? revisionRows : defaultRevisionRows(ctx)}
            onRevisionChange={setRevisionRows}
            documentNumber={ctx.documentNumber}
            projectType={ctx.projectType}
            onDocumentNumberChange={handleDocumentNumberChange}
          />
        </div>
        <div className="mb-3 rounded border border-[#00468B]/40 bg-blue-50 px-3 py-2 text-[11px] text-[#0d3d66]">
          <strong>Template:</strong>{' '}
          {isTrt ? (
            <>
              WET (TRT){wetLabel ? <> — <em>{wetLabel}</em></> : null}
            </>
          ) : (
            'Flowtronex (PS) — PS Go-By'
          )}
        </div>

        <OmStripToIntro
          hiddenCount={sectionOverrides.hidden.length}
          onKeepIntro={() => hideIds(idsExceptIntroduction(tpl.fixed))}
        />

        {sectionOverrides.hidden.length > 0 && (
          <div className="mb-3 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-[11px] text-amber-950">
            <strong>Removed ({sectionOverrides.hidden.length}):</strong>{' '}
            {sectionOverrides.hidden.map((id) => {
              const num = resolveSectionNum(id, fixedNumById[id] || id, sectionOverrides);
              const title = fixedTitleById[id] || id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => restoreSection(id)}
                  className="text-[10px] font-semibold px-2 py-0.5 rounded border border-amber-400 bg-white text-amber-900 hover:bg-amber-100 ml-1"
                >
                  Restore {num} {title}
                </button>
              );
            })}
          </div>
        )}

        {tpl.sectionGroups
          .filter(({ major }) => !isHidden(majorBodyFieldId(major), sectionOverrides))
          .map(({ major, subs }) => {
          const majorId = majorBodyFieldId(major);
          const isPackSection = tpl.isPackMajor(major);
          const majorTitle = resolveSectionTitle(
            majorId,
            tpl.majorTitles[major] || `Section ${major}`,
            sectionOverrides
          );
          const filteredSubs = subs
            .map((sub) => ({
              ...sub,
              fields: sub.fields.filter(([id]) => id !== majorId && !isHidden(id, sectionOverrides)),
            }))
            .filter((sub) => sub.fields.length > 0);
          return (
            <div key={major}>
              <div className="bg-white border border-mci-border rounded-md mb-2.5 overflow-hidden">
                <div
                  className="bg-mci-charcoal text-white px-3.5 py-2.5 flex items-center justify-between cursor-pointer select-none"
                  onClick={() => toggleMajor(major)}
                >
                  <h2 className="text-[13px] font-bold tracking-wide uppercase">
                    Section {major} — {majorTitle}
                  </h2>
                  <span className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
                    {major !== 1 ? (
                      <button
                        type="button"
                        onClick={() => hideIds(idsForMajor(tpl.fixed, major))}
                        className="text-[10px] font-semibold px-2 py-0.5 rounded bg-white/15 hover:bg-red-600"
                      >
                        Delete
                      </button>
                    ) : null}
                    <span className={`text-sm opacity-70 ${openMajors[major] ? 'rotate-180' : ''}`}>▾</span>
                  </span>
                </div>
                {openMajors[major] && (
                  <div>
                    <div className="px-3.5 py-3 border-b-2 border-[#00468B]/30 bg-[#eef4fa]">
                      <OmFieldBlock
                        id={majorId}
                        label=""
                        value={fields[majorId] || ''}
                        onChange={(v) => setField(majorId, v)}
                        rows={3}
                        placeholder={isPackSection ? 'Optional intro notes' : `Optional intro under Section ${major}`}
                        mediaMap={mediaMap}
                        onMediaChange={onMediaChange}
                        projectType={ctx.projectType}
                        major={major}
                        sectionNum={String(major)}
                        fixedNums={tpl.fixedNumsForMajor(major)}
                        existingCustoms={customSections[major] || []}
                        onAddSection={(data) => handleAddSection(major, data)}
                        projectDescription={ctx.description}
                        client={ctx.client}
                        isFixed
                        sectionTitle={majorTitle}
                        onRename={(t) => renameSection(majorId, t)}
                        onDelete={major === 1 ? undefined : () => hideIds(idsForMajor(tpl.fixed, major))}
                      />
                    </div>
                    {filteredSubs.map((sub) => (
                      <div key={sub.key} className="border-b border-gray-100 last:border-0">
                        <div
                          className="px-3.5 py-2.5 bg-gray-50 flex items-center justify-between cursor-pointer text-xs font-semibold text-gray-800 hover:bg-gray-100"
                          onClick={() => toggleSub(sub.key)}
                        >
                          {sub.label}
                          <span className="text-gray-400">{openSubs[sub.key] ? '▾' : '▸'}</span>
                        </div>
                        {openSubs[sub.key] && (
                          <div className="px-3.5 py-3 space-y-3">
                            {sub.fields.map(([id, label]) => {
                              const templateNum = fixedNumById[id] || sub.key;
                              const num = resolveSectionNum(id, templateNum, sectionOverrides);
                              const defTitle = fixedTitleById[id] || label;
                              const title = resolveSectionTitle(id, defTitle, sectionOverrides);
                              return (
                                <div key={id}>
                                  <OmFieldBlock
                                    id={id}
                                    label={`${num} ${title}`}
                                    value={fields[id] || ''}
                                    onChange={(v) => setField(id, v)}
                                    rows={id === 's6_1' || id === 's5_1' ? 6 : 3}
                                    mediaMap={mediaMap}
                                    onMediaChange={onMediaChange}
                                    projectType={ctx.projectType}
                                    major={major}
                                    sectionNum={num}
                                    fixedNums={tpl.fixedNumsForMajor(major)}
                                    existingCustoms={customSections[major] || []}
                                    onAddSection={(data) => handleAddSection(major, data)}
                                    projectDescription={ctx.description}
                                    client={ctx.client}
                                    isFixed
                                    sectionTitle={title}
                                    onRename={(t) => renameSection(id, t)}
                                    onDelete={() => deleteSection(id)}
                                  />
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
              <CustomSectionsBlock
                major={major}
                fixedNums={tpl.fixedNumsForMajor(major)}
                fixed={tpl.fixed}
                sections={(customSections[major] || []).filter((s) => s.level !== 1)}
                onChange={(next) =>
                  setCustomSections((prev) => rebucketCustomSections({ ...prev, [major]: next }))
                }
                onDeleteCustom={(id) => handleDeleteCustom(major, id)}
                onMoveCustom={(id, dir) => handleMoveCustom(major, id, dir)}
                canMoveCustom={(id, dir) => canMove(major, id, dir)}
                mediaMap={mediaMap}
                onMediaChange={onMediaChange}
                projectType={ctx.projectType}
                onAddSection={(data) => handleAddSection(major, data)}
              />
              <OmSectionInsert
                major={major}
                fixedNums={tpl.fixedNumsForMajor(major)}
                existing={customSections[major] || []}
                onAdd={(data) => handleAddSection(major, data)}
              />
            </div>
          );
        })}

        {extraMajors.map((major) => (
          <div key={'extra-' + major}>
            <CustomSectionsBlock
              major={major}
              fixedNums={[]}
              fixed={tpl.fixed}
              sections={customSections[major] || []}
              onChange={(next) =>
                setCustomSections((prev) => rebucketCustomSections({ ...prev, [major]: next }))
              }
              onDeleteCustom={(id) => handleDeleteCustom(major, id)}
              onMoveCustom={(id, dir) => handleMoveCustom(major, id, dir)}
              canMoveCustom={(id, dir) => canMove(major, id, dir)}
              mediaMap={mediaMap}
              onMediaChange={onMediaChange}
              projectType={ctx.projectType}
              onAddSection={(data) => handleAddSection(major, data)}
            />
            <OmSectionInsert
              major={major}
              contextNum={String(major)}
              fixedNums={[]}
              existing={customSections[major] || []}
              onAdd={(data) => handleAddSection(major, data)}
            />
          </div>
        ))}

        {showPreview && (
          <div
            ref={previewRef}
            className="om-preview bg-white border border-mci-border rounded-md p-6 mt-6 mb-4"
            style={{ fontFamily: OM_FONT_STACK }}
            dangerouslySetInnerHTML={{ __html: buildPreviewHTML() }}
          />
        )}
      </div>

      <OmBuilderToolsSlot
        fixed={tpl.fixed}
        fields={fields}
        customSections={customSections}
        sectionOverrides={sectionOverrides}
        sectionGroups={tpl.sectionGroups}
        extraMajors={extraMajors}
        setOpenMajors={setOpenMajors}
        setOpenSubs={setOpenSubs}
      >
        <button
          type="button"
          onClick={generatePreview}
          className="inline-flex items-center gap-1.5 text-xs font-semibold px-4 py-2 rounded border-[1.5px] bg-mci-red text-white border-mci-red uppercase tracking-wide h-9 hover:bg-mci-red-dark cursor-pointer"
        >
          Preview Document
        </button>
        <button
          type="button"
          onClick={generatePdf}
          disabled={pdfBusy}
          className="inline-flex items-center gap-1.5 text-xs font-semibold px-4 py-2 rounded border-[1.5px] bg-indigo-900 text-white border-indigo-900 uppercase tracking-wide h-9 hover:bg-indigo-950 cursor-pointer disabled:opacity-60"
        >
          {pdfBusy ? 'Generating…' : 'Generate PDF'}
        </button>
        <button
          type="button"
          onClick={saveDraft}
          disabled={saveBusy}
          className="inline-flex items-center gap-1.5 text-xs font-semibold px-4 py-2 rounded border-[1.5px] bg-mci-charcoal text-white border-mci-charcoal uppercase tracking-wide h-9 hover:bg-black cursor-pointer disabled:opacity-60"
        >
          {saveBusy ? 'Saving…' : 'Save Draft'}
        </button>
        {draftStatus ? <span className="text-xs font-medium text-green-700 ml-1">{draftStatus}</span> : null}
      </OmBuilderToolsSlot>
    </>
  );
}
