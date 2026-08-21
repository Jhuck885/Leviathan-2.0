'use client';

import { useEffect, useState, useCallback, useRef, useMemo } from 'react';
import Link from 'next/link';
import { OmSectionInsert, type CustomSection, type AddSectionPayload } from './OmSectionInsert';
import { CustomSectionsBlock } from './CustomSectionsBlock';
import { OmFieldBlock } from './OmFieldBlock';
import { OmCoverPanel } from './OmCoverPanel';
import { DraftsList } from './DraftsList';
import { DocumentContextBar } from './DocumentContextBar';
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
import {
  getOmTemplate,
  emptyFieldMap,
  majorBodyFieldId,
} from '@/lib/om-template';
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
import {
  applyLocalMediaMirror,
  saveLocalMediaMirror,
} from '@/lib/om-local-media';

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
      const lvl: 1 | 2 | 3 =
        item.level === 1 ? 1 : item.level === 3 ? 3 : 2;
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

  const mergedMedia = applyLocalMediaMirror(
    ctx.documentNumber,
    draft?.mediaMap || {}
  );
  setters.setMediaMap(initialOmMedia(ctx.projectType, mergedMedia));

  if (draft?.customSections) {
    setters.setCustomSections(migrateCustoms(draft.customSections));
  }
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
        const loadFlag = localStorage.getItem('mci_om_load_from_server');
        const raw = localStorage.getItem('mci_om_context');
        if (!raw && !loadFlag) {
          if (!cancelled) setChecked(true);
          return;
        }

        const parsed = raw
          ? normalizeContext(JSON.parse(raw))
          : loadFlag
            ? normalizeContext({ documentNumber: loadFlag })
            : null;

        if (!parsed) {
          if (!cancelled) setChecked(true);
          return;
        }

        let serverDraft: DraftLike | null = null;
        try {
          const res = await fetch(
            '/api/drafts/' + encodeURIComponent(parsed.documentNumber)
          );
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
          // server offline
        }

        let localDraft: DraftLike | null = null;
        const draftRaw = localStorage.getItem('mci_om_draft_' + parsed.documentNumber);
        if (draftRaw) {
          try {
            localDraft = JSON.parse(draftRaw);
          } catch {
            localDraft = null;
          }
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
            (draft?.ctx as { projectType?: string } | undefined)?.projectType ||
            parsed.projectType;
          const wetId =
            (draft?.ctx as { wetTemplateId?: string } | undefined)?.wetTemplateId ||
            parsed.wetTemplateId;
          setOpenMajors(defaultOpenMajors(pt, wetId));
          setOpenSubs(defaultOpenSubs(pt, wetId));
        }

        try {
          localStorage.removeItem('mci_om_load_from_server');
        } catch {
          // ignore
        }
      } catch {
        // ignore boot errors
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
        // ignore
      }
      return next;
    });
  }, []);

  const renameSection = useCallback((id: string, title: string) => {
    setSectionOverrides((prev) => ({
      ...prev,
      titles: { ...prev.titles, [id]: title },
    }));
  }, []);

  const deleteSection = useCallback((id: string) => {
    setSectionOverrides((prev) => ({
      ...prev,
      hidden: prev.hidden.includes(id) ? prev.hidden : [...prev.hidden, id],
    }));
  }, []);

  const restoreSection = useCallback((id: string) => {
    setSectionOverrides((prev) => ({
      ...prev,
      hidden: prev.hidden.filter((x) => x !== id),
    }));
  }, []);

  const toggleMajor = (n: number) => {
    setOpenMajors((prev) => ({ ...prev, [n]: !prev[n] }));
  };

  const toggleSub = (key: string) => {
    setOpenSubs((prev) => ({ ...prev, [key]: !prev[key] }));
  };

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
      setCustomSections((prev) =>
        rebucketCustomSections({
          ...prev,
          [major]: result.customs,
        })
      );
      setSectionOverrides((prev) => ({
        ...prev,
        numbers: result.numberOverrides,
      }));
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
      setCustomSections((prev) =>
        rebucketCustomSections({
          ...prev,
          [major]: result.customs,
        })
      );
      setSectionOverrides((prev) => ({
        ...prev,
        numbers: result.numberOverrides,
      }));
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
      setCustomSections((prev) =>
        rebucketCustomSections({
          ...prev,
          [major]: result.customs,
        })
      );
      setSectionOverrides((prev) => ({
        ...prev,
        numbers: result.numberOverrides,
      }));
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

  const fixedNumById = useMemo(() => {
    return Object.fromEntries(tpl.fixed.map(([id, _l, num]) => [id, num]));
  }, [tpl]);

  const fixedTitleById = useMemo(() => {
    return Object.fromEntries(tpl.fixed.map(([id, _l, _n, title]) => [id, title]));
  }, [tpl]);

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

    const localPayload = {
      ...serverPayload,
      mediaMap: liveMedia,
    };

    try {
      localStorage.setItem(
        'mci_om_draft_' + ctx.documentNumber,
        JSON.stringify(localPayload)
      );
      localStorage.setItem('mci_om_context', JSON.stringify(ctx));
      saveLocalMediaMirror(ctx.documentNumber, liveMedia);
    } catch (err) {
      console.error('Local save failed:', err);
      try {
        saveLocalMediaMirror(ctx.documentNumber, liveMedia);
      } catch {
        // ignore
      }
    }

    try {
      const res = await fetch('/api/drafts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(serverPayload),
      });
      const data = await res.json().catch(() => ({}));

      if (res.ok && data.database) {
        setDraftStatus('Draft saved (server + browser figures).');
      } else if (res.status === 503) {
        setDraftStatus(
          'Saved in this browser only — set DATABASE_URL on Vercel for shared drafts.'
        );
      } else if (!res.ok) {
        setDraftStatus(
          'Saved locally. Server error: ' + (data.error || res.statusText || 'unknown')
        );
      } else {
        setDraftStatus('Draft saved (local fallback).');
      }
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
            Generate a document number first (O&M category), or open a saved draft below.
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
  const packHint = isTrt ? '7–11' : '6–11';
  const wetLabel =
    tpl.wetTemplateLabel ||
    getWetTemplateMeta(ctx.wetTemplateId || null)?.label ||
    (isTrt ? 'WET O&M' : null);

  return (
    <>
      <div className="max-w-[960px] mx-auto px-3.5 py-4 pb-24">
        <DocumentContextBar ctx={ctx} onCtxChange={setCtx} />

        <div className="mb-4">
          <OmCoverPanel
            cover={cover}
            onCoverChange={setCover}
            revisionRows={revisionRows.length ? revisionRows : defaultRevisionRows(ctx)}
            onRevisionChange={setRevisionRows}
            documentNumber={ctx.documentNumber}
            projectType={ctx.projectType}
          />
        </div>

        <div className="mb-3 rounded border border-[#00468B]/40 bg-blue-50 px-3 py-2 text-[11px] text-[#0d3d66]">
          <strong>Template:</strong>{' '}
          {isTrt ? (
            <>
              WET (TRT){wetLabel ? <> — <em>{wetLabel}</em></> : null}
            </>
          ) : (
            'Flowtronex (PS) pump station structure'
          )}
          {' · '}
          <strong>↑↓</strong> reorders sections and renumbers TOC.{' '}
          <strong>+ Add Section</strong> inserts and renumbers.
          Packs <strong>{packHint}</strong>: Acrobat for now.
        </div>

        {sectionOverrides.hidden.length > 0 && (
          <div className="mb-3 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-[11px] text-amber-950">
            <strong>Removed from this manual ({sectionOverrides.hidden.length}):</strong>{' '}
            <span className="inline-flex flex-wrap gap-1.5 mt-1">
              {sectionOverrides.hidden.map((id) => {
                const num = resolveSectionNum(id, fixedNumById[id] || id, sectionOverrides);
                const title = fixedTitleById[id] || id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => restoreSection(id)}
                    className="text-[10px] font-semibold px-2 py-0.5 rounded border border-amber-400 bg-white text-amber-900 hover:bg-amber-100"
                    title="Restore to body and TOC"
                  >
                    Restore {num} {title}
                  </button>
                );
              })}
            </span>
          </div>
        )}

        {tpl.sectionGroups.map(({ major, subs }) => {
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
              fields: sub.fields.filter(
                ([id]) => id !== majorId && !isHidden(id, sectionOverrides)
              ),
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
                  <span
                    className={`text-sm opacity-70 transition-transform ${
                      openMajors[major] ? 'rotate-180' : ''
                    }`}
                  >
                    ▾
                  </span>
                </div>
                {openMajors[major] && (
                  <div>
                    <div className="px-3.5 py-3 border-b-2 border-[#00468B]/30 bg-[#eef4fa]">
                      <div className="flex flex-wrap items-center gap-2 mb-2">
                        <span className="inline-block text-[10px] font-bold uppercase tracking-wider text-white bg-[#00468B] px-2 py-0.5 rounded">
                          Under section title
                        </span>
                        <span className="text-[11px] text-[#0d3d66]">
                          {isPackSection
                            ? `Intro / notes for Section ${major} — PDF packs via Acrobat until Windows host`
                            : `Text, alerts, images, tables under Section ${major} — ${majorTitle}`}
                        </span>
                      </div>
                      <OmFieldBlock
                        id={majorId}
                        label=""
                        value={fields[majorId] || ''}
                        onChange={(v) => setField(majorId, v)}
                        rows={3}
                        placeholder={
                          isPackSection
                            ? 'Optional intro notes — section PDF packs assembled in Acrobat for now'
                            : `Optional intro under Section ${major} — ${majorTitle}…`
                        }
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
                                    placeholder={
                                      id === 's4_1_2' || id === 's3_5'
                                        ? 'Optional intro notes above HMI plates (add plates yourself)'
                                        : undefined
                                    }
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
                  setCustomSections((prev) =>
                    rebucketCustomSections({ ...prev, [major]: next })
                  )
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
                setCustomSections((prev) =>
                  rebucketCustomSections({ ...prev, [major]: next })
                )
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

        <style jsx global>{`
          .om-preview {
            font-family: 'Century Gothic', CenturyGothic, AppleGothic, 'Avant Garde', sans-serif;
            color: #111;
          }
          .om-preview .om-page { box-sizing: border-box; }
          .om-preview .om-cover,
          .om-preview .om-revision,
          .om-preview .om-toc { page-break-after: always; break-after: page; }
          .om-preview .om-major-section { page-break-before: always; break-before: page; }
          .om-preview .toc-line { display: flex; align-items: baseline; font-size: 12px; padding: 2px 0; line-height: 1.4; }
          .om-preview .toc-line .dots { flex: 1; border-bottom: 1px dotted #999; margin: 0 6px 3px; min-width: 20px; }
          .om-preview .toc-line.l1 { font-weight: 700; margin-top: 6px; }
          .om-preview .toc-line.l2 { padding-left: 18px; }
          .om-preview .toc-line.l3 { padding-left: 36px; font-size: 11px; }
          .om-preview h2 { font-size: 15px; margin: 26px 0 8px; color: #1C1C1C; font-weight: 700; }
          .om-preview h3 { font-size: 13px; margin: 14px 0 6px; color: #222; font-weight: 700; }
          .om-preview h4 { font-size: 12px; margin: 10px 0 4px; color: #333; font-weight: 700; }
          .om-preview h2 strong,
          .om-preview h3 strong,
          .om-preview h4 strong { font-weight: 700; }
          .om-preview p { font-size: 12px; line-height: 1.6; margin-bottom: 7px; font-weight: 400; }
          .om-preview table { font-family: 'Century Gothic', CenturyGothic, AppleGothic, sans-serif; }
          .om-preview img { max-width: 100%; height: auto; }
        `}</style>
      </div>

      <div className="fixed bottom-0 left-0 right-0 z-[60] border-t border-gray-200 bg-white/95 backdrop-blur-sm shadow-[0_-4px_12px_rgba(0,0,0,0.08)]">
        <div className="max-w-[960px] mx-auto px-3.5 py-2.5 flex flex-wrap items-center gap-2">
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
            title="Print body via Chrome Save as PDF. Section packs: assemble in Acrobat until Windows host."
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
          {draftStatus ? (
            <span className="text-xs font-medium text-green-700 ml-1">{draftStatus}</span>
          ) : (
            <span className="text-[11px] text-gray-400 ml-1">
              Figures stay in this browser on hard refresh · Save Draft also syncs text to server
            </span>
          )}
        </div>
      </div>
    </>
  );
}
