'use client';

import { useEffect, useState, useCallback, useRef } from 'react';
import Link from 'next/link';
import { OmSectionInsert, type CustomSection } from './OmSectionInsert';
import { CustomSectionsBlock } from './CustomSectionsBlock';
import { OmFieldBlock } from './OmFieldBlock';
import { type MediaMap, type SectionMedia, OM_FONT_STACK } from '@/lib/om-media';
import { renderMediaHtml, buildFigureMap } from '@/lib/om-preview-media';
import { exportOmPdf } from '@/lib/om-pdf-export';

const LOGO_SRC =
  'https://raw.githubusercontent.com/Jhuck885/Leviathan/feat/nextjs-scaffold/MCI_Primary_Red_Logo.png';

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

const MAJOR_TITLES: Record<number, string> = {
  1: 'Introduction',
  2: 'System Description',
  3: 'Installation',
  4: 'Operation',
  5: 'General Maintenance',
  6: 'Troubleshooting Guide',
  7: 'Mechanical Components',
  8: 'Electrical Components',
  9: 'Instrumentation',
  10: 'Mechanical and Electrical Drawings',
};

const FIXED: [string, number, string, string][] = [
  ['s1_1', 2, '1.1', 'Purpose'],
  ['s1_1_1', 3, '1.1.1', 'Disclaimer and Limitations'],
  ['s1_1_2', 3, '1.1.2', 'Document Structure and Individual O&M Manuals'],
  ['s1_2_1', 3, '1.2.1', 'Safety Instructions'],
  ['s1_2_2', 3, '1.2.2', 'Required Safety Apparel'],
  ['s1_2_3', 3, '1.2.3', 'Coupling Guard Precautions'],
  ['s1_2_4', 3, '1.2.4', 'Maintenance Safety'],
  ['s1_2_5', 3, '1.2.5', 'Pressure Safety'],
  ['s1_2_6', 3, '1.2.6', 'Electrical Safety'],
  ['s1_2_7', 3, '1.2.7', 'Chemical Safety'],
  ['s2_1', 2, '2.1', 'System / Process Description'],
  ['s2_2_1', 3, '2.2.1', 'Structural Fabrication'],
  ['s2_2_2', 3, '2.2.2', 'Piping'],
  ['s2_2_3', 3, '2.2.3', 'Valves'],
  ['s2_2_4', 3, '2.2.4', 'Control Panel'],
  ['s2_2_5', 3, '2.2.5', 'Membranes / Process Equipment'],
  ['s2_3_1', 3, '2.3.1', 'Master Control Panel (MCP)'],
  ['s2_3_2', 3, '2.3.2', 'Local Control Panel'],
  ['s3_1', 2, '3.1', 'Receiving the System'],
  ['s3_2', 2, '3.2', 'Temporary Storage'],
  ['s3_3', 2, '3.3', 'System Installation'],
  ['s3_4', 2, '3.4', 'Pipe Installation'],
  ['s3_5', 2, '3.5', 'Electrical Wiring Connections'],
  ['s3_6', 2, '3.6', 'Membrane / Module Installation'],
  ['s3_7', 2, '3.7', 'System Start-Up'],
  ['s4_1', 2, '4.1', 'Normal Operation'],
  ['s4_2_1', 3, '4.2.1', 'Backwash Initiation'],
  ['s4_2_2', 3, '4.2.2', 'Backwash Sequence'],
  ['s4_2_3', 3, '4.2.3', 'Manual Operation'],
  ['s4_2_4', 3, '4.2.4', 'Fault Reset Push Button Switch'],
  ['s4_2_5', 3, '4.2.5', 'Emergency Stop Push Button Switch'],
  ['s4_3', 2, '4.3', 'UF PLC Alarms'],
  ['s4_4', 2, '4.4', 'Remote Monitoring Package'],
  ['s4_5_1', 3, '4.5.1', 'Priority Scour Alarm'],
  ['s4_5_2', 3, '4.5.2', 'Filtration Sequence'],
  ['s4_5_3', 3, '4.5.3', 'Air Scouring'],
  ['s4_5_4', 3, '4.5.4', 'Maintenance Clean'],
  ['s4_5_5', 3, '4.5.5', 'Recovery Clean'],
  ['s4_5_6', 3, '4.5.6', 'Membrane Integrity Test'],
  ['s4_5_7', 3, '4.5.7', 'System Off Sequence'],
  ['s4_5_8', 3, '4.5.8', 'Feed Valve & Skid Pipe Fill'],
  ['s4_6_1', 3, '4.6.1', 'Fault Reset Button'],
  ['s4_6_2', 3, '4.6.2', 'Emergency Stop Push Button'],
  ['s4_6_3', 3, '4.6.3', 'Safety Devices'],
  ['s4_7', 2, '4.7', 'The UF System PLC Alarms'],
  ['s4_8', 2, '4.8', 'Remote Monitoring and Diagnostics'],
  ['s5_1', 2, '5.1', 'Sound and Visual Checks'],
  ['s5_2', 2, '5.2', 'Control Panel Maintenance'],
  ['s5_3', 2, '5.3', 'Preventative Maintenance'],
  ['s5_4', 2, '5.4', 'Membrane / Equipment Maintenance'],
  ['s5_5', 2, '5.5', 'Instrumentation and Sensors'],
  ['s5_6', 2, '5.6', 'Operator Log'],
  ['s5_7', 2, '5.7', 'Inspection Checklist'],
  ['s5_8', 2, '5.8', 'Maintenance Schedule'],
  ['s6_1', 2, '6.1', 'Instrumentation / General Troubleshooting'],
  ['s7', 1, '7', 'Mechanical Components'],
  ['s8', 1, '8', 'Electrical Components'],
  ['s9', 1, '9', 'Instrumentation'],
  ['s10', 1, '10', 'Mechanical and Electrical Drawings'],
];

const FIXED_IDS = FIXED.map(([id]) => id);

function emptyFields(): FieldMap {
  const m: FieldMap = {};
  FIXED.forEach(([id]) => {
    m[id] = '';
  });
  return m;
}

function fixedNumsForMajor(major: number): string[] {
  return FIXED.filter(([, , num]) => num === String(major) || num.startsWith(major + '.'))
    .map(([, , num]) => num);
}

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

function sectionHasMedia(mediaMap: MediaMap, key: string): boolean {
  const m = mediaMap[key];
  return !!(m && (m.images.length || m.tables.length));
}

export function OmBuilder() {
  const [ctx, setCtx] = useState<OmBuilderContext | null>(null);
  const [checked, setChecked] = useState(false);
  const [fields, setFields] = useState<FieldMap>(emptyFields);
  const [customSections, setCustomSections] = useState<Record<number, CustomSection[]>>({});
  const [mediaMap, setMediaMap] = useState<MediaMap>({});
  const [openMajors, setOpenMajors] = useState<Record<number, boolean>>({ 1: true, 2: true });
  const [openSubs, setOpenSubs] = useState<Record<string, boolean>>({ '1.1': true, '2.1': true });
  const [showPreview, setShowPreview] = useState(false);
  const [pdfBusy, setPdfBusy] = useState(false);
  const previewRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      const raw = localStorage.getItem('mci_om_context');
      if (raw) {
        const parsed = normalizeContext(JSON.parse(raw));
        setCtx(parsed);
        if (parsed) {
          const draftRaw = localStorage.getItem('mci_om_draft_' + parsed.documentNumber);
          if (draftRaw) {
            const draft = JSON.parse(draftRaw);
            if (draft.fields) setFields({ ...emptyFields(), ...draft.fields });
            if (draft.customSections) setCustomSections(migrateCustoms(draft.customSections));
            if (draft.mediaMap && typeof draft.mediaMap === 'object') setMediaMap(draft.mediaMap);
          }
        }
      }
    } catch {
      // ignore
    }
    setChecked(true);
  }, []);

  const setField = useCallback((id: string, value: string) => {
    setFields((prev) => ({ ...prev, [id]: value }));
  }, []);

  const onMediaChange = useCallback((key: string, media: SectionMedia) => {
    setMediaMap((prev) => ({
      ...prev,
      [key]: media,
    }));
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

  const getVal = (id: string) => (fields[id] || '').trim();

  const majorHasContent = (n: number) => {
    return (
      FIXED.some(
        ([id]) =>
          (id.startsWith('s' + n + '_') || id === 's' + n) &&
          (getVal(id) || sectionHasMedia(mediaMap, id))
      ) ||
      (customSections[n] || []).some(
        (s) => s.content.trim() || sectionHasMedia(mediaMap, s.id)
      )
    );
  };

  const buildPreviewHTML = (): string => {
    if (!ctx) return '';
    const figureNums = buildFigureMap(mediaMap, FIXED_IDS, customSections);

    let html = `<div class="cover"><h1>Operation & Maintenance Manual</h1>`;
    html += `<div class="meta-line"><strong>${ctx.documentNumber}</strong></div>`;
    html += `<div class="meta-line">Client: ${ctx.client || '—'}</div>`;
    html += `<div class="meta-line">Project: ${ctx.projectType} ${ctx.projectNumber}${ctx.description ? ' — ' + ctx.description : ''}</div>`;
    html += `<div class="meta-line">Revision: ${ctx.revision || '—'}${ctx.revisionLabel ? ' — ' + ctx.revisionLabel : ''}</div>`;
    html += `<div class="meta-line" style="margin-top:14px;font-size:11px">Motor Controls, Inc.</div></div>`;

    html += `<div class="toc"><h2>Table of Contents</h2>`;
    for (let n = 1; n <= 10; n++) {
      if (majorHasContent(n) || (customSections[n] && customSections[n].length)) {
        html += `<div class="toc-line l1"><span>Section ${n} ${MAJOR_TITLES[n]}</span><span class="dots"></span></div>`;
      }
      FIXED.filter(([id]) => id.startsWith('s' + n + '_') || id === 's' + n).forEach(
        ([id, lvl, num, title]) => {
          if (getVal(id) || sectionHasMedia(mediaMap, id))
            html += `<div class="toc-line l${Math.min(lvl + 1, 3)}"><span>Section ${num} ${title}</span><span class="dots"></span></div>`;
        }
      );
      (customSections[n] || []).forEach((s) => {
        if (s.content.trim() || sectionHasMedia(mediaMap, s.id)) {
          const tocLevel = s.level === 3 ? 3 : 2;
          html += `<div class="toc-line l${tocLevel}"><span>Section ${s.sectionNum} ${s.title}</span><span class="dots"></span></div>`;
        }
      });
    }
    html += `</div>`;

    const addHeading = (level: number, text: string) => {
      if (level === 1) html += `<h2>${text}</h2>`;
      else if (level === 2) html += `<h3>${text}</h3>`;
      else html += `<h4>${text}</h4>`;
    };

    for (let n = 1; n <= 10; n++) {
      const hasFixed = FIXED.some(
        ([id]) =>
          (id.startsWith('s' + n + '_') || id === 's' + n) &&
          (getVal(id) || sectionHasMedia(mediaMap, id))
      );
      const customs = (customSections[n] || []).filter(
        (s) => s.content.trim() || sectionHasMedia(mediaMap, s.id)
      );
      if (!hasFixed && !customs.length) continue;

      addHeading(1, `Section ${n} ${MAJOR_TITLES[n]}`);
      FIXED.filter(([id]) => id.startsWith('s' + n + '_') || id === 's' + n).forEach(
        ([id, lvl, num, title]) => {
          const val = getVal(id);
          const hasMedia = sectionHasMedia(mediaMap, id);
          if (!val && !hasMedia) return;
          addHeading(lvl, `Section ${num} ${title}`);
          if (val) html += `<p>${val.replace(/\n/g, '<br>')}</p>`;
          html += renderMediaHtml(id, mediaMap, figureNums, ctx.projectType);
        }
      );
      customs.forEach((s) => {
        addHeading(s.level, `Section ${s.sectionNum} ${s.title}`);
        if (s.content.trim()) html += `<p>${s.content.replace(/\n/g, '<br>')}</p>`;
        html += renderMediaHtml(s.id, mediaMap, figureNums, ctx.projectType);
      });
    }
    return html;
  };

  const generatePreview = () => {
    setShowPreview(true);
    setTimeout(() => previewRef.current?.scrollIntoView({ behavior: 'smooth' }), 50);
  };

  const generatePDF = async () => {
    if (!ctx) return;
    setShowPreview(true);
    setPdfBusy(true);
    try {
      const body = buildPreviewHTML();
      if (!body || body.length < 20) {
        alert('Nothing to export yet. Add section text, an image, or a table first.');
        return;
      }
      await exportOmPdf(body, (ctx.documentNumber || 'OM') + '.pdf');
    } catch (err) {
      console.error(err);
      alert('PDF export failed. Try a smaller image (under 4MB) and try again.');
    } finally {
      setPdfBusy(false);
    }
  };

  const saveDraft = () => {
    if (!ctx) return;
    localStorage.setItem(
      'mci_om_draft_' + ctx.documentNumber,
      JSON.stringify({
        ctx,
        fields,
        customSections,
        mediaMap,
        savedAt: new Date().toISOString(),
      })
    );
    alert('Draft saved locally.');
  };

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
          <img src={LOGO_SRC} alt="MCI" className="h-8 w-auto" />
          <span className="text-white text-sm font-semibold flex-1">O&M Document Builder</span>
        </header>
        <main className="max-w-lg mx-auto p-8">
          <div className="bg-white border border-mci-border rounded-lg p-8 shadow-sm text-center">
            <h1 className="text-lg font-bold text-mci-charcoal mb-2">Document number required</h1>
            <p className="text-sm text-gray-600 mb-6">
              Generate a document number first (O&M category), then open the O&M Builder from the generator or register.
            </p>
            <Link href="/" className="inline-flex items-center gap-2 text-sm font-semibold px-4 py-2 rounded bg-mci-red text-white hover:bg-mci-red-dark">
              ← Document Number Generator
            </Link>
          </div>
        </main>
      </div>
    );
  }

  const sectionGroups: {
    major: number;
    subs: { key: string; label: string; fields: [string, string][] }[];
  }[] = [
    {
      major: 1,
      subs: [
        {
          key: '1.1',
          label: '1.1 Purpose',
          fields: [
            ['s1_1', '1.1 Purpose'],
            ['s1_1_1', '1.1.1 Disclaimer and Limitations'],
            ['s1_1_2', '1.1.2 Document Structure and Individual O&M Manuals'],
          ],
        },
        {
          key: '1.2',
          label: '1.2 Safety Information',
          fields: [
            ['s1_2_1', '1.2.1 Safety Instructions'],
            ['s1_2_2', '1.2.2 Required Safety Apparel'],
            ['s1_2_3', '1.2.3 Coupling Guard Precautions'],
            ['s1_2_4', '1.2.4 Maintenance Safety'],
            ['s1_2_5', '1.2.5 Pressure Safety'],
            ['s1_2_6', '1.2.6 Electrical Safety'],
            ['s1_2_7', '1.2.7 Chemical Safety'],
          ],
        },
      ],
    },
    {
      major: 2,
      subs: [
        { key: '2.1', label: '2.1 System Description', fields: [['s2_1', '2.1 System / Process Description']] },
        {
          key: '2.2',
          label: '2.2 System Components',
          fields: [
            ['s2_2_1', '2.2.1 Structural Fabrication'],
            ['s2_2_2', '2.2.2 Piping'],
            ['s2_2_3', '2.2.3 Valves'],
            ['s2_2_4', '2.2.4 Control Panel'],
            ['s2_2_5', '2.2.5 Membranes / Process Equipment'],
          ],
        },
        {
          key: '2.3',
          label: '2.3 Auxiliary Components',
          fields: [
            ['s2_3_1', '2.3.1 Master Control Panel (MCP)'],
            ['s2_3_2', '2.3.2 Local Control Panel'],
          ],
        },
      ],
    },
    {
      major: 3,
      subs: [
        {
          key: '3',
          label: '3.1 – 3.7 Installation Steps',
          fields: [
            ['s3_1', '3.1 Receiving the System'],
            ['s3_2', '3.2 Temporary Storage'],
            ['s3_3', '3.3 System Installation'],
            ['s3_4', '3.4 Pipe Installation'],
            ['s3_5', '3.5 Electrical Wiring Connections'],
            ['s3_6', '3.6 Membrane / Module Installation'],
            ['s3_7', '3.7 System Start-Up'],
          ],
        },
      ],
    },
    {
      major: 4,
      subs: [
        { key: '4.1', label: '4.1 Normal Operation', fields: [['s4_1', '4.1 Normal Operation']] },
        {
          key: '4.2',
          label: '4.2 Backwash',
          fields: [
            ['s4_2_1', '4.2.1 Backwash Initiation'],
            ['s4_2_2', '4.2.2 Backwash Sequence'],
            ['s4_2_3', '4.2.3 Manual Operation'],
            ['s4_2_4', '4.2.4 Fault Reset Push Button Switch'],
            ['s4_2_5', '4.2.5 Emergency Stop Push Button Switch'],
          ],
        },
        { key: '4.3', label: '4.3 UF PLC Alarms', fields: [['s4_3', '4.3 UF PLC Alarms']] },
        { key: '4.4', label: '4.4 Remote Monitoring Package', fields: [['s4_4', '4.4 Remote Monitoring Package']] },
        {
          key: '4.5',
          label: '4.5 Automation',
          fields: [
            ['s4_5_1', '4.5.1 Priority Scour Alarm'],
            ['s4_5_2', '4.5.2 Filtration Sequence'],
            ['s4_5_3', '4.5.3 Air Scouring'],
            ['s4_5_4', '4.5.4 Maintenance Clean'],
            ['s4_5_5', '4.5.5 Recovery Clean'],
            ['s4_5_6', '4.5.6 Membrane Integrity Test'],
            ['s4_5_7', '4.5.7 System Off Sequence'],
            ['s4_5_8', '4.5.8 Feed Valve & Skid Pipe Fill'],
          ],
        },
        {
          key: '4.6',
          label: '4.6 Manual Operation',
          fields: [
            ['s4_6_1', '4.6.1 Fault Reset Button'],
            ['s4_6_2', '4.6.2 Emergency Stop Push Button'],
            ['s4_6_3', '4.6.3 Safety Devices'],
          ],
        },
        { key: '4.7', label: '4.7 The UF System PLC Alarms', fields: [['s4_7', '4.7 The UF System PLC Alarms']] },
        { key: '4.8', label: '4.8 Remote Monitoring and Diagnostics', fields: [['s4_8', '4.8 Remote Monitoring and Diagnostics']] },
      ],
    },
    {
      major: 5,
      subs: [
        {
          key: '5',
          label: '5.1 – 5.8 Maintenance',
          fields: [
            ['s5_1', '5.1 Sound and Visual Checks'],
            ['s5_2', '5.2 Control Panel Maintenance'],
            ['s5_3', '5.3 Preventative Maintenance'],
            ['s5_4', '5.4 Membrane / Equipment Maintenance'],
            ['s5_5', '5.5 Instrumentation and Sensors'],
            ['s5_6', '5.6 Operator Log'],
            ['s5_7', '5.7 Inspection Checklist'],
            ['s5_8', '5.8 Maintenance Schedule'],
          ],
        },
      ],
    },
    {
      major: 6,
      subs: [{ key: '6', label: '6.1 Troubleshooting', fields: [['s6_1', '6.1 Instrumentation / General Troubleshooting']] }],
    },
    { major: 7, subs: [{ key: '7', label: '7 Mechanical', fields: [['s7', 'Mechanical Components']] }] },
    { major: 8, subs: [{ key: '8', label: '8 Electrical', fields: [['s8', 'Electrical Components']] }] },
    { major: 9, subs: [{ key: '9', label: '9 Instrumentation', fields: [['s9', 'Instrumentation']] }] },
    { major: 10, subs: [{ key: '10', label: '10 Drawings', fields: [['s10', 'Drawing Index / Notes']] }] },
  ];

  return (
    <div className="min-h-screen bg-[#f0f2f5]">
      <header className="bg-mci-charcoal border-b-[3px] border-mci-red px-5 h-14 flex items-center sticky top-0 z-50">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={LOGO_SRC} alt="MCI" className="h-8 w-auto mr-4" />
        <span className="text-white text-sm font-semibold flex-1">O&M Document Builder</span>
        <div className="font-mono text-xs text-amber-200 bg-white/10 px-2.5 py-1 rounded">
          {ctx.documentNumber}
        </div>
      </header>

      <div className="max-w-[960px] mx-auto px-3.5 py-4 pb-28">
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
            <label className="text-[10px] font-bold uppercase tracking-wider text-gray-400 block mb-0.5">Project</label>
            <div className="text-[13px] font-medium">
              {ctx.projectType} {ctx.projectNumber}
              {ctx.description ? ` · ${ctx.description}` : ''}
            </div>
          </div>
        </div>

        {sectionGroups.map(({ major, subs }) => (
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
                  {subs.map((sub) => (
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
                            <OmFieldBlock
                              key={id}
                              id={id}
                              label={label}
                              value={fields[id] || ''}
                              onChange={(v) => setField(id, v)}
                              rows={id === 's6_1' ? 6 : 3}
                              placeholder={id === 's6_1' ? 'Symptom → Cause → Action' : undefined}
                              mediaMap={mediaMap}
                              onMediaChange={onMediaChange}
                              projectType={ctx.projectType}
                            />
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
              onChange={(next) =>
                setCustomSections((prev) => ({ ...prev, [major]: next }))
              }
              mediaMap={mediaMap}
              onMediaChange={onMediaChange}
              projectType={ctx.projectType}
            />

            <OmSectionInsert
              major={major}
              fixedNums={fixedNumsForMajor(major)}
              existing={customSections[major] || []}
              onAdd={(data) => handleAddSection(major, data)}
            />
          </div>
        ))}

        <div className="flex gap-2 flex-wrap sticky bottom-0 bg-[#f0f2f5] py-3 z-40">
          <button
            type="button"
            onClick={generatePreview}
            className="inline-flex items-center gap-1.5 text-xs font-semibold px-4 py-2 rounded border-[1.5px] bg-mci-red text-white border-mci-red uppercase tracking-wide h-9 hover:bg-mci-red-dark"
          >
            Preview Document
          </button>
          <button
            type="button"
            onClick={generatePDF}
            disabled={pdfBusy}
            className="inline-flex items-center gap-1.5 text-xs font-semibold px-4 py-2 rounded border-[1.5px] bg-mci-red text-white border-mci-red uppercase tracking-wide h-9 hover:bg-mci-red-dark disabled:opacity-60"
          >
            {pdfBusy ? 'Generating…' : 'Generate PDF'}
          </button>
          <button
            type="button"
            onClick={saveDraft}
            className="inline-flex items-center gap-1.5 text-xs font-semibold px-4 py-2 rounded border-[1.5px] bg-transparent text-gray-500 border-gray-300 uppercase tracking-wide h-9 hover:bg-gray-50"
          >
            Save Draft
          </button>
        </div>

        {showPreview && (
          <div
            ref={previewRef}
            className="om-preview bg-white border border-mci-border rounded-md p-10 mt-6"
            style={{ fontFamily: OM_FONT_STACK }}
            dangerouslySetInnerHTML={{ __html: buildPreviewHTML() }}
          />
        )}

        <style jsx global>{`
          .om-preview {
            font-family: 'Century Gothic', CenturyGothic, AppleGothic, 'Avant Garde', sans-serif;
            color: #111;
          }
          .om-preview .cover { text-align: center; margin-bottom: 36px; padding-bottom: 24px; border-bottom: 3px solid #C41230; }
          .om-preview .cover h1 { font-size: 24px; margin-bottom: 6px; }
          .om-preview .meta-line { font-size: 12px; color: #555; margin: 3px 0; }
          .om-preview .toc { margin: 24px 0 36px; }
          .om-preview .toc h2 { font-size: 16px; margin-bottom: 12px; text-align: center; letter-spacing: 0.08em; text-transform: uppercase; color: #111; }
          .om-preview .toc-line { display: flex; align-items: baseline; font-size: 12px; padding: 2px 0; line-height: 1.4; }
          .om-preview .toc-line .dots { flex: 1; border-bottom: 1px dotted #999; margin: 0 6px 3px; min-width: 20px; }
          .om-preview .toc-line.l1 { font-weight: 700; margin-top: 6px; }
          .om-preview .toc-line.l2 { padding-left: 18px; }
          .om-preview .toc-line.l3 { padding-left: 36px; font-size: 11px; }
          .om-preview h2 { font-size: 15px; margin: 26px 0 8px; color: #C41230; }
          .om-preview h3 { font-size: 13px; margin: 14px 0 6px; color: #222; }
          .om-preview h4 { font-size: 12px; margin: 10px 0 4px; color: #444; }
          .om-preview p { font-size: 12px; line-height: 1.6; margin-bottom: 7px; }
          .om-preview table { font-family: 'Century Gothic', CenturyGothic, AppleGothic, sans-serif; }
          .om-preview img { max-width: 100%; height: auto; }
        `}</style>
      </div>
    </div>
  );
}
