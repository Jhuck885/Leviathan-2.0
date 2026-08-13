'use client';

import { useRef, useState } from 'react';
import {
  type SectionImage,
  type SectionTable,
  type SectionMedia,
  type SafetyAlertType,
  type SectionSafetyAlert,
  FLOWTRONEX_TABLE_BLUE,
  SAFETY_ALERT_TYPES,
  SAFETY_ALERT_DEFS,
  newImageId,
  newTableId,
  newAlertId,
  defaultTable,
  defaultAttachmentIndexTable,
  equalColWidths,
  clampFigureWidth,
  DEFAULT_FIGURE_WIDTH_PCT,
  FIGURE_SIZE_PRESETS,
  FIGURE_WIDTH_MIN,
  FIGURE_WIDTH_MAX,
  compressImageToDataUrl,
} from '@/lib/om-media';

interface Props {
  media: SectionMedia;
  headerBlue?: string;
  onChange: (next: SectionMedia) => void;
  showHmiPlateAdd?: boolean;
  onAddHmiPlate?: () => void;
}

function normalizeMedia(m: SectionMedia): SectionMedia {
  return {
    images: m.images || [],
    tables: m.tables || [],
    alerts: m.alerts || [],
    pdfs: m.pdfs || [],
    hmiPlates: m.hmiPlates || [],
  };
}

function FigureSizeControl({
  value,
  onChange,
}: {
  value: number;
  onChange: (pct: number) => void;
}) {
  const w = clampFigureWidth(value);
  return (
    <div>
      <div className="text-[10px] font-bold uppercase text-gray-400 mb-1">
        Image size (10% – 200%)
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        {FIGURE_SIZE_PRESETS.map((p) => (
          <button
            key={p.label}
            type="button"
            onClick={() => onChange(p.pct)}
            className={`text-[10px] font-semibold px-2 py-0.5 rounded border ${
              w === p.pct
                ? 'bg-[#1565A3] text-white border-[#1565A3]'
                : 'bg-white text-gray-600 border-gray-300'
            }`}
          >
            {p.label}
          </button>
        ))}
      </div>
      <div className="flex items-center gap-2 mt-1.5">
        <input
          type="range"
          min={FIGURE_WIDTH_MIN}
          max={FIGURE_WIDTH_MAX}
          step={1}
          value={w}
          onChange={(e) => onChange(Number(e.target.value))}
          className="flex-1 min-w-[120px] h-1.5 accent-[#1565A3]"
        />
        <input
          type="number"
          min={FIGURE_WIDTH_MIN}
          max={FIGURE_WIDTH_MAX}
          step={1}
          value={w}
          onChange={(e) => onChange(clampFigureWidth(Number(e.target.value)))}
          className="w-14 text-[11px] font-mono px-1.5 py-0.5 border border-gray-300 rounded text-right"
        />
        <span className="text-[10px] text-gray-500">%</span>
      </div>
    </div>
  );
}

function ResizableTable({
  tbl,
  headerBlue,
  onUpdate,
  onAddRow,
  onRemoveRow,
  onRemove,
  onCell,
}: {
  tbl: SectionTable;
  headerBlue: string;
  onUpdate: (next: SectionTable) => void;
  onAddRow: () => void;
  onRemoveRow: (ri: number) => void;
  onRemove: () => void;
  onCell: (ri: number, ci: number, value: string) => void;
}) {
  const isToc = tbl.variant === 'toc';
  const widths =
    tbl.colWidths && tbl.colWidths.length === tbl.headers.length
      ? tbl.colWidths
      : equalColWidths(tbl.headers.length);

  return (
    <div className="border border-gray-300 rounded overflow-hidden">
      <div className="flex items-center justify-between gap-2 px-2 py-1.5 bg-gray-100 border-b border-gray-200">
        <input
          type="text"
          value={tbl.title || ''}
          onChange={(e) => onUpdate({ ...tbl, title: e.target.value })}
          placeholder={isToc ? 'Optional label (e.g. Section 10 — Attached Documentation)' : 'Table title…'}
          className="flex-1 min-w-0 text-[11px] font-semibold text-gray-700 bg-transparent border-0 focus:outline-none focus:bg-yellow-50 px-1"
        />
        <div className="flex gap-1 shrink-0">
          <button
            type="button"
            onClick={onAddRow}
            title={isToc ? 'Add attachment / document row' : 'Add table row'}
            className="text-[10px] font-semibold px-2.5 py-0.5 rounded border border-[#1565A3] bg-white text-[#1565A3] hover:bg-blue-50"
          >
            + Row
          </button>
          <button type="button" onClick={onRemove} className="text-[10px] px-2 py-0.5 rounded border border-red-200 text-red-600 bg-white">
            Delete
          </button>
        </div>
      </div>
      {isToc && (
        <p className="text-[10px] text-[#1565A3] px-2 py-1 bg-blue-50 border-b border-blue-100">
          Attachment index — prints as TOC dotted leaders (no table header). Leave Page blank or X; fill in Acrobat after pack merge. Use <strong>+ Row</strong> (or + Attachment Index) to add lines.
        </p>
      )}
      <div className="overflow-x-auto">
        <table className="w-full text-[11px] border-collapse table-fixed" style={{ fontFamily: "'Century Gothic', CenturyGothic, sans-serif" }}>
          <colgroup>
            {widths.map((w, i) => (
              <col key={i} style={{ width: `${w}%` }} />
            ))}
            <col style={{ width: '36px' }} />
          </colgroup>
          <thead>
            <tr>
              {tbl.headers.map((h, i) => (
                <th key={i} className="text-white font-semibold px-2 py-1.5 border border-white/20" style={{ backgroundColor: headerBlue, textAlign: 'center' }}>
                  <input
                    type="text"
                    value={h}
                    onChange={(e) => {
                      const headers = tbl.headers.map((x, xi) => (xi === i ? e.target.value : x));
                      onUpdate({ ...tbl, headers });
                    }}
                    className="w-full bg-transparent text-white text-center font-semibold focus:outline-none focus:bg-white/10 px-0.5"
                  />
                </th>
              ))}
              <th className="text-white font-semibold px-1 py-1.5 border border-white/20 w-9" style={{ backgroundColor: headerBlue }} />
            </tr>
          </thead>
          <tbody>
            {tbl.rows.map((row, ri) => (
              <tr key={ri} className="bg-white">
                {row.map((cell, ci) => (
                  <td key={ci} className="border border-gray-200 p-0">
                    <input
                      type="text"
                      value={cell}
                      onChange={(e) => onCell(ri, ci, e.target.value)}
                      placeholder={isToc ? (ci === 0 ? 'Attachment title…' : 'Page') : ''}
                      className="w-full px-2 py-1 text-[11px] bg-transparent focus:outline-none focus:bg-yellow-50 text-left"
                    />
                  </td>
                ))}
                <td className="border border-gray-200 p-0 text-center">
                  <button type="button" onClick={() => onRemoveRow(ri)} className="text-[10px] text-red-500 px-1.5 py-1 hover:bg-red-50" title="Remove row">
                    ×
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="border-t border-gray-200 bg-gray-50 px-2 py-1.5">
        <button
          type="button"
          onClick={onAddRow}
          className="w-full text-[11px] font-semibold py-1.5 rounded border border-dashed border-[#1565A3] text-[#1565A3] bg-white hover:bg-blue-50"
        >
          {isToc ? '+ Add attachment row' : '+ Add row'}
        </button>
      </div>
    </div>
  );
}

export function SectionMediaControls({
  media: rawMedia,
  headerBlue = FLOWTRONEX_TABLE_BLUE,
  onChange,
  showHmiPlateAdd = false,
  onAddHmiPlate,
}: Props) {
  const media = normalizeMedia(rawMedia);
  const fileRef = useRef<HTMLInputElement>(null);
  const replaceRef = useRef<HTMLInputElement>(null);
  const replaceTargetIdRef = useRef<string | null>(null);
  const [replaceTargetId, setReplaceTargetId] = useState<string | null>(null);
  const [captionDraft, setCaptionDraft] = useState('');
  const [pendingFile, setPendingFile] = useState<string | null>(null);
  const [pendingWidth, setPendingWidth] = useState(DEFAULT_FIGURE_WIDTH_PCT);
  const [showTableEditor, setShowTableEditor] = useState(false);
  const [tableDraft, setTableDraft] = useState<Omit<SectionTable, 'id'>>(defaultTable);
  const [showAlertEditor, setShowAlertEditor] = useState(false);
  const [alertType, setAlertType] = useState<SafetyAlertType>('WARNING');
  const [alertMessage, setAlertMessage] = useState('');
  const [compressing, setCompressing] = useState(false);

  function startImagePick() {
    if (compressing) return;
    fileRef.current?.click();
  }

  function startReplace(id: string) {
    if (compressing) return;
    replaceTargetIdRef.current = id;
    setReplaceTargetId(id);
    // Keep input always mounted; click on next tick so state is set
    window.setTimeout(() => {
      replaceRef.current?.click();
    }, 0);
  }

  async function onFileSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      alert('Please select an image file.');
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      alert('Image is larger than 8MB. Please use a smaller file.');
      return;
    }
    setCompressing(true);
    try {
      const dataUrl = await compressImageToDataUrl(file);
      setPendingFile(dataUrl);
      setCaptionDraft('');
      setPendingWidth(DEFAULT_FIGURE_WIDTH_PCT);
    } catch {
      alert('Could not process image.');
    } finally {
      setCompressing(false);
    }
  }

  async function onReplaceSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    const targetId = replaceTargetIdRef.current || replaceTargetId;
    e.target.value = '';
    replaceTargetIdRef.current = null;
    setReplaceTargetId(null);
    if (!file || !targetId) return;
    if (!file.type.startsWith('image/')) {
      alert('Please select an image file.');
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      alert('Image is larger than 8MB. Please use a smaller file.');
      return;
    }
    setCompressing(true);
    try {
      const dataUrl = await compressImageToDataUrl(file);
      onChange({
        ...media,
        images: media.images.map((i) =>
          i.id === targetId ? { ...i, dataUrl } : i
        ),
      });
    } catch {
      alert('Could not replace image.');
    } finally {
      setCompressing(false);
    }
  }

  function confirmImage() {
    if (!pendingFile) return;
    const img: SectionImage = {
      id: newImageId(),
      dataUrl: pendingFile,
      caption: captionDraft.trim() || 'Untitled',
      widthPercent: clampFigureWidth(pendingWidth),
    };
    onChange({ ...media, images: [...media.images, img] });
    setPendingFile(null);
    setCaptionDraft('');
    setPendingWidth(DEFAULT_FIGURE_WIDTH_PCT);
  }

  function removeImage(id: string) {
    onChange({ ...media, images: media.images.filter((i) => i.id !== id) });
  }

  function updateImage(id: string, patch: Partial<SectionImage>) {
    onChange({
      ...media,
      images: media.images.map((i) => (i.id === id ? { ...i, ...patch } : i)),
    });
  }

  function openNewTable() {
    setTableDraft(defaultTable());
    setShowTableEditor(true);
  }

  function addAttachmentIndex() {
    const existing = media.tables.find((t) => t.variant === 'toc');
    if (existing) {
      const cols = Math.max(existing.headers.length, 2);
      const blank = Array.from({ length: cols }, () => '');
      if (cols >= 2) blank[cols - 1] = 'X';
      onChange({
        ...media,
        tables: media.tables.map((t) =>
          t.id === existing.id ? { ...t, rows: [...t.rows, blank] } : t
        ),
      });
      return;
    }
    const draft = defaultAttachmentIndexTable('');
    const tbl: SectionTable = { id: newTableId(), ...draft };
    onChange({ ...media, tables: [...media.tables, tbl] });
  }

  function saveTable() {
    const headers = tableDraft.headers.map((h) => h.trim() || 'Column');
    const cols = headers.length;
    const rows = tableDraft.rows.map((r) => {
      const next = r.slice(0, cols);
      while (next.length < cols) next.push('');
      return next;
    });
    const colWidths =
      tableDraft.colWidths && tableDraft.colWidths.length === cols
        ? tableDraft.colWidths
        : equalColWidths(cols);
    const tbl: SectionTable = {
      id: newTableId(),
      title: (tableDraft.title || '').trim(),
      headers,
      rows,
      colWidths,
      variant: tableDraft.variant || 'grid',
    };
    onChange({ ...media, tables: [...media.tables, tbl] });
    setShowTableEditor(false);
  }

  function updateTable(id: string, next: SectionTable) {
    onChange({
      ...media,
      tables: media.tables.map((t) => (t.id === id ? next : t)),
    });
  }

  function removeTable(id: string) {
    onChange({ ...media, tables: media.tables.filter((t) => t.id !== id) });
  }

  function updateTableCell(tableId: string, rowIdx: number, colIdx: number, value: string) {
    onChange({
      ...media,
      tables: media.tables.map((t) => {
        if (t.id !== tableId) return t;
        const rows = t.rows.map((r, ri) =>
          ri === rowIdx ? r.map((c, ci) => (ci === colIdx ? value : c)) : r
        );
        return { ...t, rows };
      }),
    });
  }

  function addTableRow(tableId: string) {
    onChange({
      ...media,
      tables: media.tables.map((t) => {
        if (t.id !== tableId) return t;
        const cols = Math.max(t.headers.length, 1);
        const blank = Array.from({ length: cols }, () => '');
        if (t.variant === 'toc' && cols >= 2) blank[cols - 1] = 'X';
        return { ...t, rows: [...t.rows, blank] };
      }),
    });
  }

  function removeTableRow(tableId: string, rowIdx: number) {
    onChange({
      ...media,
      tables: media.tables.map((t) => {
        if (t.id !== tableId) return t;
        if (t.rows.length <= 1) return t;
        return { ...t, rows: t.rows.filter((_, i) => i !== rowIdx) };
      }),
    });
  }

  function openNewAlert() {
    setAlertType('WARNING');
    setAlertMessage('');
    setShowAlertEditor(true);
  }

  function saveAlert() {
    const alert: SectionSafetyAlert = {
      id: newAlertId(),
      type: alertType,
      message: alertMessage.trim() || SAFETY_ALERT_DEFS[alertType].definition,
    };
    onChange({ ...media, alerts: [...media.alerts, alert] });
    setShowAlertEditor(false);
    setAlertMessage('');
  }

  function updateAlert(id: string, patch: Partial<SectionSafetyAlert>) {
    onChange({
      ...media,
      alerts: media.alerts.map((a) => (a.id === id ? { ...a, ...patch } : a)),
    });
  }

  function removeAlert(id: string) {
    onChange({ ...media, alerts: media.alerts.filter((a) => a.id !== id) });
  }

  const editorOpen = !!(pendingFile || showTableEditor || showAlertEditor);

  return (
    <div className="mt-2 space-y-2">
      {/* Always mounted so Replace works even while compressing */}
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={onFileSelected}
      />
      <input
        ref={replaceRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={onReplaceSelected}
      />

      {media.alerts.map((al) => {
        const def = SAFETY_ALERT_DEFS[al.type];
        return (
          <div key={al.id} className="border border-gray-800 rounded overflow-hidden bg-white">
            <div className="flex items-stretch text-[11px]">
              <div
                className="w-10 flex items-center justify-center shrink-0 font-bold text-sm"
                style={{ backgroundColor: def.iconBg, color: def.iconColor }}
              >
                {al.type === 'NOTE' ? 'i' : al.type === 'DANGER' ? '⚙' : '!'}
              </div>
              <div className="w-24 flex items-center px-2 font-bold tracking-wide border-r border-gray-300 shrink-0">
                <select
                  value={al.type}
                  onChange={(e) => updateAlert(al.id, { type: e.target.value as SafetyAlertType })}
                  className="w-full text-[11px] font-bold bg-transparent border-0 focus:outline-none cursor-pointer"
                >
                  {SAFETY_ALERT_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex-1 p-0">
                <textarea
                  value={al.message}
                  onChange={(e) => updateAlert(al.id, { message: e.target.value })}
                  rows={2}
                  className="w-full text-[11px] px-2 py-1.5 border-0 focus:outline-none focus:bg-yellow-50 resize-y"
                  placeholder="Custom safety message…"
                />
              </div>
              <button
                type="button"
                onClick={() => removeAlert(al.id)}
                className="text-[10px] text-red-600 px-2 border-l border-gray-200 shrink-0 hover:bg-red-50"
              >
                Remove
              </button>
            </div>
          </div>
        );
      })}

      {media.images.map((img, idx) => {
        const w = clampFigureWidth(img.widthPercent);
        const hasImage = !!(img.dataUrl && img.dataUrl.length > 32);
        const isReplacing = compressing && replaceTargetId === img.id;
        return (
          <div key={img.id} className="border border-dashed border-gray-300 rounded p-2 bg-gray-50 space-y-2">
            <div className="flex items-start gap-2">
              <button
                type="button"
                onClick={() => startReplace(img.id)}
                disabled={compressing}
                title="Click to change this image"
                className="relative shrink-0 rounded border border-gray-200 bg-white overflow-hidden hover:ring-2 hover:ring-[#1565A3] focus:outline-none focus:ring-2 focus:ring-[#1565A3] disabled:opacity-60"
              >
                {hasImage ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={img.dataUrl}
                    alt={img.caption}
                    className="object-contain block"
                    style={{ width: 120, maxHeight: 90, height: 'auto' }}
                  />
                ) : (
                  <div className="w-[120px] h-[72px] bg-amber-50 flex items-center justify-center text-[10px] text-amber-800 text-center px-1">
                    No image — click to upload
                  </div>
                )}
                <span className="absolute inset-x-0 bottom-0 bg-black/55 text-white text-[9px] font-semibold py-0.5 text-center">
                  {isReplacing ? 'Updating…' : 'Change image'}
                </span>
              </button>
              <div className="flex-1 min-w-0">
                <div className="text-[10px] font-bold uppercase text-gray-400 mb-1">Figure caption</div>
                <input
                  type="text"
                  value={img.caption}
                  onChange={(e) => updateImage(img.id, { caption: e.target.value })}
                  placeholder="e.g. Personal Protective Equipment"
                  className="w-full text-xs px-2 py-1 border border-gray-300 rounded"
                />
                <p className="text-[10px] text-gray-500 mt-1">
                  Renders as <span className="font-mono">Figure – {idx + 1}</span> · width {w}%
                </p>
              </div>
              <div className="flex flex-col gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => startReplace(img.id)}
                  disabled={compressing}
                  className="text-[10px] font-semibold text-white bg-[#1565A3] border border-[#1565A3] px-2.5 py-1 rounded hover:bg-[#0f4f80] disabled:opacity-50"
                >
                  {isReplacing ? 'Updating…' : 'Change image'}
                </button>
                <button
                  type="button"
                  onClick={() => removeImage(img.id)}
                  disabled={compressing}
                  className="text-[10px] text-red-600 border border-red-200 px-2 py-0.5 rounded disabled:opacity-50"
                >
                  Remove
                </button>
              </div>
            </div>
            <FigureSizeControl value={w} onChange={(pct) => updateImage(img.id, { widthPercent: pct })} />
          </div>
        );
      })}

      {pendingFile && (
        <div className="border border-[#1565A3] rounded p-2 bg-blue-50 space-y-2">
          <div className="flex gap-2 items-start">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={pendingFile}
              alt="Pending"
              className="object-contain bg-white border"
              style={{ width: `${Math.min(pendingWidth, 40)}%`, maxWidth: 140, height: 'auto' }}
            />
            <div className="flex-1">
              <label className="text-[10px] font-bold uppercase text-gray-500 block mb-1">Figure description</label>
              <input
                type="text"
                value={captionDraft}
                onChange={(e) => setCaptionDraft(e.target.value)}
                placeholder="e.g. Personal Protective Equipment"
                className="w-full text-xs px-2 py-1 border border-gray-300 rounded"
              />
            </div>
          </div>
          <FigureSizeControl value={pendingWidth} onChange={setPendingWidth} />
          <div className="flex gap-2">
            <button type="button" onClick={confirmImage} className="text-[11px] font-semibold px-3 py-1 rounded bg-[#1565A3] text-white">
              Add Figure
            </button>
            <button
              type="button"
              onClick={() => {
                setPendingFile(null);
                setCaptionDraft('');
                setPendingWidth(DEFAULT_FIGURE_WIDTH_PCT);
              }}
              className="text-[11px] px-3 py-1 rounded border border-gray-300 text-gray-600"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {media.tables.map((tbl) => (
        <ResizableTable
          key={tbl.id}
          tbl={tbl}
          headerBlue={headerBlue}
          onUpdate={(next) => updateTable(tbl.id, next)}
          onAddRow={() => addTableRow(tbl.id)}
          onRemoveRow={(ri) => removeTableRow(tbl.id, ri)}
          onRemove={() => removeTable(tbl.id)}
          onCell={(ri, ci, v) => updateTableCell(tbl.id, ri, ci, v)}
        />
      ))}

      {showTableEditor && (
        <div className="border border-[#1565A3] rounded p-3 bg-blue-50 space-y-2">
          <div className="text-[11px] font-bold uppercase text-[#1565A3]">New table</div>
          <div>
            <label className="text-[10px] font-semibold text-gray-500 block mb-0.5">Table title (optional)</label>
            <input
              type="text"
              value={tableDraft.title || ''}
              onChange={(e) => setTableDraft((d) => ({ ...d, title: e.target.value }))}
              placeholder="e.g. Revision History"
              className="w-full text-xs px-2 py-1 border border-gray-300 rounded"
            />
          </div>
          <div>
            <label className="text-[10px] font-semibold text-gray-500 block mb-0.5">Column headers (comma-separated)</label>
            <input
              type="text"
              value={tableDraft.headers.join(', ')}
              onChange={(e) => {
                const headers = e.target.value.split(',').map((s) => s.trim());
                const finalHeaders = headers.length ? headers : ['Column 1'];
                setTableDraft((d) => ({
                  ...d,
                  headers: finalHeaders,
                  colWidths: equalColWidths(finalHeaders.length),
                  rows: d.rows.map((r) => {
                    const next = r.slice(0, finalHeaders.length);
                    while (next.length < finalHeaders.length) next.push('');
                    return next;
                  }),
                }));
              }}
              placeholder="Issue, Revision, Date, Revised Sections, Amendment"
              className="w-full text-xs px-2 py-1 border border-gray-300 rounded font-mono"
            />
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={saveTable} className="text-[11px] font-semibold px-3 py-1 rounded bg-[#1565A3] text-white">
              Add Table
            </button>
            <button type="button" onClick={() => setShowTableEditor(false)} className="text-[11px] px-3 py-1 rounded border border-gray-300 text-gray-600">
              Cancel
            </button>
          </div>
        </div>
      )}

      {showAlertEditor && (
        <div className="border border-gray-800 rounded p-3 bg-gray-50 space-y-2">
          <div className="text-[11px] font-bold uppercase text-gray-700">New Safety Alert (this section)</div>
          <div>
            <label className="text-[10px] font-semibold text-gray-500 block mb-0.5">Type</label>
            <select
              value={alertType}
              onChange={(e) => setAlertType(e.target.value as SafetyAlertType)}
              className="w-full text-xs font-bold px-2 py-1.5 border border-gray-300 rounded"
            >
              {SAFETY_ALERT_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-[10px] font-semibold text-gray-500 block mb-0.5">Message</label>
            <textarea
              value={alertMessage}
              onChange={(e) => setAlertMessage(e.target.value)}
              rows={3}
              placeholder={SAFETY_ALERT_DEFS[alertType].definition}
              className="w-full text-xs px-2 py-1.5 border border-gray-300 rounded"
            />
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={saveAlert} className="text-[11px] font-semibold px-3 py-1 rounded bg-mci-charcoal text-white">
              Add Safety Alert
            </button>
            <button type="button" onClick={() => setShowAlertEditor(false)} className="text-[11px] px-3 py-1 rounded border border-gray-300 text-gray-600">
              Cancel
            </button>
          </div>
        </div>
      )}

      {!editorOpen && (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={openNewAlert}
            disabled={compressing}
            className="text-[11px] font-semibold px-2.5 py-1 rounded border border-gray-800 bg-white text-gray-800 hover:bg-gray-100 disabled:opacity-50"
          >
            + Add Safety Alert
          </button>
          <button
            type="button"
            onClick={startImagePick}
            disabled={compressing}
            className="text-[11px] font-semibold px-2.5 py-1 rounded border border-gray-300 bg-white text-gray-700 hover:border-[#1565A3] hover:text-[#1565A3] disabled:opacity-50"
          >
            + Add Image / Figure
          </button>
          <button
            type="button"
            onClick={openNewTable}
            disabled={compressing}
            className="text-[11px] font-semibold px-2.5 py-1 rounded border border-gray-300 bg-white text-gray-700 hover:border-[#1565A3] hover:text-[#1565A3] disabled:opacity-50"
          >
            + Add Table
          </button>
          <button
            type="button"
            onClick={addAttachmentIndex}
            disabled={compressing}
            className="text-[11px] font-semibold px-2.5 py-1 rounded border border-[#1565A3] bg-white text-[#1565A3] hover:bg-blue-50 disabled:opacity-50"
          >
            + Attachment Index (TOC)
          </button>
          {showHmiPlateAdd && onAddHmiPlate ? (
            <button
              type="button"
              onClick={onAddHmiPlate}
              disabled={compressing}
              className="text-[11px] font-semibold px-2.5 py-1 rounded border border-[#00468B] bg-white text-[#00468B] hover:bg-blue-50 disabled:opacity-50"
            >
              + Add HMI Plate
            </button>
          ) : null}
        </div>
      )}
      {compressing && (
        <p className="text-[11px] text-[#1565A3] font-medium">Processing image…</p>
      )}
    </div>
  );
}
