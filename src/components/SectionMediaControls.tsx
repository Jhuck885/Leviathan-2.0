'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  type SectionImage,
  type SectionTable,
  type SectionMedia,
  type SafetyAlertType,
  type SectionSafetyAlert,
  type SectionTextBox,
  FLOWTRONEX_TABLE_BLUE,
  SAFETY_ALERT_TYPES,
  SAFETY_ALERT_DEFS,
  newImageId,
  newTableId,
  newAlertId,
  defaultTable,
  defaultAttachmentIndexTable,
  equalColWidths,
  DEFAULT_FIGURE_WIDTH_PCT,
  compressImageToDataUrl,
  ensureBlockOrder,
  sectionTextBoxes,
  moveMediaBlock,
  syncedRowKinds,
  headerRowCells,
  moveTableRow,
  tableCellAlign,
  addTableColumn,
  dropTableColumn,
  parseCellChoices,
  serializeCell,
} from '@/lib/om-media';
import { OmNewTableHeaders, resizeTableDraft } from './OmNewTableHeaders';
import { OmSafetyAlertRow } from './OmSafetyAlertRow';
import { effectiveAlertLabel } from '@/lib/om-safety';
import { useSafetyLegend } from './om-safety-legend-context';
import { SAFETY_ICON_DATA, SAFETY_ICON_SIZE_PX } from '@/lib/om-safety-icons';
import { OmTableColSliders } from './OmTableColSliders';
import { resolvedColWidths, resolvedTableWidth } from '@/lib/om-table-col-widths';
import { isWrappedBold, toggleWrappedBold, unwrapBold, wrapBoldIf } from '@/lib/om-rich-text';
import { UPLOAD_IMAGE_UNREADABLE, uploadImageDataUrl } from '@/lib/om-image-src';
import { insertSymbolText, OM_SYMBOLS } from '@/lib/om-symbols';

function GrowingCell({
  value,
  onChange,
  className,
  style,
}: {
  value: string;
  onChange: (next: string) => void;
  className: string;
  style?: { textAlign?: 'left' | 'center' | 'right' };
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const bold = isWrappedBold(value);
  const shown = unwrapBold(value);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [shown]);
  return (
    <textarea
      ref={ref}
      rows={1}
      value={shown}
      onChange={(e) => onChange(wrapBoldIf(e.target.value, bold))}
      className={`${className}${bold ? ' font-bold' : ''}`}
      style={{ whiteSpace: 'pre-wrap', overflow: 'hidden', wordBreak: 'break-word', resize: 'none', textAlign: style?.textAlign }}
    />
  );
}

interface Props {
  media: SectionMedia;
  headerBlue?: string;
  onChange: (next: SectionMedia) => void;
  showHmiPlateAdd?: boolean;
  onAddHmiPlate?: () => void;
  nextTableTitle?: string;
  
  tablesOnly?: boolean;
  
  editorOnly?: boolean;
  
  hideTableAdd?: boolean;
  extraButtons?: ReactNode;
  /** Editor for a text box this section places in its block order (shown at that place, with move buttons). */
  renderTextBox?: (box: SectionTextBox) => ReactNode;
}

function normalizeMedia(m: SectionMedia): SectionMedia {
  return {
    ...m,
    images: m.images || [],
    tables: m.tables || [],
    alerts: m.alerts || [],
    pdfs: m.pdfs || [],
    hmiPlates: m.hmiPlates || [],
    ...(Array.isArray(m.blockOrder) ? { blockOrder: m.blockOrder } : {}),
  };
}

function withSyncedOrder(next: SectionMedia): SectionMedia {
  return { ...next, blockOrder: ensureBlockOrder(next) };
}

const moveBtnClass =
  'text-[10px] font-semibold px-1.5 py-0.5 rounded border border-gray-300 bg-white disabled:opacity-40 disabled:cursor-not-allowed';

function blankRow(tbl: SectionTable): string[] {
  const cols = Math.max(tbl.headers.length, 1);
  const blank = Array.from({ length: cols }, () => '');
  if (tbl.variant === 'toc' && cols >= 2) blank[cols - 1] = 'X';
  return blank;
}

export function SectionMediaControls({
  media: rawMedia,
  headerBlue = FLOWTRONEX_TABLE_BLUE,
  onChange,
  showHmiPlateAdd = false,
  onAddHmiPlate,
  nextTableTitle,
  tablesOnly = false,
  editorOnly = false,
  hideTableAdd = false,
  extraButtons,
  renderTextBox,
}: Props) {
  const media = normalizeMedia(rawMedia);
  // Last table cell field the user was in, so the table's Symbol dropdown inserts at its caret.
  const lastCellRef = useRef<{ tableId: string; el: HTMLInputElement | HTMLTextAreaElement } | null>(null);

  function rememberCell(tableId: string, target: EventTarget) {
    const el = target as HTMLInputElement | HTMLTextAreaElement;
    if (el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && el.type === 'text')) {
      lastCellRef.current = { tableId, el };
    }
  }

  function insertCellSymbol(tableId: string, symbol: string) {
    const cell = lastCellRef.current;
    if (!cell || cell.tableId !== tableId || !cell.el.isConnected) return;
    const { el } = cell;
    const next = insertSymbolText(el.value, el.selectionStart ?? el.value.length, el.selectionEnd ?? el.value.length, symbol);
    // Set the value the way typing does, so the field's own onChange saves it.
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value')?.set?.call(el, next.text);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.focus();
    el.setSelectionRange(next.caret, next.caret);
  }
  const fileRef = useRef<HTMLInputElement>(null);
  const [showTableEditor, setShowTableEditor] = useState(false);
  const [tableDraft, setTableDraft] = useState<Omit<SectionTable, 'id'>>(defaultTable);
  const [showAlertEditor, setShowAlertEditor] = useState(false);
  const [alertType, setAlertType] = useState<SafetyAlertType>('WARNING');
  const [alertMessage, setAlertMessage] = useState('');
  const safetyLegend = useSafetyLegend();

  const blockOrder = ensureBlockOrder(media);

  function emit(next: SectionMedia) {
    onChange(withSyncedOrder(next));
  }

  function moveBlock(index: number, dir: -1 | 1) {
    onChange({ ...media, blockOrder: moveMediaBlock(blockOrder, index, dir) });
  }

  function MoveButtons({ index }: { index: number }) {
    return (
      <span className="inline-flex items-center gap-0.5 shrink-0">
        <button
          type="button"
          title="Move up"
          disabled={index <= 0}
          onClick={() => moveBlock(index, -1)}
          className={moveBtnClass}
        >
          ↑
        </button>
        <button
          type="button"
          title="Move down"
          disabled={index >= blockOrder.length - 1}
          onClick={() => moveBlock(index, 1)}
          className={moveBtnClass}
        >
          ↓
        </button>
      </span>
    );
  }

  function openNewTable(kind: 'grid' | 'info' = tablesOnly ? 'info' : 'grid') {
    const draft = defaultTable();
    draft.variant = kind;
    if (kind === 'grid' && !tablesOnly && nextTableTitle) draft.title = nextTableTitle;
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
      title: tableDraft.variant === 'info' ? (tableDraft.title || '').trim() : (tableDraft.title || nextTableTitle || '').trim(),
      headers,
      rows,
      colWidths:
        tableDraft.colWidths && tableDraft.colWidths.length === cols
          ? tableDraft.colWidths
          : equalColWidths(cols),
      variant: tableDraft.variant || 'grid',
      widthPct: tableDraft.widthPct,
    };
    emit({ ...media, tables: [...media.tables, tbl] });
    setShowTableEditor(false);
  }

  function addAttachmentIndex() {
    const existing = media.tables.find((t) => t.variant === 'toc');
    if (existing) {
      emit({
        ...media,
        tables: media.tables.map((t) =>
          t.id === existing.id ? { ...t, rows: [...t.rows, blankRow(t)] } : t
        ),
      });
      return;
    }
    const draft = defaultAttachmentIndexTable('');
    emit({ ...media, tables: [...media.tables, { id: newTableId(), ...draft }] });
  }

  function updateTable(id: string, next: SectionTable) {
    emit({ ...media, tables: media.tables.map((t) => (t.id === id ? next : t)) });
  }

  function removeTable(id: string) {
    emit({ ...media, tables: media.tables.filter((t) => t.id !== id) });
  }

  function addTableRow(id: string) {
    emit({
      ...media,
      tables: media.tables.map((t) => {
        if (t.id !== id) return t;
        return {
          ...t,
          rows: [...t.rows, blankRow(t)],
          rowKinds: [...syncedRowKinds(t), 'data'],
        };
      }),
    });
  }

  function addTableTitle(id: string) {
    emit({
      ...media,
      tables: media.tables.map((t) => {
        if (t.id !== id) return t;
        return {
          ...t,
          rows: [...t.rows, headerRowCells(t.headers.length, '')],
          rowKinds: [...syncedRowKinds(t), 'title'],
        };
      }),
    });
  }

  function dropTableCount(id: string) {
    emit({
      ...media,
      tables: media.tables.map((t) => (t.id === id ? { ...t, variant: 'info', title: '' } : t)),
    });
  }

  function addTableHeader(id: string) {
    emit({
      ...media,
      tables: media.tables.map((t) => {
        if (t.id !== id) return t;
        return {
          ...t,
          rows: [...t.rows, headerRowCells(t.headers.length, '')],
          rowKinds: [...syncedRowKinds(t), 'header'],
        };
      }),
    });
  }

  function removeTableRow(id: string, rowIdx: number) {
    emit({
      ...media,
      tables: media.tables.map((t) => {
        if (t.id !== id) return t;
        const nextRows = t.rows.filter((_, i) => i !== rowIdx);
        const nextKinds = syncedRowKinds(t).filter((_, i) => i !== rowIdx);
        const nextAlign = (t.cellAlign || []).filter((_, i) => i !== rowIdx);
        if (!nextRows.length) {
          return { ...t, rows: [blankRow(t)], rowKinds: ['data'], cellAlign: [] };
        }
        return { ...t, rows: nextRows, rowKinds: nextKinds, cellAlign: nextAlign };
      }),
    });
  }

  function liftBanner(id: string, above: boolean) {
    emit({
      ...media,
      tables: media.tables.map((t) => (t.id === id ? { ...t, bannerAbove: above } : t)),
    });
  }

  function shiftTableRow(id: string, rowIdx: number, dir: -1 | 1) {
    emit({
      ...media,
      tables: media.tables.map((t) => (t.id === id ? moveTableRow(t, rowIdx, dir) : t)),
    });
  }

  function updateTableCell(id: string, ri: number, ci: number, value: string) {
    emit({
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

  function setRowAlign(id: string, ri: number, align: 'left' | 'center') {
    emit({
      ...media,
      tables: media.tables.map((t) => {
        if (t.id !== id) return t;
        const grid = t.rows.map((row, r) => row.map((_, c) => (r === ri ? align : tableCellAlign(t, r, c))));
        const used = grid.some((row) => row.some((a) => a !== 'left'));
        return { ...t, cellAlign: used ? grid : undefined };
      }),
    });
  }

  function setCellAlign(id: string, ri: number, ci: number, align: 'left' | 'center' | 'right') {
    emit({
      ...media,
      tables: media.tables.map((t) => {
        if (t.id !== id) return t;
        const grid = t.rows.map((row, r) =>
          row.map((_, c) => tableCellAlign(t, r, c))
        );
        if (!grid[ri]) return t;
        grid[ri][ci] = align;
        const used = grid.some((row) => row.some((a) => a !== 'left'));
        return { ...t, cellAlign: used ? grid : undefined };
      }),
    });
  }

  function updateHeaderLabel(id: string, ri: number, value: string) {
    emit({
      ...media,
      tables: media.tables.map((t) => {
        if (t.id !== id) return t;
        return {
          ...t,
          rows: t.rows.map((r, i) => {
            if (i !== ri) return r;
            const next = r.slice();
            if (!next.length) next.push(value);
            else next[0] = value;
            return next;
          }),
        };
      }),
    });
  }

  async function onFileSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !file.type.startsWith('image/')) return;
    try {
      const dataUrl = await uploadImageDataUrl(await compressImageToDataUrl(file));
      if (!dataUrl) {
        alert(UPLOAD_IMAGE_UNREADABLE);
        return;
      }
      const img: SectionImage = {
        id: newImageId(),
        dataUrl,
        caption: 'Untitled',
        widthPercent: DEFAULT_FIGURE_WIDTH_PCT,
      };
      emit({ ...media, images: [...media.images, img] });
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
    emit({ ...media, alerts: [...media.alerts, alert] });
    setShowAlertEditor(false);
    setAlertMessage('');
  }

  const busy = showTableEditor || showAlertEditor;

  function renderAlert(al: SectionSafetyAlert, index: number) {
    return (
      <OmSafetyAlertRow
        key={al.id}
        alert={al}
        leading={<MoveButtons index={index} />}
        onChange={(patch) =>
          emit({
            ...media,
            alerts: media.alerts.map((a) => (a.id === al.id ? { ...a, ...patch } : a)),
          })
        }
        onRemove={() => emit({ ...media, alerts: media.alerts.filter((a) => a.id !== al.id) })}
      />
    );
  }

  function renderImage(img: SectionImage, index: number) {
    return (
      <div key={img.id} className="border border-dashed border-gray-300 rounded p-2 text-[11px]">
        <div className="flex items-center gap-2 mb-1">
          <MoveButtons index={index} />
          <span className="text-[10px] font-semibold text-gray-500 uppercase">Image</span>
        </div>
        <input
          type="text"
          value={img.caption}
          onChange={(e) =>
            emit({
              ...media,
              images: media.images.map((i) => (i.id === img.id ? { ...i, caption: e.target.value } : i)),
            })
          }
          className="w-full text-xs px-2 py-1 border border-gray-300 rounded mb-1"
        />
        <button
          type="button"
          className="text-red-600"
          onClick={() => emit({ ...media, images: media.images.filter((i) => i.id !== img.id) })}
        >
          Remove image
        </button>
      </div>
    );
  }

  function renderTable(tbl: SectionTable, index: number) {
    const isToc = tbl.variant === 'toc';
    const widths = resolvedColWidths(tbl.headers, tbl.colWidths);
    const kinds = syncedRowKinds(tbl);
    const colCount = Math.max(tbl.headers.length, 1);
    const lift = Boolean(tbl.bannerAbove && (kinds[0] === 'header' || kinds[0] === 'title'));
    return (
      <div key={tbl.id} className="border border-gray-300 rounded overflow-x-auto">
        <div className="flex items-center gap-2 px-2 py-1.5 bg-gray-100 border-b">
          <MoveButtons index={index} />
          <input
            type="text"
            value={tbl.title || ''}
            onChange={(e) => updateTable(tbl.id, { ...tbl, title: e.target.value })}
            placeholder={
              tbl.variant === 'info' || tablesOnly
                ? 'Title (not numbered)'
                : isToc
                  ? 'Optional label'
                  : 'Table title…'
            }
            className="flex-1 min-w-0 text-[11px] font-semibold bg-transparent border-0 focus:outline-none"
          />
          <button
            type="button"
            onClick={() => addTableRow(tbl.id)}
            className="text-[10px] font-semibold px-2 py-0.5 rounded border border-[#1565A3] text-[#1565A3]"
          >
            + Row
          </button>
          {!isToc ? (
            <button
              type="button"
              onClick={() => updateTable(tbl.id, addTableColumn(tbl))}
              className="text-[10px] font-semibold px-2 py-0.5 rounded border border-[#1565A3] text-[#1565A3]"
            >
              + Column
            </button>
          ) : null}
          {!isToc && tbl.variant !== 'info' ? (
            <button
              type="button"
              onClick={() => addTableHeader(tbl.id)}
              className="text-[10px] font-semibold px-2 py-0.5 rounded border border-[#1565A3] text-[#1565A3]"
              title="Insert a procedure header you can move between steps"
            >
              + Header
            </button>
          ) : null}
          {!isToc ? (
            <button
              type="button"
              onClick={() => addTableTitle(tbl.id)}
              className="text-[10px] font-semibold px-2 py-0.5 rounded border border-[#1565A3] text-[#1565A3]"
              title="Merged row, centered, for a title inside the table"
            >
              + Title row
            </button>
          ) : null}
          {!isToc && tbl.variant !== 'info' ? (
            <button
              type="button"
              onClick={() => dropTableCount(tbl.id)}
              className="text-[10px] font-semibold px-2 py-0.5 rounded border border-gray-300 text-gray-700"
              title="Stop numbering this table and clear its title"
            >
              Remove count
            </button>
          ) : null}
          <select
            defaultValue=""
            aria-label="Symbol"
            title="Insert a symbol at the cursor in the last table cell you clicked"
            onChange={(e) => {
              const picked = e.currentTarget.value;
              e.currentTarget.value = '';
              if (picked) insertCellSymbol(tbl.id, picked);
            }}
            className="text-[10px] h-6 px-1 rounded border border-gray-300 bg-white text-gray-800"
          >
            <option value="">Symbol</option>
            {OM_SYMBOLS.map((s) => (
              <option key={s.name} value={s.value}>
                {s.name} {s.value}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => removeTable(tbl.id)}
            className="text-[10px] px-2 py-0.5 rounded border border-red-200 text-red-600"
          >
            Delete table
          </button>
        </div>
        <OmTableColSliders
          headers={tbl.headers}
          colWidths={widths}
          tableWidth={tbl.widthPct}
          onChange={(colWidths) => updateTable(tbl.id, { ...tbl, colWidths })}
          onTableWidth={(widthPct) => updateTable(tbl.id, { ...tbl, widthPct })}
          onRemoveColumn={isToc || tbl.headers.length <= 1 ? undefined : (i) => updateTable(tbl.id, dropTableColumn(tbl, i))}
        />
        <div className="flex justify-center bg-white">
        <table
          onFocus={(e) => rememberCell(tbl.id, e.target)}
          className="text-[11px] border-collapse"
          style={{ tableLayout: 'fixed', width: `${resolvedTableWidth(tbl.widthPct)}%` }}
        >
          <colgroup>
            {widths.map((w, i) => (
              <col key={i} style={{ width: `${w}%` }} />
            ))}
            <col style={{ width: 96 }} />
          </colgroup>
          {(tbl.variant === 'info' && !lift) ? null : (
          <thead>
            {lift ? (
              <tr>
                <td
                  colSpan={colCount}
                  className="p-0"
                  style={{ backgroundColor: kinds[0] === 'title' ? '#fff' : headerBlue }}
                >
                  <input
                    type="text"
                    value={unwrapBold((tbl.rows[0] || [])[0] || '')}
                    onChange={(e) =>
                      updateHeaderLabel(
                        tbl.id,
                        0,
                        wrapBoldIf(e.target.value, isWrappedBold((tbl.rows[0] || [])[0] || ''))
                      )
                    }
                    placeholder={kinds[0] === 'title' ? 'Centered title…' : 'Procedure name…'}
                    className={`w-full text-center px-2 py-1.5 focus:outline-none ${
                      kinds[0] === 'title' ? 'text-gray-900 bg-white' : 'bg-transparent text-white'
                    }`}
                  />
                </td>
                <td
                  className="text-center align-middle w-[96px] px-1"
                  style={{ backgroundColor: kinds[0] === 'title' ? '#fff' : headerBlue }}
                >
                  <span className="inline-flex items-center justify-center gap-0.5">
                    <button type="button" disabled className="text-white text-[10px] font-semibold px-1 opacity-40">↑</button>
                    <button
                      type="button"
                      title="Move header down"
                      onClick={() => liftBanner(tbl.id, false)}
                      className="text-white text-[10px] font-semibold px-1"
                    >
                      ↓
                    </button>
                    <button
                      type="button"
                      onClick={() => removeTableRow(tbl.id, 0)}
                      className="text-[10px] font-semibold text-white px-1"
                      title="Delete this header"
                    >
                      Del
                    </button>
                  </span>
                </td>
              </tr>
            ) : null}
            {tbl.variant === 'info' ? null : (
            <tr>
              {tbl.headers.map((h, i) => (
                <th
                  key={i}
                  className="text-white font-semibold px-2 py-1.5"
                  style={{ backgroundColor: headerBlue }}
                >
                  <input
                    type="text"
                    value={unwrapBold(h)}
                    onChange={(e) => {
                      const headers = tbl.headers.map((x, xi) => (xi === i ? wrapBoldIf(e.target.value, isWrappedBold(h)) : x));
                      updateTable(tbl.id, { ...tbl, headers });
                    }}
                    className={`w-full bg-transparent text-white text-center focus:outline-none ${isWrappedBold(h) ? 'font-bold' : 'font-semibold'}`}
                  />
                  <span className="mt-1 inline-flex gap-1">
                    <button
                      type="button"
                      title="Bold"
                      onClick={() => {
                        const headers = tbl.headers.map((x, xi) => (xi === i ? toggleWrappedBold(h) : x));
                        updateTable(tbl.id, { ...tbl, headers });
                      }}
                      className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${isWrappedBold(h) ? 'bg-[#1565A3] text-white' : 'bg-white text-gray-800'}`}
                    >
                      B
                    </button>
                    {!isToc && tbl.headers.length > 1 ? (
                      <button
                        type="button"
                        title="Remove column"
                        onClick={() => updateTable(tbl.id, dropTableColumn(tbl, i))}
                        className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-white text-red-600"
                      >
                        Remove
                      </button>
                    ) : null}
                  </span>
                </th>
              ))}
              <th
                className="text-white text-[10px] font-semibold px-1 py-1.5 w-[96px]"
                style={{ backgroundColor: headerBlue }}
              >
                {' '}
              </th>
            </tr>
            )}
          </thead>
          )}
          <tbody>
            {tbl.rows.map((row, ri) => {
              if (lift && ri === 0) return null;
              if (kinds[ri] === 'header' || kinds[ri] === 'title') {
                const titleRow = kinds[ri] === 'title';
                return (
                  <tr key={ri}>
                    <td
                      colSpan={colCount}
                      className="p-0"
                      style={{ backgroundColor: titleRow ? '#fff' : headerBlue }}
                    >
                      <input
                        type="text"
                        value={unwrapBold(row[0] || '')}
                        onChange={(e) => updateHeaderLabel(tbl.id, ri, wrapBoldIf(e.target.value, isWrappedBold(row[0] || '')))}
                        placeholder={titleRow ? 'Centered title…' : 'Procedure name…'}
                        className={`w-full text-center px-2 py-1.5 focus:outline-none ${
                          isWrappedBold(row[0] || '') ? 'font-bold' : 'font-semibold'
                        } ${titleRow ? 'text-gray-900 bg-white' : 'bg-transparent text-white'}`}
                      />
                      <button
                        type="button"
                        title="Bold"
                        onClick={() => updateHeaderLabel(tbl.id, ri, toggleWrappedBold(row[0] || ''))}
                        className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                          isWrappedBold(row[0] || '') ? 'bg-[#1565A3] text-white' : 'bg-white text-gray-800'
                        }`}
                      >
                        B
                      </button>
                    </td>
                    <td
                      className="text-center align-middle w-[96px] px-1"
                      style={{ backgroundColor: titleRow ? '#fff' : headerBlue }}
                    >
                      <span className="inline-flex items-center justify-center gap-0.5">
                        <button
                          type="button"
                          title="Move header up"
                          disabled={ri > 0 ? false : !(kinds[ri] === 'header' || kinds[ri] === 'title') || !!tbl.bannerAbove}
                          onClick={() => {
                            if (ri === 0 && (kinds[ri] === 'header' || kinds[ri] === 'title') && !tbl.bannerAbove) {
                              liftBanner(tbl.id, true);
                              return;
                            }
                            shiftTableRow(tbl.id, ri, -1);
                          }}
                          className={`${titleRow ? 'text-gray-700' : 'text-white'} text-[10px] font-semibold px-1 disabled:opacity-40`}
                        >
                          ↑
                        </button>
                        <button
                          type="button"
                          title="Move header down"
                          disabled={ri >= tbl.rows.length - 1 && !(ri === 0 && tbl.bannerAbove)}
                          onClick={() => {
                            if (ri === 0 && tbl.bannerAbove && (kinds[0] === 'header' || kinds[0] === 'title')) {
                              liftBanner(tbl.id, false);
                              return;
                            }
                            shiftTableRow(tbl.id, ri, 1);
                          }}
                          className={`${titleRow ? 'text-gray-700' : 'text-white'} text-[10px] font-semibold px-1 disabled:opacity-40`}
                        >
                          ↓
                        </button>
                        <button
                          type="button"
                          onClick={() => removeTableRow(tbl.id, ri)}
                          className="text-[10px] font-semibold text-red-100 px-1"
                          title="Delete this header"
                        >
                          Del
                        </button>
                      </span>
                    </td>
                  </tr>
                );
              }
              return (
                <tr key={ri}>
                  {row.map((cell, ci) => {
                    const align = tableCellAlign(tbl, ri, ci);
                    const parsed = parseCellChoices(cell);
                    function writeCell(rest: string, choices: typeof parsed.choices) {
                      updateTableCell(tbl.id, ri, ci, serializeCell(rest, choices));
                    }
                    return (
                    <td key={ci} className="border border-gray-200 p-0 align-top">
                      {(parsed.rest.trim() || !parsed.choices.length) && (
                        <GrowingCell
                          value={parsed.rest}
                          onChange={(next) => writeCell(next, parsed.choices)}
                          className="w-full px-2 py-1 text-[11px] block"
                          style={{ textAlign: align }}
                        />
                      )}
                      {parsed.choices.map((choice, n) => (
                        <span key={n} className="flex items-center gap-1 px-1 py-0.5">
                          <input
                            type="checkbox"
                            checked={choice.on}
                            onChange={(e) =>
                              writeCell(
                                parsed.rest,
                                parsed.choices.map((item, i) => (i === n ? { ...item, on: e.target.checked } : item))
                              )
                            }
                          />
                          <input
                            value={choice.label}
                            onChange={(e) =>
                              writeCell(
                                parsed.rest,
                                parsed.choices.map((item, i) => (i === n ? { ...item, label: e.target.value } : item))
                              )
                            }
                            placeholder="Choice"
                            className="flex-1 min-w-0 text-[11px] px-1 py-0.5 border border-gray-200"
                          />
                          <button
                            type="button"
                            title="Remove choice"
                            onClick={() =>
                              writeCell(
                                parsed.rest,
                                parsed.choices.filter((_, i) => i !== n)
                              )
                            }
                            className="text-[10px] text-red-500 px-1"
                          >
                            ×
                          </button>
                        </span>
                      ))}
                      <span className="flex justify-end gap-0.5 px-1 pb-0.5">
                        <button
                          type="button"
                          title="Add a checkbox"
                          onClick={() => writeCell(parsed.rest, [...parsed.choices, { on: false, label: '' }])}
                          className="text-[9px] font-semibold px-1 rounded border bg-white text-gray-600 border-gray-200"
                        >
                          + Choice
                        </button>
                        <button
                          type="button"
                          title="Bold"
                          onClick={() => writeCell(toggleWrappedBold(parsed.rest), parsed.choices)}
                          className={`text-[9px] font-bold px-1 rounded border ${
                            isWrappedBold(parsed.rest)
                              ? 'bg-[#1565A3] text-white border-[#1565A3]'
                              : 'bg-white text-gray-700 border-gray-200'
                          }`}
                        >
                          B
                        </button>
                        {(['left', 'center', 'right'] as const).map((a) => (
                          <button
                            key={a}
                            type="button"
                            title={a === 'left' ? 'Left' : a === 'center' ? 'Center' : 'Right'}
                            onClick={() => setCellAlign(tbl.id, ri, ci, a)}
                            className={`text-[9px] font-semibold px-1 rounded border ${
                              align === a
                                ? 'bg-[#1565A3] text-white border-[#1565A3]'
                                : 'bg-white text-gray-500 border-gray-200'
                            }`}
                          >
                            {a === 'left' ? 'L' : a === 'center' ? 'C' : 'R'}
                          </button>
                        ))}
                      </span>
                    </td>
                    );
                  })}
                  <td className="border border-gray-200 text-center align-middle w-[96px]">
                    <span className="inline-flex items-center justify-center gap-0.5">
                      <button
                        type="button"
                        title="Move row up"
                        disabled={ri <= 0}
                        onClick={() => shiftTableRow(tbl.id, ri, -1)}
                        className="text-[10px] font-semibold text-gray-600 px-1 disabled:opacity-30"
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        title="Move row down"
                        disabled={ri >= tbl.rows.length - 1}
                        onClick={() => shiftTableRow(tbl.id, ri, 1)}
                        className="text-[10px] font-semibold text-gray-600 px-1 disabled:opacity-30"
                      >
                        ↓
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const centered = row.every((_, ci) => tableCellAlign(tbl, ri, ci) === 'center');
                          setRowAlign(tbl.id, ri, centered ? 'left' : 'center');
                        }}
                        className={`text-[10px] font-semibold px-1 ${
                          row.every((_, ci) => tableCellAlign(tbl, ri, ci) === 'center')
                            ? 'text-[#1565A3]'
                            : 'text-gray-500'
                        }`}
                        title="Center this row"
                      >
                        Center
                      </button>
                      <button
                        type="button"
                        onClick={() => removeTableRow(tbl.id, ri)}
                        className="text-[10px] font-semibold text-red-600 px-1"
                        title="Delete this row"
                      >
                        Del
                      </button>
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        </div>
      </div>
    );
  }

  return (
    <div className="mt-2 space-y-2">
      {blockOrder.map((ref, index) => {
        if (ref.kind === 'alert') {
          const al = media.alerts.find((a) => a.id === ref.id);
          return al ? renderAlert(al, index) : null;
        }
        if (ref.kind === 'image') {
          const img = media.images.find((i) => i.id === ref.id);
          return img ? renderImage(img, index) : null;
        }
        if (ref.kind === 'box') {
          const box = sectionTextBoxes(media).find((b) => b.id === ref.id);
          if (!box) return null;
          return (
            <div key={`box-${box.id}`} className="flex items-start gap-1.5" data-testid="ordered-text-box">
              <MoveButtons index={index} />
              <div className="flex-1 min-w-0">
                {renderTextBox ? (
                  renderTextBox(box)
                ) : (
                  <div className="text-[11px] text-gray-600 border border-dashed border-gray-300 rounded px-2 py-1 truncate">
                    Text box: {box.content || '(empty)'}
                  </div>
                )}
              </div>
            </div>
          );
        }
        const tbl = media.tables.find((t) => t.id === ref.id);
        return tbl ? renderTable(tbl, index) : null;
      })}

      {showTableEditor && (
        <div className="border border-[#1565A3] rounded p-3 bg-blue-50 space-y-2">
          <div className="text-[11px] font-bold uppercase text-[#1565A3]">
            {tableDraft.variant === 'info' ? 'New info table' : 'New data table'}
          </div>
          <input
            type="text"
            value={tableDraft.title || ''}
            onChange={(e) => setTableDraft((d) => ({ ...d, title: e.target.value }))}
            placeholder={tableDraft.variant === 'info' ? 'Optional title' : 'e.g. Table 1-1'}
            className="w-full text-xs px-2 py-1 border border-gray-300 rounded"
          />
          <OmNewTableHeaders
            headers={tableDraft.headers}
            onChange={(headers) => setTableDraft((d) => resizeTableDraft(d, headers))}
          />
          <OmTableColSliders
            headers={tableDraft.headers}
            colWidths={tableDraft.colWidths}
            tableWidth={tableDraft.widthPct}
            onChange={(colWidths) => setTableDraft((d) => ({ ...d, colWidths }))}
            onTableWidth={(widthPct) => setTableDraft((d) => ({ ...d, widthPct }))}
          />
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
              className="text-[11px] px-3 py-1 rounded border"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {showAlertEditor && (
        <div className="border border-gray-800 rounded p-3 bg-gray-50 space-y-2">
          <div className="grid grid-cols-1 gap-1">
            {SAFETY_ALERT_TYPES.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setAlertType(t)}
                className={`flex items-center gap-2 text-left text-xs font-bold px-2 py-1.5 border rounded bg-white ${
                  alertType === t ? 'border-[#1565A3] ring-1 ring-[#1565A3]' : 'border-gray-300'
                }`}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={SAFETY_ICON_DATA[t]}
                  alt=""
                  width={SAFETY_ICON_SIZE_PX}
                  height={SAFETY_ICON_SIZE_PX}
                  style={{ width: SAFETY_ICON_SIZE_PX, height: SAFETY_ICON_SIZE_PX }}
                />
                {effectiveAlertLabel(t, safetyLegend)}
              </button>
            ))}
          </div>
          <textarea
            value={alertMessage}
            onChange={(e) => setAlertMessage(e.target.value)}
            rows={3}
            className="w-full text-xs px-2 py-1.5 border rounded"
          />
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
              className="text-[11px] px-3 py-1 rounded border"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {!busy && !editorOnly && (
        <div className="flex flex-wrap gap-2">
          {tablesOnly ? (
            <button
              type="button"
              onClick={() => openNewTable('info')}
              className="text-[11px] font-semibold px-2.5 py-1 rounded border bg-white"
            >
              + Add Table
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setShowAlertEditor(true)}
                className="text-[11px] font-semibold px-2.5 py-1 rounded border border-gray-800 bg-white"
              >
                + Add Safety Alert
              </button>
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="text-[11px] font-semibold px-2.5 py-1 rounded border bg-white"
              >
                + Add Image / Figure
              </button>
              {hideTableAdd ? null : (
                <>
              <button
                type="button"
                onClick={() => openNewTable('grid')}
                className="text-[11px] font-semibold px-2.5 py-1 rounded border bg-white"
              >
                + Data Table
              </button>
              <button
                type="button"
                onClick={() => openNewTable('info')}
                className="text-[11px] font-semibold px-2.5 py-1 rounded border bg-white"
              >
                + Info Table
              </button>
              <button
                type="button"
                onClick={addAttachmentIndex}
                className="text-[11px] font-semibold px-2.5 py-1 rounded border border-[#1565A3] text-[#1565A3] bg-white"
              >
                + Attachment Index (TOC)
              </button>
                </>
              )}
              {showHmiPlateAdd && onAddHmiPlate ? (
                <button
                  type="button"
                  onClick={onAddHmiPlate}
                  className="text-[11px] font-semibold px-2.5 py-1 rounded border border-[#00468B] text-[#00468B] bg-white"
                >
                  + Add HMI Plate
                </button>
              ) : null}
              <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={onFileSelected} />
            </>
          )}
          {extraButtons}
        </div>
      )}
    </div>
  );
}
