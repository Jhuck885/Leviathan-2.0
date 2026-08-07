'use client';

import { useEffect, useState, useCallback, useRef } from 'react';
import Link from 'next/link';
import { OmSectionInsert, type CustomSection } from './OmSectionInsert';
import { CustomSectionsBlock } from './CustomSectionsBlock';
import { OmFieldBlock } from './OmFieldBlock';
import { OmCoverPanel } from './OmCoverPanel';
import { DraftsList } from './DraftsList';
import {
  type MediaMap,
  type SectionMedia,
  OM_FONT_STACK,
  mediaMapForDraftSave,
} from '@/lib/om-media';
import { exportOmPdf } from '@/lib/om-pdf-export';
import {
  type OmCoverData,
  type RevisionRow,
  emptyCover,
  defaultRevisionRows,
  coverProjectNumberLine,
} from '@/lib/om-front-matter';
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import {
  MAJOR_TITLES,
  FIXED,
  SECTION_GROUPS,
  emptyFieldMap,
  fixedNumsForMajor,
  majorBodyFieldId,
} from '@/lib/om-template';
import { isFlowtronexFamily } from '@/lib/om-presets/hmi-touchscreen';
import { brandLogoDataUrl, HEADER_LOGO_HEIGHT } from '@/lib/brand-logos';
import { initialOmFields, initialOmMedia } from '@/lib/om-defaults';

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
}

type FieldMap = Record<string, string>;

function normalizeContext(raw: Record<string, unknown>): OmBuilderContext | null {
  const documentNumber = String(raw.documentNumber || raw.num || '');
  if (!documentNumber) return null;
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
  };
}

function migrateCustoms(raw: unknown): Record<number, CustomSection[]> {
  if (!raw || typeof raw !== 'object') return {};
  const out: Record<number, CustomSection[]> = {};
  Object.entries(raw as Record<string, unknown[]>).forEach(([k, list]) => {
    const major = parseInt(k, 10);
    if (!Array.isArray(list)) return;
    out[major] = list.map((item: any, i: number) => ({
      id: String(item.id || 'c' + Date.now() + i),
      sectionNum: String(item.sectionNum || `${major}.${10 + i}`),
      title: String(item.title || 'Custom'),
      content: String(item.content || ''),
      level: (item.level === 3 ? 3 : 2) as 2 | 3,
    }));
  });
  return out;
}

const FIXED_NUM_BY_ID: Record<string, string> = Object.fromEntries(
  FIXED.map(([id, _level, num]) => [id, num])
);

function defaultOpenMajors(): Record<number, boolean> {
  const o: Record<number, boolean> = {};
  SECTION_GROUPS.forEach((g) => {
    o[g.major] = true;
  });
  return o;
}

function defaultOpenSubs(): Record<string, boolean> {
  const o: Record<string, boolean> = {};
  SECTION_GROUPS.forEach((g) => {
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
};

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
  }
) {
  let ctx = parsed;
  if (draft?.ctx && typeof draft.ctx === 'object') {
    const fromServer = normalizeContext(draft.ctx);
    if (fromServer) ctx = fromServer;
  }
  setters.setCtx(ctx);

  setters.setFields(
    initialOmFields(
      {
        projectType: ctx.projectType,
        description: ctx.description,
        client: ctx.client,
      },
      draft?.fields || null
    )
  );
  setters.setMediaMap(initialOmMedia(ctx.projectType, draft?.mediaMap || null));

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
  const [openMajors, setOpenMajors] = useState<Record<number, boolean>>(defaultOpenMajors);
  const [openSubs, setOpenSubs] = useState<Record<string, boolean>>(defaultOpenSubs);
  const [showPreview, setShowPreview] = useState(false);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [saveBusy, setSaveBusy] = useState(false);
  const [draftStatus, setDraftStatus] = useState('');
  const previewRef = useRef<HTMLDivElement>(null);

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

        let draft: LoadedDraft | null = null;
        try {
          const res = await fetch(
            '/api/drafts/' + encodeURIComponent(parsed.documentNumber)
          );
          if (res.ok) {
            const data = await res.json();
            if (data.draft) {
              draft = {
                fields: data.draft.fields,
                customSections: data.draft.customSections,
                mediaMap: data.draft.mediaMap,
                cover: data.draft.cover,
                revisionRows: data.draft.revisionRows,
                ctx: data.draft.ctx,
              };
            }
          }
        } catch {
          // server offline — fall through to localStorage
        }

        if (!draft) {
          const draftRaw = localStorage.getItem('mci_om_draft_' + parsed.documentNumber);
          if (draftRaw) {
            try {
              draft = JSON.parse(draftRaw);
            } catch {
              draft = null;
            }
          }
        }

        if (!cancelled) {
          applyDraftToState(parsed, draft, {
            setFields,
            setMediaMap,
            setCustomSections,
            setCover,
            setRevisionRows,
            setCtx,
          });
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
    setMediaMap((prev) => ({ ...prev, [key]: media }));
  }, []);

  const toggleMajor = (n: number) => {
    setOpenMajors((prev) => ({ ...prev, [n]: !prev[n] }));
  };

  const toggleSub = (key: string) => {
    setOpenSubs((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleAddSection = (
    major: number,
    data: Omit<CustomSection, 'id' | 'content'> & { content?: string }
  ) => {
    const id = 'c' + Date.now();
    setCustomSections((prev) => ({
      ...prev,
      [major]: [
        ...(prev[major] || []),
        {
          id,
          sectionNum: data.sectionNum,
          title: data.title,
          content: data.content || '',
          level: data.level,
        },
      ],
    }));
  };

  const buildPreviewHTML = (): string => {
    if (!ctx) return '';
    return buildOmDocumentHtml({
      ctx,
      cover,
      revisionRows: revisionRows.length ? revisionRows : defaultRevisionRows(ctx),
      fields,
      fixed: FIXED,
      customSections,
      mediaMap,
    });
  };

  const generatePreview = () => {
    setShowPreview(true);
    setTimeout(() => previewRef.current?.scrollIntoView({ behavior: 'smooth' }), 50);
  };

  const generatePDF = async () => {
    if (!ctx) return;
    setShowPreview(true);
    setPdfBusy(true);
    setDraftStatus('');
    try {
      const body = buildPreviewHTML();
      if (!body || body.length < 20) {
        alert('Nothing to export yet. Fill cover fields or at least one section first.');
        return;
      }
      await exportOmPdf(body, (ctx.documentNumber || 'OM') + '.pdf', mediaMap);
      setDraftStatus('Print dialog open — choose "Save as PDF".');
      setTimeout(() => setDraftStatus(''), 8000);
    } catch (err) {
      console.error('PDF export error:', err);
      const msg = err instanceof Error ? err.message : String(err);
      alert('PDF export failed: ' + msg);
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

    const payload = {
      documentNumber: ctx.documentNumber,
      ctx,
      fields,
      customSections,
      mediaMap: mediaMapForDraftSave(mediaMap),
      cover,
      revisionRows,
      status: 'draft' as const,
      savedAt: new Date().toISOString(),
    };

    try {
      localStorage.setItem('mci_om_draft_' + ctx.documentNumber, JSON.stringify(payload));
      localStorage.setItem('mci_om_context', JSON.stringify(ctx));
    } catch (err) {
      console.error('Local save failed:', err);
    }

    try {
      const res = await fetch('/api/drafts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));

      if (res.ok && data.database) {
        setDraftStatus('Draft saved to server (shared). PDF packs: re-attach after reload if needed.');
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

  const headerLogo = brandLogoDataUrl(ctx?.projectType || 'PS');

  if (!checked) {
    return (
      <div className="min-h-screen bg-[#f0f2f5] flex items-center justify-center">
        <p className="text-sm text-gray-400">Loading…</p>
      </div>
    );
  }

  if (!ctx) {
    return (
      <div className="min-h-screen bg-[#f0f2f5]">
        <header className="bg-mci-charcoal border-b-[3px] border-mci-red px-5 h-14 flex items-center gap-4 sticky top-0 z-50">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={brandLogoDataUrl('PS')}
            alt="Flowtronex"
            style={{ height: HEADER_LOGO_HEIGHT, width: 'auto' }}
            className="object-contain"
          />
          <span className="text-white text-sm font-semibold flex-1">O&M Document Builder</span>
        </header>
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
      </div>
    );
  }

  const projectNumberDisplay = coverProjectNumberLine({
    projectType: ctx.projectType,
    projectNumber: ctx.projectNumber,
    documentNumber: ctx.documentNumber,
  });

  return (
    <div className="min-h-screen bg-[#f0f2f5]">
      <header className="bg-mci-charcoal border-b-[3px] border-mci-red px-5 h-14 flex items-center sticky top-0 z-50">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={headerLogo}
          alt={isFlowtronexFamily(ctx.projectType) ? 'Flowtronex' : 'MCI'}
          style={{ height: HEADER_LOGO_HEIGHT, width: 'auto' }}
          className="object-contain mr-4"
        />
        <span className="text-white text-sm font-semibold flex-1">O&M Document Builder</span>
        <div className="font-mono text-xs text-amber-200 bg-white/10 px-2.5 py-1 rounded">
          {ctx.documentNumber}
        </div>
      </header>

      <div className="max-w-[960px] mx-auto px-3.5 py-4 pb-24">
        <Link href="/" className="inline-flex items-center gap-1.5 text-[13px] text-gray-500 hover:text-mci-red mb-3.5">
          ← Back to Document Number Generator
        </Link>

        <div className="bg-white border border-mci-border rounded-md p-3.5 mb-4 grid grid-cols-2 gap-2.5">
          <div>
            <label className="text-[10px] font-bold uppercase tracking-wider text-gray-400 block mb-0.5">Document Number</label>
            <div className="text-[13px] font-medium font-mono">{ctx.documentNumber}</div>
          </div>
          <div>
            <label className="text-[10px] font-bold uppercase tracking-wider text-gray-400 block mb-0.5">Document Type</label>
            <div className="text-[13px] font-medium">{ctx.docType} – {ctx.docTypeName}</div>
          </div>
          <div>
            <label className="text-[10px] font-bold uppercase tracking-wider text-gray-400 block mb-0.5">Client</label>
            <div className="text-[13px] font-medium">{ctx.client || '—'}</div>
          </div>
          <div>
            <label className="text-[10px] font-bold uppercase tracking-wider text-gray-400 block mb-0.5">Project Number</label>
            <div className="text-[13px] font-medium font-mono">{projectNumberDisplay}</div>
          </div>
        </div>

        <div className="mb-4">
          <OmCoverPanel
            cover={cover}
            onCoverChange={setCover}
            revisionRows={revisionRows.length ? revisionRows : defaultRevisionRows(ctx)}
            onRevisionChange={setRevisionRows}
            documentNumber={ctx.documentNumber}
          />
        </div>

        <div className="mb-3 rounded border border-[#00468B]/40 bg-blue-50 px-3 py-2 text-[11px] text-[#0d3d66]">
          <strong>Add tools everywhere:</strong>{' '}
          <span className="font-semibold">+ Add Safety Alert</span>,{' '}
          <span className="font-semibold">+ Add Image / Figure</span>,{' '}
          <span className="font-semibold">+ Add Table</span>,{' '}
          <span className="font-semibold">+ Attach PDF</span>,{' '}
          <span className="font-semibold">+ Add Section</span> — under every{' '}
          <strong>SECTION 1–11</strong> title and under every subsection.
          <strong> Section 3.5 (PS):</strong> also <span className="font-semibold">+ Add HMI Plate</span>.
          Sections <strong>6–11</strong> are PDF pack sections.
        </div>

        {SECTION_GROUPS.map(({ major, subs }) => {
          const majorId = majorBodyFieldId(major);
          const isPackSection = major >= 6 && major <= 11;
          // Every major gets body controls under the charcoal title (1–11).
          // For 6–11 the major body field is the section itself — do not nest it again under a sub-accordion.
          const filteredSubs = subs
            .map((sub) => ({
              ...sub,
              fields: sub.fields.filter(([id]) => id !== majorId),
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
                    Section {major} — {MAJOR_TITLES[major]}
                  </h2>
                  <span className={`text-sm opacity-70 transition-transform ${openMajors[major] ? 'rotate-180' : ''}`}>▾</span>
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
                            ? `Intro / notes for Section ${major} — attach PDF pack below`
                            : `Text, alerts, images, tables under Section ${major} — ${MAJOR_TITLES[major]} (before subsections)`}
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
                            ? 'Optional intro notes — attach the section PDF pack below'
                            : `Optional intro under Section ${major} — ${MAJOR_TITLES[major]}… Then + Add Safety Alert / Image / Table.`
                        }
                        mediaMap={mediaMap}
                        onMediaChange={onMediaChange}
                        projectType={ctx.projectType}
                        major={major}
                        sectionNum={String(major)}
                        fixedNums={fixedNumsForMajor(major)}
                        existingCustoms={customSections[major] || []}
                        onAddSection={(data) => handleAddSection(major, data)}
                        projectDescription={ctx.description}
                        client={ctx.client}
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
                            {sub.fields.map(([id, label]) => (
                              <div key={id}>
                                <OmFieldBlock
                                  id={id}
                                  label={label}
                                  value={fields[id] || ''}
                                  onChange={(v) => setField(id, v)}
                                  rows={id === 's5_1' ? 6 : 3}
                                  placeholder={
                                    id === 's5_1'
                                      ? 'Symptom → Cause → Action'
                                      : id === 's3_5'
                                        ? 'Optional intro notes above HMI plates'
                                        : undefined
                                  }
                                  mediaMap={mediaMap}
                                  onMediaChange={onMediaChange}
                                  projectType={ctx.projectType}
                                  major={major}
                                  sectionNum={FIXED_NUM_BY_ID[id] || sub.key}
                                  fixedNums={fixedNumsForMajor(major)}
                                  existingCustoms={customSections[major] || []}
                                  onAddSection={(data) => handleAddSection(major, data)}
                                  projectDescription={ctx.description}
                                  client={ctx.client}
                                />
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <CustomSectionsBlock
                major={major}
                fixedNums={fixedNumsForMajor(major)}
                sections={customSections[major] || []}
                onChange={(next) => setCustomSections((prev) => ({ ...prev, [major]: next }))}
                mediaMap={mediaMap}
                onMediaChange={onMediaChange}
                projectType={ctx.projectType}
                onAddSection={(data) => handleAddSection(major, data)}
              />

              <OmSectionInsert
                major={major}
                fixedNums={fixedNumsForMajor(major)}
                existing={customSections[major] || []}
                onAdd={(data) => handleAddSection(major, data)}
              />
            </div>
          );
        })}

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
            onClick={generatePDF}
            disabled={pdfBusy}
            className="inline-flex items-center gap-1.5 text-xs font-semibold px-4 py-2 rounded border-[1.5px] bg-mci-red text-white border-mci-red uppercase tracking-wide h-9 hover:bg-mci-red-dark disabled:opacity-60 cursor-pointer disabled:cursor-wait"
          >
            {pdfBusy ? 'Opening…' : 'Generate PDF'}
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
          ) : null}
        </div>
      </div>
    </div>
  );
}
