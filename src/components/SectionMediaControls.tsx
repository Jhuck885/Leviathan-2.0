'use client';

import { useRef, useState, useCallback } from 'react';
import {
  type SectionImage,
  type SectionTable,
  type SectionMedia,
  FLOWTRONEX_TABLE_BLUE,
  newImageId,
  newTableId,
  defaultTable,
  equalColWidths,
  clampFigureWidth,
  DEFAULT_FIGURE_WIDTH_PCT,
  FIGURE_SIZE_PRESETS,
} from '@/lib/om-media';

interface Props {
  media: SectionMedia;
  headerBlue?: string;
  onChange: (next: SectionMedia) => void;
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
  onRemove,
  onCell,
}: {
  tbl: SectionTable;
  headerBlue: string;
  onUpdate: (next: SectionTable) => void;
  onAddRow: () => void;
  onRemove: () => void;
  onCell: (ri: number, ci: number, value: string) => void;
}) {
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
      <div className="flex items-center justify-between px-2 py-1.5 bg-gray-100 border-b border-gray-200">
        <span className="text-[11px] font-semibold text-gray-700">{tbl.title || 'Table'}</span>
        <div className="flex gap-1">
          <button type="button" onClick={onAddRow} className="text-[10px] px-2 py-0.5 rounded border border-gray-300 bg-white">
            + Row
          </button>
          <button type="button" onClick={onRemove} className="text-[10px] px-2 py-0.5 rounded border border-red-200 text-red-600 bg-white">
            Delete Table
          </button>
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-[11px] border-collapse table-fixed" style={{ fontFamily: "'Century Gothic', CenturyGothic, sans-serif" }}>
          <colgroup>
            {widths.map((w, i) => (
              <col key={i} style={{ width: `${w}%` }} />
            ))}
          </colgroup>
          <thead>
            <tr>
              {tbl.headers.map((h, i) => (
                <th
                  key={i}
                  className="text-white font-semibold px-2 py-1.5 border border-white/20 relative"
                  style={{ backgroundColor: headerBlue, textAlign: 'center' }}
                >
                  {h}
                  {i < tbl.headers.length - 1 && (
                    <ColumnResizeHandle onDrag={(dx, cw) => resizeCol(i, dx, cw)} />
                  )}
                </th>
              ))}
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
                      className="w-full px-2 py-1 text-[11px] bg-transparent focus:outline-none focus:bg-yellow-50 text-left"
                      style={{ fontFamily: "'Century Gothic', CenturyGothic, sans-serif" }}
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-[10px] text-gray-400 px-2 py-1">Drag the edge between header cells to resize columns</p>
    </div>
  );
}

export function SectionMediaControls({ media, headerBlue = FLOWTRONEX_TABLE_BLUE, onChange }: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [captionDraft, setCaptionDraft] = useState('');
  const [pendingFile, setPendingFile] = useState<string | null>(null);
  const [pendingWidth, setPendingWidth] = useState(DEFAULT_FIGURE_WIDTH_PCT);
  const [showTableEditor, setShowTableEditor] = useState(false);
  const [tableDraft, setTableDraft] = useState<Omit<SectionTable, 'id'>>(defaultTable);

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

  return (
    <div className="mt-2 space-y-2">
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

            <div>
              <div className="text-[10px] font-bold uppercase text-gray-400 mb-1">Image size</div>
              <div className="flex flex-wrap items-center gap-1.5">
                {FIGURE_SIZE_PRESETS.map((p) => (
                  <button
                    key={p.label}
                    type="button"
                    onClick={() => updateImage(img.id, { widthPercent: p.pct })}
                    className={`text-[10px] font-semibold px-2 py-0.5 rounded border ${
                      w === p.pct
                        ? 'bg-[#1565A3] text-white border-[#1565A3]'
                        : 'bg-white text-gray-600 border-gray-300'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
                <input
                  type="range"
                  min={15}
                  max={100}
                  step={5}
                  value={w}
                  onChange={(e) => updateImage(img.id, { widthPercent: Number(e.target.value) })}
                  className="flex-1 min-w-[100px] h-1.5 accent-[#1565A3]"
                />
                <span className="text-[10px] font-mono text-gray-600 w-9 text-right">{w}%</span>
              </div>
            </div>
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
          <div>
            <div className="text-[10px] font-bold uppercase text-gray-500 mb-1">Image size</div>
            <div className="flex flex-wrap items-center gap-1.5">
              {FIGURE_SIZE_PRESETS.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => setPendingWidth(p.pct)}
                  className={`text-[10px] font-semibold px-2 py-0.5 rounded border ${
                    pendingWidth === p.pct
                      ? 'bg-[#1565A3] text-white border-[#1565A3]'
                      : 'bg-white text-gray-600 border-gray-300'
                  }`}
                >
                  {p.label}
                </button>
              ))}
              <input
                type="range"
                min={15}
                max={100}
                step={5}
                value={pendingWidth}
                onChange={(e) => setPendingWidth(Number(e.target.value))}
                className="flex-1 min-w-[100px] h-1.5 accent-[#1565A3]"
              />
              <span className="text-[10px] font-mono text-gray-600 w-9 text-right">{pendingWidth}%</span>
            </div>
          </div>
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
          <div className="overflow-x-auto border border-gray-200 rounded">
            <table className="w-full text-[11px] border-collapse table-fixed">
              <colgroup>
                {(tableDraft.colWidths || equalColWidths(tableDraft.headers.length)).map((w, i) => (
                  <col key={i} style={{ width: `${w}%` }} />
                ))}
              </colgroup>
              <thead>
                <tr>
                  {tableDraft.headers.map((h, i) => (
                    <th
                      key={i}
                      className="text-white font-semibold px-2 py-1.5"
                      style={{ backgroundColor: headerBlue, textAlign: 'center' }}
                    >
                      {h || `Col ${i + 1}`}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {tableDraft.rows.map((row, ri) => (
                  <tr key={ri}>
                    {row.map((cell, ci) => (
                      <td key={ci} className="border border-gray-200 p-0">
                        <input
                          type="text"
                          value={cell}
                          onChange={(e) => {
                            const val = e.target.value;
                            setTableDraft((d) => ({
                              ...d,
                              rows: d.rows.map((r, rii) =>
                                rii === ri ? r.map((c, cii) => (cii === ci ? val : c)) : r
                              ),
                            }));
                          }}
                          className="w-full px-2 py-1 text-[11px] bg-white text-left"
                        />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button
            type="button"
            onClick={() =>
              setTableDraft((d) => ({
                ...d,
                rows: [...d.rows, d.headers.map(() => '')],
              }))
            }
            className="text-[10px] px-2 py-1 rounded border border-gray-300 bg-white"
          >
            + Row
          </button>
          <div className="flex gap-2">
            <button type="button" onClick={saveTable} className="text-[11px] font-semibold px-3 py-1 rounded bg-[#1565A3] text-white">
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

      {!pendingFile && !showTableEditor && (
        <div className="flex flex-wrap gap-2">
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
          <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={onFileSelected} />
        </div>
      )}
    </div>
  );
}
