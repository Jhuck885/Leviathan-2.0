'use client';

import { useRef, useState } from 'react';
import {
  type SectionImage,
  type SectionTable,
  type SectionMedia,
  FLOWTRONEX_TABLE_BLUE,
  newImageId,
  newTableId,
  defaultTable,
} from '@/lib/om-media';

interface Props {
  media: SectionMedia;
  headerBlue?: string;
  onChange: (next: SectionMedia) => void;
  /** Preview figure numbers for images already in this section (optional display) */
  figureStartHint?: number;
}

export function SectionMediaControls({ media, headerBlue = FLOWTRONEX_TABLE_BLUE, onChange }: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [captionDraft, setCaptionDraft] = useState('');
  const [pendingFile, setPendingFile] = useState<string | null>(null);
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
    const reader = new FileReader();
    reader.onload = () => {
      setPendingFile(String(reader.result || ''));
      setCaptionDraft('');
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
    };
    onChange({ ...media, images: [...media.images, img] });
    setPendingFile(null);
    setCaptionDraft('');
  }

  function removeImage(id: string) {
    onChange({ ...media, images: media.images.filter((i) => i.id !== id) });
  }

  function updateImageCaption(id: string, caption: string) {
    onChange({
      ...media,
      images: media.images.map((i) => (i.id === id ? { ...i, caption } : i)),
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
    const tbl: SectionTable = {
      id: newTableId(),
      title: (tableDraft.title || '').trim(),
      headers,
      rows,
    };
    onChange({ ...media, tables: [...media.tables, tbl] });
    setShowTableEditor(false);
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
      {/* Existing images */}
      {media.images.map((img, idx) => (
        <div key={img.id} className="border border-dashed border-gray-300 rounded p-2 bg-gray-50">
          <div className="flex items-start gap-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={img.dataUrl} alt={img.caption} className="h-20 w-auto max-w-[140px] object-contain border border-gray-200 bg-white" />
            <div className="flex-1 min-w-0">
              <div className="text-[10px] font-bold uppercase text-gray-400 mb-1">Figure caption</div>
              <input
                type="text"
                value={img.caption}
                onChange={(e) => updateImageCaption(img.id, e.target.value)}
                placeholder="e.g. Personal Protective Equipment"
                className="w-full text-xs px-2 py-1 border border-gray-300 rounded"
              />
              <p className="text-[10px] text-gray-500 mt-1">
                Renders as <span className="font-mono">Figure – {idx + 1}</span> (final number assigned in document order)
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
        </div>
      ))}

      {/* Pending image */}
      {pendingFile && (
        <div className="border border-[#1565A3] rounded p-2 bg-blue-50 space-y-2">
          <div className="flex gap-2 items-start">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={pendingFile} alt="Pending" className="h-20 w-auto max-w-[140px] object-contain bg-white border" />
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
          <div className="flex gap-2">
            <button type="button" onClick={confirmImage} className="text-[11px] font-semibold px-3 py-1 rounded bg-[#1565A3] text-white">
              Add Figure
            </button>
            <button
              type="button"
              onClick={() => {
                setPendingFile(null);
                setCaptionDraft('');
              }}
              className="text-[11px] px-3 py-1 rounded border border-gray-300 text-gray-600"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Existing tables */}
      {media.tables.map((tbl) => (
        <div key={tbl.id} className="border border-gray-300 rounded overflow-hidden">
          <div className="flex items-center justify-between px-2 py-1.5 bg-gray-100 border-b border-gray-200">
            <span className="text-[11px] font-semibold text-gray-700">{tbl.title || 'Table'}</span>
            <div className="flex gap-1">
              <button
                type="button"
                onClick={() => addTableRow(tbl.id)}
                className="text-[10px] px-2 py-0.5 rounded border border-gray-300 bg-white"
              >
                + Row
              </button>
              <button
                type="button"
                onClick={() => removeTable(tbl.id)}
                className="text-[10px] px-2 py-0.5 rounded border border-red-200 text-red-600 bg-white"
              >
                Delete Table
              </button>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-[11px] border-collapse">
              <thead>
                <tr>
                  {tbl.headers.map((h, i) => (
                    <th
                      key={i}
                      className="text-white font-semibold px-2 py-1.5 text-left border border-white/20"
                      style={{ backgroundColor: headerBlue }}
                    >
                      {h}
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
                          onChange={(e) => updateTableCell(tbl.id, ri, ci, e.target.value)}
                          className="w-full px-2 py-1 text-[11px] bg-transparent focus:outline-none focus:bg-yellow-50"
                        />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ))}

      {/* New table editor */}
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
                setTableDraft((d) => ({
                  ...d,
                  headers: headers.length ? headers : ['Column 1'],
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
            <table className="w-full text-[11px] border-collapse">
              <thead>
                <tr>
                  {tableDraft.headers.map((h, i) => (
                    <th
                      key={i}
                      className="text-white font-semibold px-2 py-1.5 text-left"
                      style={{ backgroundColor: headerBlue }}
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
                          className="w-full px-2 py-1 text-[11px] bg-white"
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

      {/* Actions */}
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
