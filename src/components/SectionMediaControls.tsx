'use client';

import { useRef, useState, useCallback } from 'react';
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
} from '@/lib/om-media';

interface Props {
  media: SectionMedia;
  headerBlue?: string;
  onChange: (next: SectionMedia) => void;
}

function normalizeMedia(m: SectionMedia): SectionMedia {
  return {
    images: m.images || [],
    tables: m.tables || [],
    alerts: m.alerts || [],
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

function ColumnResizeHandle({
  onDrag,
}: {
  onDrag: (deltaPx: number, containerWidth: number) => void;
}) {
  const startX = useRef(0);
  const containerW = useRef(0);

  const onPointerDown = (e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    startX.current = e.clientX;
    const table = (e.target as HTMLElement).closest('table');
    containerW.current = table?.getBoundingClientRect().width || 1;
    (e.target as HTMLElement).setPointerCapture(e.pointerId);

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX.current;
      startX.current = ev.clientX;
      onDrag(dx, containerW.current);
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  return (
    <span
      onPointerDown={onPointerDown}
      className="absolute top-0 right-0 h-full w-1.5 cursor-col-resize bg-white/0 hover:bg-white/40 z-10"
      style={{ touchAction: 'none' }}
      title="Drag to resize column"
    />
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

  const resizeCol = useCallback(
    (colIndex: number, deltaPx: number, containerWidth: number) => {
      if (colIndex >= widths.length - 1) return;
      const deltaPct = (deltaPx / containerWidth) * 100;
      const next = [...widths];
      const min = 8;
      let left = next[colIndex] + deltaPct;
      let right = next[colIndex + 1] - deltaPct;
      if (left < min) {
        right -= min - left;
        left = min;
      }
      if (right < min) {
        left -= min - right;
        right = min;
      }
      next[colIndex] = Math.round(left * 10) / 10;
      next[colIndex + 1] = Math.round(right * 10) / 10;
      onUpdate({ ...tbl, colWidths: next });
    },
    [widths, tbl, onUpdate]
  );

  return (
    <div className="border border-gray-300 rounded overflow-hidden">
      <div className="flex items-center justify-between gap-2 px-2 py-1.5 bg-gray-100 border-b border-gray-200">
        <input
          type="text"
          value={tbl.title || ''}
          onChange={(e) => onUpdate({ ...tbl, title: e.target.value })}
          placeholder={isToc ? 'Attachment index title…' : 'Table title…'}
          className="flex-1 min-w-0 text-[11px] font-semibold text-gray-700 bg-transparent border-0 focus:outline-none focus:bg-yellow-50 px-1"
        />
        <div className="flex gap-1 shrink-0">
          <button
            type="button"
            onClick={onAddRow}
            className="text-[10px] px-2 py-0.5 rounded border border-gray-300 bg-white"
          >
            {isToc ? '+ Title' : '+ Row'}
          </button>
          <button
            type="button"
            onClick={onRemove}
            className="text-[10px] px-2 py-0.5 rounded border border-red-200 text-red-600 bg-white"
          >
            Delete
          </button>
        </div>
      </div>
      {isToc && (
        <p className="text-[10px] text-[#1565A3] px-2 py-1 bg-blue-50 border-b border-blue-100">
          Attachment index — prints as TOC dotted leaders. Leave Page blank; fill numbers in Acrobat Pro after merging packs.
        </p>
      )}
      <div className="overflow-x-auto">
        <table
          className="w-full text-[11px] border-collapse table-fixed"
          style={{ fontFamily: "'Century Gothic', CenturyGothic, sans-serif" }}
        >
          <colgroup>
            {widths.map((w, i) => (
              <col key={i} style={{ width: `${w}%` }} />
            ))}
            <col style={{ width: '36px' }} />
          </colgroup>
          <thead>
            <tr>
              {tbl.headers.map((h, i) => (
                <th
                  key={i}
                  className="text-white font-semibold px-2 py-1.5 border border-white/20 relative"
                  style={{ backgroundColor: headerBlue, textAlign: 'center' }}
                >
                  <input
                    type="text"
                    value={h}
                    onChange={(e) => {
                      const headers = tbl.headers.map((x, xi) => (xi === i ? e.target.value : x));
                      onUpdate({ ...tbl, headers });
                    }}
                    className="w-full bg-transparent text-white text-center font-semibold focus:outline-none focus:bg-white/10 px-0.5"
                    style={{ fontFamily: "'Century Gothic', CenturyGothic, sans-serif" }}
                  />
                  {!isToc && i < tbl.headers.length - 1 && (
                    <ColumnResizeHandle onDrag={(dx, cw) => resizeCol(i, dx, cw)} />
                  )}
                </th>
              ))}
              <th
                className="text-white font-semibold px-1 py-1.5 border border-white/20 w-9"
                style={{ backgroundColor: headerBlue }}
              />
            </tr>
          </thead>
          <tbody>
            {tbl.rows.map((row, ri) => (
              <tr key={ri} className={ri % 2 === 0 ? 'bg-white' : 'bg-gray-50'}>
                {row.map((cell, ci) => (
                  <td key={ci} className="border border-gray-200 p-0">
                    <input
                      type="text"
                      value={cell}
                      onChange={(e) => onCell(ri, ci, e.target.value)}
                      placeholder={isToc ? (ci === 0 ? 'Attachment title…' : 'Page') : ''}
                      className="w-full px-2 py-1 text-[11px] bg-transparent focus:outline-none focus:bg-yellow-50 text-left"
                      style={{ fontFamily: "'Century Gothic', CenturyGothic, sans-serif" }}
                    />
                  </td>
                ))}
                <td className="border border-gray-200 p-0 text-center">
                  <button
                    type="button"
                    onClick={() => onRemoveRow(ri)}
                    className="text-[10px] text-red-500 px-1.5 py-1 hover:bg-red-50"
                    title="Remove row"
                  >
                    ×
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!isToc && (
        <p className="text-[10px] text-gray-400 px-2 py-1">
          Drag the edge between header cells to resize columns
        </p>
      )}
    </div>
  );
}

export function SectionMediaControls({
  media: rawMedia,
  headerBlue = FLOWTRONEX_TABLE_BLUE,
  onChange,
}: Props) {
  const media = normalizeMedia(rawMedia);
  const fileRef = useRef<HTMLInputElement>(null);
  const [captionDraft, setCaptionDraft] = useState('');
  const [pendingFile, setPendingFile] = useState<string | null>(null);
  const [pendingWidth, setPendingWidth] = useState(DEFAULT_FIGURE_WIDTH_PCT);
  const [showTableEditor, setShowTableEditor] = useState(false);
  const [tableDraft, setTableDraft] = useState<Omit<SectionTable, 'id'>>(defaultTable);
  const [showAlertEditor, setShowAlertEditor] = useState(false);
  const [alertType, setAlertType] = useState<SafetyAlertType>('WARNING');
  const [alertMessage, setAlertMessage] = useState('');

  function startImagePick() {
    fileRef.current?.click();
  }

  function onFileSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      alert('Please select an image file.');
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      alert('Image is larger than 4MB. Please use a smaller file for reliable PDF export.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setPendingFile(String(reader.result || ''));
      setCaptionDraft('');
      setPendingWidth(DEFAULT_FIGURE_WIDTH_PCT);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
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
    const draft = defaultAttachmentIndexTable('Attachment Index');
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
        return { ...t, rows: [...t.rows, t.headers.map(() => '')] };
      }),
    });
  }

  function removeTableRow(tableId: string, rowIdx: number) {
    onChange({
      ...media,
      tables: media.tables.map((t) => {
        if (t.id !== tableId) return t;
        if (t.rows.length <= 1) return t; // keep at least one row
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

  const busy = !!(pendingFile || showTableEditor || showAlertEditor);

  return (
    <div className="mt-2 space-y-2">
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
        return (
          <div key={img.id} className="border border-dashed border-gray-300 rounded p-2 bg-gray-50 space-y-2">
            <div className="flex items-start gap-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={img.dataUrl}
                alt={img.caption}
                className="object-contain border border-gray-200 bg-white"
                style={{ width: `${Math.min(w, 40)}%`, maxWidth: 140, height: 'auto' }}
              />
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
              <button
                type="button"
                onClick={() => removeImage(img.id)}
                className="text-[10px] text-red-600 border border-red-200 px-2 py-0.5 rounded shrink-0"
              >
                Remove
              </button>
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
            <button
              type="button"
              onClick={confirmImage}
              className="text-[11px] font-semibold px-3 py-1 rounded bg-[#1565A3] text-white"
            >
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
            <label className="text-[10px] font-semibold text-gray-500 block mb-0.5">
              Column headers (comma-separated)
            </label>
            <input
              type="text"
              value={tableDraft.headers.join(', ')}
              onChange={(e) => {
                const headers = e.target.value.split(',').map((s) => s.trim());
                const cols = Math.max(headers.length, 1);
                const finalHeaders = headers.length ? headers : ['Column 1'];
                setTableDraft((d) => ({
                  ...d,
                  headers: finalHeaders,
                  colWidths: equalColWidths(finalHeaders.length),
                  rows: d.rows.map((r) => {
                    const next = r.slice(0, cols);
                    while (next.length < cols) next.push('');
                    return next;
                  }),
                }));
              }}
              placeholder="Issue, Revision, Date, Revised Sections, Amendment"
              className="w-full text-xs px-2 py-1 border border-gray-300 rounded font-mono"
            />
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={saveTable}
              className="text-[11px] font-semibold px-3 py-1 rounded bg-[#1565A3] text-white"
            >
              Add Table
            </button>
            <button
              type="button"
              onClick={() => setShowTableEditor(false)}
              className="text-[11px] px-3 py-1 rounded border border-gray-300 text-gray-600"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {showAlertEditor && (
        <div className="border border-gray-800 rounded p-3 bg-gray-50 space-y-2">
          <div className="text-[11px] font-bold uppercase text-gray-700">New Safety Alert</div>
          <div>
            <label className="text-[10px] font-semibold text-gray-500 block mb-0.5">Type</label>
            <select
              value={alertType}
              onChange={(e) => setAlertType(e.target.value as SafetyAlertType)}
              className="w-full text-xs font-bold px-2 py-1.5 border border-gray-300 rounded"
            >
              {SAFETY_ALERT_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t} — {SAFETY_ALERT_DEFS[t].definition.slice(0, 60)}…
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-[10px] font-semibold text-gray-500 block mb-0.5">
              Message (third column — customize for this location)
            </label>
            <textarea
              value={alertMessage}
              onChange={(e) => setAlertMessage(e.target.value)}
              rows={3}
              placeholder={SAFETY_ALERT_DEFS[alertType].definition}
              className="w-full text-xs px-2 py-1.5 border border-gray-300 rounded"
            />
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={saveAlert}
              className="text-[11px] font-semibold px-3 py-1 rounded bg-mci-charcoal text-white"
            >
              Add Safety Alert
            </button>
            <button
              type="button"
              onClick={() => setShowAlertEditor(false)}
              className="text-[11px] px-3 py-1 rounded border border-gray-300 text-gray-600"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {!busy && (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={openNewAlert}
            className="text-[11px] font-semibold px-2.5 py-1 rounded border border-gray-800 bg-white text-gray-800 hover:bg-gray-100"
          >
            + Add Safety Alert
          </button>
          <button
            type="button"
            onClick={startImagePick}
            className="text-[11px] font-semibold px-2.5 py-1 rounded border border-gray-300 bg-white text-gray-700 hover:border-[#1565A3] hover:text-[#1565A3]"
          >
            + Add Image / Figure
          </button>
          <button
            type="button"
            onClick={openNewTable}
            className="text-[11px] font-semibold px-2.5 py-1 rounded border border-gray-300 bg-white text-gray-700 hover:border-[#1565A3] hover:text-[#1565A3]"
          >
            + Add Table
          </button>
          <button
            type="button"
            onClick={addAttachmentIndex}
            className="text-[11px] font-semibold px-2.5 py-1 rounded border border-[#1565A3] bg-white text-[#1565A3] hover:bg-blue-50"
          >
            + Attachment Index (TOC)
          </button>
          <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={onFileSelected} />
        </div>
      )}
    </div>
  );
}
