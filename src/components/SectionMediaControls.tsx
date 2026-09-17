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
  compressImageToDataUrl,
} from '@/lib/om-media';
import { OmNewTableHeaders, resizeTableDraft } from './OmNewTableHeaders';

interface Props {
  media: SectionMedia;
  headerBlue?: string;
  onChange: (next: SectionMedia) => void;
  showHmiPlateAdd?: boolean;
  onAddHmiPlate?: () => void;
  nextTableTitle?: string;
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

export function SectionMediaControls({
  media: rawMedia,
  headerBlue = FLOWTRONEX_TABLE_BLUE,
  onChange,
  showHmiPlateAdd = false,
  onAddHmiPlate,
  nextTableTitle,
}: Props) {
  const media = normalizeMedia(rawMedia);
  const fileRef = useRef<HTMLInputElement>(null);
  const [showTableEditor, setShowTableEditor] = useState(false);
  const [tableDraft, setTableDraft] = useState<Omit<SectionTable, 'id'>>(defaultTable);
  const [showAlertEditor, setShowAlertEditor] = useState(false);
  const [alertType, setAlertType] = useState<SafetyAlertType>('WARNING');
  const [alertMessage, setAlertMessage] = useState('');

  function openNewTable() {
    const draft = defaultTable();
    if (nextTableTitle) draft.title = nextTableTitle;
    setTableDraft(draft);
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
    const tbl: SectionTable = {
      id: newTableId(),
      title: (tableDraft.title || nextTableTitle || '').trim(),
      headers,
      rows,
      colWidths:
        tableDraft.colWidths && tableDraft.colWidths.length === cols
          ? tableDraft.colWidths
          : equalColWidths(cols),
      variant: tableDraft.variant || 'grid',
    };
    onChange({ ...media, tables: [...media.tables, tbl] });
    setShowTableEditor(false);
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
    onChange({ ...media, tables: [...media.tables, { id: newTableId(), ...draft }] });
  }

  function updateTable(id: string, next: SectionTable) {
    onChange({ ...media, tables: media.tables.map((t) => (t.id === id ? next : t)) });
  }

  function removeTable(id: string) {
    onChange({ ...media, tables: media.tables.filter((t) => t.id !== id) });
  }

  function addTableRow(id: string) {
    onChange({
      ...media,
      tables: media.tables.map((t) => {
        if (t.id !== id) return t;
        const cols = Math.max(t.headers.length, 1);
        const blank = Array.from({ length: cols }, () => '');
        if (t.variant === 'toc' && cols >= 2) blank[cols - 1] = 'X';
        return { ...t, rows: [...t.rows, blank] };
      }),
    });
  }

  function removeTableRow(id: string, rowIdx: number) {
    onChange({
      ...media,
      tables: media.tables.map((t) => {
        if (t.id !== id || t.rows.length <= 1) return t;
        return { ...t, rows: t.rows.filter((_, i) => i !== rowIdx) };
      }),
    });
  }

  function updateTableCell(id: string, ri: number, ci: number, value: string) {
    onChange({
      ...media,
      tables: media.tables.map((t) => {
        if (t.id !== id) return t;
        return {
          ...t,
          rows: t.rows.map((r, i) => (i === ri ? r.map((c, j) => (j === ci ? value : c)) : r)),
        };
      }),
    });
  }

  async function onFileSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !file.type.startsWith('image/')) return;
    try {
      const dataUrl = await compressImageToDataUrl(file);
      const img: SectionImage = {
        id: newImageId(),
        dataUrl,
        caption: 'Untitled',
        widthPercent: DEFAULT_FIGURE_WIDTH_PCT,
      };
      onChange({ ...media, images: [...media.images, img] });
    } catch {
      alert('Could not read image.');
    }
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

  const busy = showTableEditor || showAlertEditor;

  return (
    <div className="mt-2 space-y-2">
      {media.alerts.map((al) => (
        <div key={al.id} className="border border-gray-800 rounded px-2 py-1 text-[11px] flex gap-2">
          <strong>{al.type}</strong>
          <span className="flex-1">{al.message}</span>
          <button type="button" className="text-red-600" onClick={() => onChange({ ...media, alerts: media.alerts.filter((a) => a.id !== al.id) })}>
            Remove
          </button>
        </div>
      ))}

      {media.images.map((img) => (
        <div key={img.id} className="border border-dashed border-gray-300 rounded p-2 text-[11px]">
          <input
            type="text"
            value={img.caption}
            onChange={(e) =>
              onChange({
                ...media,
                images: media.images.map((i) => (i.id === img.id ? { ...i, caption: e.target.value } : i)),
              })
            }
            className="w-full text-xs px-2 py-1 border border-gray-300 rounded mb-1"
          />
          <button type="button" className="text-red-600" onClick={() => onChange({ ...media, images: media.images.filter((i) => i.id !== img.id) })}>
            Remove image
          </button>
        </div>
      ))}

      {media.tables.map((tbl) => {
        const isToc = tbl.variant === 'toc';
        const widths =
          tbl.colWidths && tbl.colWidths.length === tbl.headers.length
            ? tbl.colWidths
            : equalColWidths(tbl.headers.length);
        return (
          <div key={tbl.id} className="border border-gray-300 rounded overflow-hidden">
            <div className="flex items-center gap-2 px-2 py-1.5 bg-gray-100 border-b">
              <input
                type="text"
                value={tbl.title || ''}
                onChange={(e) => updateTable(tbl.id, { ...tbl, title: e.target.value })}
                placeholder={isToc ? 'Optional label' : 'Table title…'}
                className="flex-1 min-w-0 text-[11px] font-semibold bg-transparent border-0 focus:outline-none"
              />
              <button type="button" onClick={() => addTableRow(tbl.id)} className="text-[10px] font-semibold px-2 py-0.5 rounded border border-[#1565A3] text-[#1565A3]">
                + Row
              </button>
              <button type="button" onClick={() => removeTable(tbl.id)} className="text-[10px] px-2 py-0.5 rounded border border-red-200 text-red-600">
                Delete
              </button>
            </div>
            <table className="w-full text-[11px] border-collapse table-fixed">
              <colgroup>
                {widths.map((w, i) => (
                  <col key={i} style={{ width: `${w}%` }} />
                ))}
              </colgroup>
              <thead>
                <tr>
                  {tbl.headers.map((h, i) => (
                    <th key={i} className="text-white font-semibold px-2 py-1.5" style={{ backgroundColor: headerBlue }}>
                      <input
                        type="text"
                        value={h}
                        onChange={(e) => {
                          const headers = tbl.headers.map((x, xi) => (xi === i ? e.target.value : x));
                          updateTable(tbl.id, { ...tbl, headers });
                        }}
                        className="w-full bg-transparent text-white text-center font-semibold focus:outline-none"
                      />
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {tbl.rows.map((row, ri) => (
                  <tr key={ri}>
                    {row.map((cell, ci) => (
                      <td key={ci} className="border border-gray-200 p-0">
                        <input
                          type="text"
                          value={cell}
                          onChange={(e) => updateTableCell(tbl.id, ri, ci, e.target.value)}
                          className="w-full px-2 py-1 text-[11px]"
                        />
                      </td>
                    ))}
                    <td className="border border-gray-200 w-8 text-center">
                      <button type="button" onClick={() => removeTableRow(tbl.id, ri)} className="text-red-500">
                        ×
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      })}

      {showTableEditor && (
        <div className="border border-[#1565A3] rounded p-3 bg-blue-50 space-y-2">
          <div className="text-[11px] font-bold uppercase text-[#1565A3]">New table</div>
          <input
            type="text"
            value={tableDraft.title || ''}
            onChange={(e) => setTableDraft((d) => ({ ...d, title: e.target.value }))}
            placeholder="e.g. Table 1-1"
            className="w-full text-xs px-2 py-1 border border-gray-300 rounded"
          />
          <OmNewTableHeaders
            headers={tableDraft.headers}
            onChange={(headers) => setTableDraft((d) => resizeTableDraft(d, headers))}
          />
          <div className="flex gap-2">
            <button type="button" onClick={saveTable} className="text-[11px] font-semibold px-3 py-1 rounded bg-[#1565A3] text-white">
              Add Table
            </button>
            <button type="button" onClick={() => setShowTableEditor(false)} className="text-[11px] px-3 py-1 rounded border">
              Cancel
            </button>
          </div>
        </div>
      )}

      {showAlertEditor && (
        <div className="border border-gray-800 rounded p-3 bg-gray-50 space-y-2">
          <select value={alertType} onChange={(e) => setAlertType(e.target.value as SafetyAlertType)} className="w-full text-xs font-bold px-2 py-1.5 border rounded">
            {SAFETY_ALERT_TYPES.map((t) => (
              <option key={t} value={t}>{t}</option>
            ))}
          </select>
          <textarea value={alertMessage} onChange={(e) => setAlertMessage(e.target.value)} rows={3} className="w-full text-xs px-2 py-1.5 border rounded" />
          <div className="flex gap-2">
            <button type="button" onClick={saveAlert} className="text-[11px] font-semibold px-3 py-1 rounded bg-mci-charcoal text-white">
              Add Safety Alert
            </button>
            <button type="button" onClick={() => setShowAlertEditor(false)} className="text-[11px] px-3 py-1 rounded border">
              Cancel
            </button>
          </div>
        </div>
      )}

      {!busy && (
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setShowAlertEditor(true)} className="text-[11px] font-semibold px-2.5 py-1 rounded border border-gray-800 bg-white">
            + Add Safety Alert
          </button>
          <button type="button" onClick={() => fileRef.current?.click()} className="text-[11px] font-semibold px-2.5 py-1 rounded border bg-white">
            + Add Image / Figure
          </button>
          <button type="button" onClick={openNewTable} className="text-[11px] font-semibold px-2.5 py-1 rounded border bg-white">
            + Add Table
          </button>
          <button type="button" onClick={addAttachmentIndex} className="text-[11px] font-semibold px-2.5 py-1 rounded border border-[#1565A3] text-[#1565A3] bg-white">
            + Attachment Index (TOC)
          </button>
          {showHmiPlateAdd && onAddHmiPlate ? (
            <button type="button" onClick={onAddHmiPlate} className="text-[11px] font-semibold px-2.5 py-1 rounded border border-[#00468B] text-[#00468B] bg-white">
              + Add HMI Plate
            </button>
          ) : null}
          <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={onFileSelected} />
        </div>
      )}
    </div>
  );
}
