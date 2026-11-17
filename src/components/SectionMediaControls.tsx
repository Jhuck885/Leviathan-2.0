'use client';

import { Fragment, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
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
  defaultImageTable,
  defaultAttachmentIndexTable,
  equalColWidths,
  appendTableRow,
  removeTableRowAt,
  setTableCellImage,
  tableCellImage,
  isImageColumn,
  CELL_IMAGE_MAX_HEIGHT,
  DEFAULT_FIGURE_WIDTH_PCT,
  compressImageToDataUrl,
  ensureBlockOrder,
  joinAfterImagesForOrder,
  sectionTextBoxes,
  moveMediaBlock,
  syncedRowKinds,
  withTableOptions,
  moveTableRow,
  tableCellAlign,
  alignTableColumn,
  setTableCellAlign,
  addTableColumn,
  dropTableColumn,
  parseCellChoices,
  serializeCell,
  parseCellBody,
  serializeCellBody,
  serializeCellAlert,
  mapCellBodyText,
  isTableLocked,
  withTableLocked,
  withStartOnNewPage,
} from '@/lib/om-media';
import { syncedRowPdfIds } from '@/lib/om-attach-index';
import { OmNewTableHeaders, resizeTableDraft } from './OmNewTableHeaders';
import { SectionFigureCards } from './SectionFigureCards';
import { OmSafetyAlertRow } from './OmSafetyAlertRow';
import { OmCellSafetyAlert } from './OmCellSafetyAlert';
import { effectiveAlertLabel } from '@/lib/om-safety';
import { useSafetyLegend, useSetSafetyLegend } from './om-safety-legend-context';
import { SafetyLegendEditor } from './SafetyLegendEditor';
import { SafetyLegendPreview } from './SafetyLegendPreview';
import { SAFETY_ICON_DATA, SAFETY_ICON_SIZE_PX } from '@/lib/om-safety-icons';
import { OmTableColSliders, columnMenuLabel } from './OmTableColSliders';
import { TableMenu, type TableMenuItem } from './TableMenu';
import { OmPageBreakMarker } from './OmPageBreakMarker';
import { FormatMenu, type FormatAction } from './FormatMenu';
import { canMergeDown, mergeDown, tableMergeLayout, unmergeCell } from '@/lib/om-table-merge';
import { resolvedColWidths, resolvedTableWidth } from '@/lib/om-table-col-widths';
import {
  fieldScriptAt,
  isWrappedBold,
  isWrappedUnderline,
  scriptForKey,
  toggleFieldScript,
  fieldAllStyled,
  fieldHasText,
  toggleFieldStyle,
  toggleWholeFieldStyle,
  unwrapBold,
  unwrapUnderline,
  wrapBoldIf,
  wrapUnderlineIf,
  type RichScript,
} from '@/lib/om-rich-text';
import { typeIntoField } from './OmScriptButtons';
import { IMAGE_UNAVAILABLE_TEXT, safeImageSrc, UPLOAD_IMAGE_UNREADABLE, uploadImageDataUrl } from '@/lib/om-image-src';
import { insertSymbolText } from '@/lib/om-symbols';
import { renderPageTableHtml, renderSectionTableHtml } from '@/lib/om-preview-media';
import { useTablePrintContext } from './om-table-print-context';
import { OmRichCell } from './OmRichCell';
import { richCellHandle } from '@/lib/om-cell-rich';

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
  const underline = isWrappedUnderline(value);
  // The plain field (text the rich editor would not read back exactly) shows the text without its
  // whole-cell wraps, drawn by its class; an edit puts them back as they were. The rich editor draws
  // every {b}/{u} as it prints, whole-cell or part, so it edits the stored text as it is.
  const shown = bold ? unwrapBold(unwrapUnderline(value)) : unwrapUnderline(value);
  const rewrap = (next: string) => wrapBoldIf(wrapUnderlineIf(next, underline), bold);
  const cellClass = `${className}${bold ? ' font-bold' : ''}${underline ? ' underline underline-offset-2' : ''}`;
  // Ctrl/Cmd+B / U in the plain field: on the selection, as in body text. The selection is in the shown
  // text; the stored text holds it at the same place after its opening wraps, when it holds it unchanged.
  const onPlainStyleKey = (kind: 'b' | 'u', start: number, end: number) => {
    const lead = value.indexOf(shown);
    if (lead < 0 || start === end) return;
    const next = toggleFieldStyle(value, start + lead, end + lead, kind);
    if (next.text !== value) onChange(next.text);
  };
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [shown]);
  // A cell that gets narrower (Landscape off, a smaller window) wraps to more lines: fit its height again.
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    let width = el.clientWidth;
    let frame = 0;
    const observer = new ResizeObserver(() => {
      if (el.clientWidth === width) return;
      width = el.clientWidth;
      cancelAnimationFrame(frame);
      // Next frame, so the new height is not set inside the observer callback (no observer loop).
      frame = requestAnimationFrame(() => {
        el.style.height = 'auto';
        el.style.height = `${el.scrollHeight}px`;
      });
    });
    observer.observe(el);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, []);
  const plainField = () => (
    <textarea
      ref={ref}
      rows={1}
      value={shown}
      onChange={(e) => onChange(rewrap(e.target.value))}
      onKeyDown={(e) => {
        const k = e.key.toLowerCase();
        if ((e.ctrlKey || e.metaKey) && !e.altKey && (k === 'b' || k === 'u')) {
          e.preventDefault();
          onPlainStyleKey(k, e.currentTarget.selectionStart ?? 0, e.currentTarget.selectionEnd ?? 0);
        }
      }}
      className={cellClass}
      style={{ whiteSpace: 'pre-wrap', overflow: 'hidden', wordBreak: 'break-word', resize: 'none', textAlign: style?.textAlign }}
    />
  );
  // Bold, underline and sub/superscript show as they print, as in body text; the plain field only if the
  // text would not read back exactly.
  return (
    <OmRichCell
      value={value}
      onChange={onChange}
      className={className}
      style={{ textAlign: style?.textAlign }}
      fallback={plainField}
    />
  );
}


function insertCellAlert(rest: string, type: SafetyAlertType): string {
  const marker = serializeCellAlert(type, SAFETY_ALERT_DEFS[type].definition);
  const body = String(rest || '').replace(/\n+$/g, '');
  return body ? `${body}\n${marker}` : marker;
}

// Cell options › Bold / Underline: checked when every character of the cell's text has it, as it prints.
/** The cell has text to bold or underline (an empty cell's Bold / Underline are greyed out, as in body text). */
function cellRestHasText(rest: string): boolean {
  return parseCellBody(rest).some((p) => p.kind === 'text' && fieldHasText(p.text));
}

function cellRestHas(rest: string, kind: 'b' | 'u'): boolean {
  const texts = parseCellBody(rest).filter((p) => p.kind === 'text' && p.text.trim());
  if (!texts.length) return false;
  return texts.every((p) => p.kind === 'text' && fieldAllStyled(p.text, kind));
}

interface Props {
  media: SectionMedia;
  headerBlue?: string;
  onChange: (next: SectionMedia) => void;
  showHmiPlateAdd?: boolean;
  onAddHmiPlate?: () => void;
  nextTableTitle?: string | (() => string);
  
  tablesOnly?: boolean;
  
  editorOnly?: boolean;
  
  hideTableAdd?: boolean;
  /** The table cannot be deleted here (the Revision History table). */
  keepTable?: boolean;
  /** No Remove count: it would make the table an info table, which prints without its column headers. */
  keepColumnHeaders?: boolean;
  /**
   * The section's own items for the Section / Data modifiers menu (page before, text box, page
   * after, add section), listed first under Section modifiers; the Attachment Index follows them.
   */
  sectionItems?: TableMenuItem[];
  /** A real section: its menu gets Page break (stored on this media). locked: level 1, which always starts a page. */
  sectionBreak?: { locked?: boolean };
  /** The template already prints the safety legend here (under 1.3), so no section legend. */
  templateLegend?: boolean;
  /** This section never prints (another section has its number, or every section under it is hidden), so a legend here never prints. */
  legendDropped?: boolean;
  /** Editor for a text box this section places in its block order (shown at that place; pass MoveButtons as leading). */
  renderTextBox?: (box: SectionTextBox, leading?: ReactNode) => ReactNode;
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
  // Images join only via moveBlock (imagesJoined). Unrelated emits must not
  // append after-figures, and must not strip legacy inert image refs either
  // (open-clean / RO preset). Print ignores those refs until imagesJoined.
  if (next.imagesJoined === true) {
    return { ...next, imagesJoined: true, blockOrder: ensureBlockOrder(next) };
  }
  const prev = Array.isArray(next.blockOrder) ? next.blockOrder : [];
  const legacyImages = prev
    .map((ref, i) => ({ ref, i }))
    .filter((x) => x.ref && x.ref.kind === 'image');
  const synced = ensureBlockOrder({
    ...next,
    blockOrder: prev.filter((ref) => ref && ref.kind !== 'image'),
  }).filter((ref) => ref.kind !== 'image');
  const out = [...synced];
  for (const { ref, i } of legacyImages) {
    out.splice(Math.min(i, out.length), 0, ref);
  }
  return { ...next, blockOrder: out };
}

const moveBtnClass =
  'text-[10px] font-semibold px-1.5 py-0.5 rounded border border-gray-300 bg-white disabled:opacity-40 disabled:cursor-not-allowed';

function blankRow(tbl: SectionTable): string[] {
  const cols = Math.max(tbl.headers.length, 1);
  const blank = Array.from({ length: cols }, () => '');
  if (tbl.variant === 'toc' && cols >= 2) blank[cols - 1] = 'X';
  return blank;
}


/** Narrowest editor column, in px: room for a three-digit step number and its padding. */
const MIN_EDIT_COL_PX = 36;
const MENU_COL_PX = 44;
/** On narrow screens the table scrolls sideways instead of squeezing a column below MIN_EDIT_COL_PX. */
export function tableMinWidthPx(widths: number[]): number | undefined {
  const narrowest = Math.min(...widths.filter((w) => w > 0));
  if (!Number.isFinite(narrowest)) return undefined;
  return Math.min(Math.ceil((MIN_EDIT_COL_PX * 100) / narrowest) + MENU_COL_PX, 1600);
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
  keepTable = false,
  keepColumnHeaders = false,
  sectionItems = [],
  sectionBreak,
  templateLegend = false,
  legendDropped = false,
  renderTextBox,
}: Props) {
  const media = normalizeMedia(rawMedia);
  const tablePrint = useTablePrintContext();
  const attachmentIndexLocked =
    media.tables.some((t) => t.variant === 'toc') && media.tables.every((t) => t.variant !== 'toc' || isTableLocked(t));
  const rootRef = useRef<HTMLDivElement | null>(null);
  // After Lock/Unlock the clicked button unmounts; focus moves to its counterpart on the next render.
  const pendingLockFocus = useRef<{ id: string; role: 'lock' | 'unlock' } | null>(null);
  useEffect(() => {
    const want = pendingLockFocus.current;
    if (!want || !rootRef.current) return;
    pendingLockFocus.current = null;
    const target = [...rootRef.current.querySelectorAll<HTMLButtonElement>('button[data-lock-table]')].find(
      (b) => b.dataset.lockTable === want.id && b.dataset.lockRole === want.role
    );
    target?.focus();
  });
  // Last table cell field the user was in, so Format › Symbols / Text style acts at its caret.
  const lastCellRef = useRef<{ tableId: string; el: HTMLElement; start: number; end: number } | null>(null);
  // Table whose Format › Text style / Symbols are enabled: the one holding the last cell or title clicked.
  const [scriptTable, setScriptTable] = useState<string | null>(null);

  // A plain text field (title, header) or a rich cell editor, read and written the same way.
  function cellField(target: EventTarget | null) {
    const rich = richCellHandle(target);
    if (rich) {
      const sel = rich.selection();
      return { el: target as HTMLElement, value: rich.value(), start: sel.start, end: sel.end, write: rich.write };
    }
    const el = target as HTMLInputElement | HTMLTextAreaElement;
    if (!(el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && el.type === 'text'))) return null;
    return {
      el,
      value: el.value,
      start: el.selectionStart ?? el.value.length,
      end: el.selectionEnd ?? el.value.length,
      write: (text: string, start: number, end: number) => typeIntoField(el, text, start, end),
    };
  }

  function rememberCell(tableId: string, target: EventTarget) {
    const field = cellField(target);
    if (field) {
      lastCellRef.current = { tableId, el: field.el, start: field.start, end: field.end };
      setScriptTable(tableId);
    }
  }

  function rememberField(tableId: string, target: EventTarget) {
    rememberCell(tableId, target);
  }

  // The x₂ / x² button lit for the field last selected in a table.
  const [cellScript, setCellScript] = useState<{ tableId: string; kind: RichScript } | null>(null);

  function readCellScript(tableId: string, target: EventTarget) {
    const field = cellField(target);
    if (!field) return;
    const kind = fieldScriptAt(field.value, field.start, field.end);
    setCellScript(kind ? { tableId, kind } : null);
  }

  /** x₂ / x² on the selection of the last cell or title of this table that was clicked. */
  function toggleCellScript(tableId: string, kind: RichScript) {
    const cell = lastCellRef.current;
    const field = cell && cell.tableId === tableId && cell.el.isConnected ? cellField(cell.el) : null;
    if (!cell || !field) {
      // The remembered field is gone (row or column removed): disable again, with the reason as the tooltip.
      setScriptTable(null);
      return;
    }
    const start = cell.start ?? field.start;
    const end = cell.end ?? field.end;
    const next = toggleFieldScript(field.value, start, end, kind);
    field.write(next.text, next.start, next.end);
    lastCellRef.current = { tableId, el: field.el, start: next.start, end: next.end };
    readCellScript(tableId, field.el);
  }

  function onCellKeyDown(tableId: string, e: KeyboardEvent) {
    const kind = scriptForKey(e);
    if (!kind) return;
    const el = e.target as HTMLElement;
    if (!cellField(el)) return;
    e.preventDefault();
    rememberCell(tableId, el);
    toggleCellScript(tableId, kind);
  }

  // The words highlighted in a cell as its Cell options button is pressed (mouse) or reached (keyboard):
  // the menu takes the focus, so the highlight is read before it does.
  // The cell's text is kept with it, so a highlight is never applied to text edited since.
  const cellOptionsSel = useRef<{ key: string; el: HTMLElement; start: number; end: number; value: string } | null>(null);
  function armCellOptions(key: string, e: { target: EventTarget; type: string; relatedTarget?: EventTarget | null }) {
    const btn = (e.target as HTMLElement).closest?.('button[aria-label="Cell options"]');
    if (!btn) return;
    const td = btn.closest('td');
    const from = (e.type === 'focus' ? e.relatedTarget : btn.ownerDocument.activeElement) as HTMLElement | null;
    const field = from && td?.contains(from) ? cellField(from) : null;
    if (field && field.start !== field.end) {
      cellOptionsSel.current = { key, el: field.el, start: field.start, end: field.end, value: field.value };
    } else if (field || e.type !== 'focus' || cellOptionsSel.current?.key !== key) {
      // Nothing highlighted in the cell (or not reached from it): no saved highlight. Only the focus coming
      // back from the menu itself keeps the one saved as it opened.
      cellOptionsSel.current = null;
    }
  }

  /**
   * Cell options › Bold / Underline with part of the cell's text highlighted: that part only, as Bold does
   * in body text. Returns false when nothing in this cell was highlighted (the option then sets the whole cell),
   * true when it was (styled, or left alone when the cell's text changed since).
   */
  function styleCellSelection(key: string, kind: 'b' | 'u'): boolean {
    const sel = cellOptionsSel.current;
    cellOptionsSel.current = null;
    if (!sel || sel.key !== key || !sel.el.isConnected) return false;
    const field = cellField(sel.el);
    if (!field) return false;
    // The text changed since the words were highlighted: those words are not known any more, so nothing
    // is styled (not the whole cell either).
    if (field.value !== sel.value) return true;
    const next = toggleFieldStyle(field.value, sel.start, sel.end, kind);
    if (next.text !== field.value) field.write(next.text, next.start, next.end);
    return true;
  }

  function insertCellSymbol(tableId: string, symbol: string) {
    const cell = lastCellRef.current;
    const field = cell && cell.tableId === tableId && cell.el.isConnected ? cellField(cell.el) : null;
    if (!cell || !field) return;
    const start = cell.start ?? field.start;
    const end = cell.end ?? field.end;
    const next = insertSymbolText(field.value, start, end, symbol);
    field.write(next.text, next.caret, next.caret);
    lastCellRef.current = { tableId, el: field.el, start: next.caret, end: next.caret };
  }
  const fileRef = useRef<HTMLInputElement>(null);
  const cellImageFileRef = useRef<HTMLInputElement>(null);
  const cellImageTarget = useRef<{ id: string; ri: number; ci: number } | null>(null);
  const [showTableEditor, setShowTableEditor] = useState(false);
  const [tableDraft, setTableDraft] = useState<Omit<SectionTable, 'id'>>(defaultTable);
  const [showAlertEditor, setShowAlertEditor] = useState(false);
  const [alertType, setAlertType] = useState<SafetyAlertType>('WARNING');
  const [alertMessage, setAlertMessage] = useState('');
  const safetyLegend = useSafetyLegend();
  const setSafetyLegend = useSetSafetyLegend();

  // Legacy image refs do not count — only a real move sets imagesJoined.
  const ordersImages = media.imagesJoined === true;
  // Until the user moves a figure, show after-figures at the print-native slot
  // (before alerts/tables) without treating stored image refs as joined.
  const blockOrder = ordersImages ? ensureBlockOrder(media) : joinAfterImagesForOrder(media);

  function emit(next: SectionMedia) {
    onChange(withSyncedOrder(next));
  }

  function moveBlock(index: number, dir: -1 | 1) {
    // First move joins after-figures at print-native order, then swaps only the
    // one block — current print order stays intact aside from that move.
    const base = ordersImages ? ensureBlockOrder(media) : joinAfterImagesForOrder(media);
    onChange({
      ...media,
      imagesJoined: true,
      blockOrder: moveMediaBlock(base, index, dir),
    });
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
    const nextTitle = typeof nextTableTitle === 'function' ? nextTableTitle() : nextTableTitle;
    if (kind === 'grid' && !tablesOnly && nextTitle) draft.title = nextTitle;
    setTableDraft(draft);
    setShowTableEditor(true);
  }

  function addImageTable() {
    const draft = defaultImageTable();
    const nextTitle = typeof nextTableTitle === 'function' ? nextTableTitle() : nextTableTitle;
    if (nextTitle) draft.title = nextTitle;
    emit({ ...media, tables: [...media.tables, { id: newTableId(), ...draft }] });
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
      title: tableDraft.variant === 'info' ? (tableDraft.title || '').trim() : (tableDraft.title || (typeof nextTableTitle === 'function' ? nextTableTitle() : nextTableTitle) || '').trim(),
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
    // A locked index is never edited from here: rows go to an unlocked one (the button is off when all are locked).
    const existing = media.tables.find((t) => t.variant === 'toc' && !isTableLocked(t));
    if (existing) {
      emit({
        ...media,
        tables: media.tables.map((t) => {
          if (t.id !== existing.id) return t;
          const rowPdfIds = [...syncedRowPdfIds(t), null];
          return { ...t, rows: [...t.rows, blankRow(t)], rowPdfIds };
        }),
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
      tables: media.tables.map((t) => (t.id === id ? appendTableRow(t, 'data') : t)),
    });
  }

  function addTableTitle(id: string) {
    emit({
      ...media,
      tables: media.tables.map((t) => (t.id === id ? appendTableRow(t, 'title') : t)),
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
      tables: media.tables.map((t) => (t.id === id ? appendTableRow(t, 'header') : t)),
    });
  }

  function removeTableRow(id: string, rowIdx: number) {
    emit({
      ...media,
      tables: media.tables.map((t) => (t.id === id ? removeTableRowAt(t, rowIdx) : t)),
    });
  }

  function setCellImage(id: string, ri: number, ci: number, dataUrl: string | null) {
    emit({
      ...media,
      tables: media.tables.map((t) => (t.id === id ? setTableCellImage(t, ri, ci, dataUrl) : t)),
    });
  }

  function pickCellImage(id: string, ri: number, ci: number) {
    cellImageTarget.current = { id, ri, ci };
    cellImageFileRef.current?.click();
  }

  async function onCellImageSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    const target = cellImageTarget.current;
    cellImageTarget.current = null;
    if (!file || !file.type.startsWith('image/') || !target) return;
    try {
      const dataUrl = await uploadImageDataUrl(await compressImageToDataUrl(file));
      if (!dataUrl) {
        alert(UPLOAD_IMAGE_UNREADABLE);
        return;
      }
      setCellImage(target.id, target.ri, target.ci, dataUrl);
    } catch {
      alert('Could not read image.');
    }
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

  function setColumnAlign(id: string, ci: number, align: 'left' | 'center' | 'right') {
    emit({
      ...media,
      tables: media.tables.map((t) => {
        return t.id === id ? alignTableColumn(t, ci, align) : t;
      }),
    });
  }

  /** Keep keyboard focus on the row's menu button after a row moves or is deleted. */
  function focusRowMenu(tableId: string, ri: number) {
    window.setTimeout(() => {
      const all = [...document.querySelectorAll<HTMLButtonElement>(`[data-row-menu^="${CSS.escape(tableId)}:"]`)];
      const exact = all.find((b) => b.dataset.rowMenu === `${tableId}:${ri}`);
      (exact || all[Math.min(Math.max(ri, 0), all.length - 1)])?.focus();
    }, 0);
  }

  /** After a column is removed, focus the menu of the column now at that index, or the last one. */
  function focusColumnMenu(tableId: string, ci: number) {
    window.setTimeout(() => {
      const all = [...document.querySelectorAll<HTMLButtonElement>(`[data-col-menu^="${CSS.escape(tableId)}:"]`)];
      all[Math.min(Math.max(ci, 0), all.length - 1)]?.focus();
    }, 0);
  }

  /** `downFocus` is the row whose menu gets focus after Move down (defaults to the next row). */
  function rowMenuItems(tableId: string, ri: number, up: (() => void) | null, down: (() => void) | null, delLabel: string, extra: TableMenuItem[] = [], downFocus = ri + 1): TableMenuItem[] {
    return [
      ...extra,
      ...(extra.length ? [{ kind: 'separator' as const }] : []),
      { label: 'Move up', disabled: !up, onSelect: () => { up?.(); focusRowMenu(tableId, ri - 1); } },
      { label: 'Move down', disabled: !down, onSelect: () => { down?.(); focusRowMenu(tableId, downFocus); } },
      { kind: 'separator' },
      { label: delLabel, danger: true, onSelect: () => { removeTableRow(tableId, ri); focusRowMenu(tableId, ri); } },
    ];
  }

  function setCellAlign(id: string, ri: number, ci: number, align: 'left' | 'center' | 'right') {
    emit({
      ...media,
      tables: media.tables.map((t) => (t.id === id ? setTableCellAlign(t, ri, ci, align) : t)),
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
  // Menu items that cannot be used here stay listed, off, with the reason: the state, then what to do.
  const unavailable = (reason?: string) => (reason ? { disabled: true, reason } : {});
  const busyReason = busy ? 'Another editor is open. Finish or cancel it first.' : undefined;
  const noTables = busyReason || (hideTableAdd ? 'Tables are off in this section. Add the table in another section.' : undefined);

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
    // Same figure card as SectionFigureCards; MoveButtons inside the dashed card (hideMove).
    return (
      <div key={img.id} data-testid="ordered-figure" data-figure-id={img.id}>
        <SectionFigureCards
          media={media}
          side={img.placement === 'before' ? 'before' : 'after'}
          onlyId={img.id}
          hideMove
          leading={<MoveButtons index={index} />}
          onChange={(next) => emit({ ...media, images: next.images })}
        />
      </div>
    );
  }

  /** Lock or unlock a table, then put focus on the button that replaces the one just clicked. */
  function setTableLock(tbl: SectionTable, on: boolean) {
    pendingLockFocus.current = { id: tbl.id, role: on ? 'unlock' : 'lock' };
    updateTable(tbl.id, withTableLocked(tbl, on));
  }

  /** A locked table: same print renderer; MoveButtons still reorder (lock only blocks edits). */
  function renderLockedTable(tbl: SectionTable, index: number) {
    const html = tablePrint?.page
      ? renderPageTableHtml(tbl, headerBlue)
      : renderSectionTableHtml(tbl, headerBlue, tablePrint?.captionFor?.(tbl.id), undefined, media.pdfs);
    return (
      <div key={tbl.id} data-table-locked={tbl.id} className="border border-gray-300 rounded overflow-x-auto">
        {tbl.startOnNewPage === true ? <div className="px-2"><OmPageBreakMarker /></div> : null}
        <div className="flex items-center gap-2 px-2 py-1.5 bg-gray-100 border-b">
          <MoveButtons index={index} />
          <div className="flex-1" />
          <span
            data-testid="table-locked-chip"
            className="inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded border border-gray-400 bg-white text-gray-700"
          >
            Locked
            <button
              type="button"
              data-lock-table={tbl.id}
              data-lock-role="unlock"
              onClick={() => setTableLock(tbl, false)}
              title="Unlock table"
              aria-label="Unlock table"
              className="text-[10px] font-semibold px-1 rounded text-[#1565A3] hover:underline"
            >
              Unlock
            </button>
          </span>
        </div>
        {html ? (
          <div data-testid="table-locked-print" className="bg-white px-2" dangerouslySetInnerHTML={{ __html: html }} />
        ) : (
          <p className="px-2 py-1.5 text-[11px] text-gray-500 italic">Nothing prints for this table yet.</p>
        )}
      </div>
    );
  }

  function renderTable(tbl: SectionTable, index: number) {
    if (isTableLocked(tbl)) return renderLockedTable(tbl, index);
    const isToc = tbl.variant === 'toc';
    const widths = resolvedColWidths(tbl.headers, tbl.colWidths);
    const kinds = syncedRowKinds(tbl);
    const colCount = Math.max(tbl.headers.length, 1);
    const lift = Boolean(tbl.bannerAbove && (kinds[0] === 'header' || kinds[0] === 'title'));
    const merged = tableMergeLayout(tbl);
    return (
      <div key={tbl.id} className="border border-gray-300 rounded overflow-x-auto">
        {tbl.startOnNewPage === true ? (
          <div className="px-2">
            <OmPageBreakMarker onClear={() => updateTable(tbl.id, withTableOptions(tbl, { startOnNewPage: undefined }))} />
          </div>
        ) : null}
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 px-2 py-1.5 bg-gray-100 border-b [&>input]:min-w-[8rem]">
          <MoveButtons index={index} />
          <input
            type="text"
            value={tbl.title || ''}
            onChange={(e) => updateTable(tbl.id, { ...tbl, title: e.target.value })}
            onFocus={(e) => rememberField(tbl.id, e.target)}
            onSelect={(e) => readCellScript(tbl.id, e.target)}
            onKeyDown={isToc ? undefined : (e) => onCellKeyDown(tbl.id, e)}
            placeholder={
              tbl.variant === 'info' || tablesOnly || tbl.numbered === false
                ? 'Title (not numbered)'
                : isToc
                  ? 'Optional label'
                  : 'Table title…'
            }
            aria-label="Table title"
            className="flex-1 min-w-0 text-[11px] font-semibold bg-transparent border-0 focus:outline-none"
          />
          <TableMenu
            label="Table Functions"
            text="Table Functions"
            items={[
              { label: '+ Row', onSelect: () => addTableRow(tbl.id) },
              ...(!isToc ? [{ label: '+ Column', onSelect: () => updateTable(tbl.id, addTableColumn(tbl)) }] : []),
              ...(!isToc && tbl.variant !== 'info'
                ? [{ label: '+ Header', title: 'Insert a procedure header you can move between steps', onSelect: () => addTableHeader(tbl.id) }]
                : []),
              ...(!isToc ? [{ label: '+ Title row', title: 'Merged row, centered, for a title inside the table', onSelect: () => addTableTitle(tbl.id) }] : []),
            ]}
          />
          {!isToc && tbl.variant !== 'info' && !keepColumnHeaders ? (
            <button
              type="button"
              onClick={() => dropTableCount(tbl.id)}
              className="text-[10px] font-semibold px-2 py-0.5 rounded border border-gray-300 text-gray-700"
              title="Stop numbering this table and clear its title"
            >
              Remove count
            </button>
          ) : null}
          {!isToc ? (
            <TableMenu
              label="Table options"
              items={[
                {
                  kind: 'check',
                  label: 'Checklist style (compact, no inner lines)',
                  checked: tbl.tableStyle === 'checklist',
                  onSelect: () => updateTable(tbl.id, withTableOptions(tbl, { tableStyle: tbl.tableStyle === 'checklist' ? undefined : 'checklist' })),
                },
                {
                  kind: 'check',
                  label: 'Keep on one page',
                  checked: tbl.keepTogether === true,
                  onSelect: () => updateTable(tbl.id, withTableOptions(tbl, { keepTogether: tbl.keepTogether === true ? undefined : true })),
                },
                {
                  kind: 'check',
                  label: 'Page break (start on a new page)',
                  checked: tbl.startOnNewPage === true,
                  onSelect: () => updateTable(tbl.id, withTableOptions(tbl, { startOnNewPage: tbl.startOnNewPage === true ? undefined : true })),
                },
                ...(tbl.variant !== 'info' && !tablesOnly
                  ? [
                      {
                        kind: 'check' as const,
                        label: 'Show table number',
                        checked: tbl.numbered !== false,
                        onSelect: () => updateTable(tbl.id, withTableOptions(tbl, { numbered: tbl.numbered === false ? undefined : false })),
                      },
                    ]
                  : []),
              ]}
            />
          ) : null}
          <FormatMenu
            compact
            mode={isToc ? 'symbols-only' : 'script-symbols'}
            disabledReason={scriptTable === tbl.id ? null : 'Click in a cell first'}
            active={{
              bold: false,
              italic: false,
              underline: false,
              sub: scriptTable === tbl.id && cellScript?.tableId === tbl.id && cellScript.kind === 'sub',
              sup: scriptTable === tbl.id && cellScript?.tableId === tbl.id && cellScript.kind === 'sup',
              listMark: null,
              align: 'left',
            }}
            onRemember={() => {
              const cell = lastCellRef.current;
              if (cell && cell.tableId === tbl.id && cell.el.isConnected) {
                const field = cellField(cell.el);
                if (field) lastCellRef.current = { tableId: tbl.id, el: field.el, start: field.start, end: field.end };
              }
            }}
            onDismiss={() => {
              const cell = lastCellRef.current;
              if (cell && cell.tableId === tbl.id && cell.el.isConnected) (cell.el as HTMLElement).focus?.();
            }}
            onAction={(action: FormatAction) => {
              if (action === 'sub' || action === 'sup') toggleCellScript(tbl.id, action);
              else if (typeof action === 'object' && 'symbol' in action) insertCellSymbol(tbl.id, action.symbol);
            }}
          />
          <button
            type="button"
            data-lock-table={tbl.id}
            data-lock-role="lock"
            onClick={() => setTableLock(tbl, true)}
            className="text-[10px] font-semibold px-2 py-0.5 rounded border border-gray-300 text-gray-700"
            title="Show this table as a plain fixed table and hide its editing controls. Printing is not affected."
          >
            Lock table
          </button>
          {keepTable ? null : (
          <button
            type="button"
            onClick={() => removeTable(tbl.id)}
            className="text-[10px] px-2 py-0.5 rounded border border-red-200 text-red-700"
          >
            Delete table
          </button>
          )}
        </div>
        <OmTableColSliders
          headers={tbl.headers}
          colWidths={widths}
          tableWidth={tbl.widthPct}
          onChange={(colWidths) => updateTable(tbl.id, { ...tbl, colWidths })}
          onTableWidth={(widthPct) => updateTable(tbl.id, { ...tbl, widthPct })}
          onRemoveColumn={isToc || tbl.headers.length <= 1 ? undefined : (i) => { updateTable(tbl.id, dropTableColumn(tbl, i)); focusColumnMenu(tbl.id, i); }}
          renderColumnMenu={tbl.variant === 'info' ? undefined : (i) => (
            <TableMenu
              label={columnMenuLabel(tbl.headers[i] || '', i)}
              colMenuKey={`${tbl.id}:${i}`}
              items={[
                ...(['left', 'center', 'right'] as const).map((a) => ({
                  kind: 'check' as const,
                  label: `Align column ${a}`,
                  checked: tbl.rows.some((_, r) => kinds[r] !== 'header' && kinds[r] !== 'title') &&
                    tbl.rows.every((_, r) => kinds[r] === 'header' || kinds[r] === 'title' || tableCellAlign(tbl, r, i) === a),
                  onSelect: () => setColumnAlign(tbl.id, i, a),
                })),
                ...(!isToc && tbl.headers.length > 1
                  ? [
                      { kind: 'separator' as const },
                      { label: 'Remove column', danger: true, onSelect: () => { updateTable(tbl.id, dropTableColumn(tbl, i)); focusColumnMenu(tbl.id, i); } },
                    ]
                  : []),
              ]}
            />
          )}
        />
        <div className="flex [justify-content:safe_center] bg-white">
        <table
          onFocus={(e) => rememberField(tbl.id, e.target)}
          onSelect={(e) => readCellScript(tbl.id, e.target)}
          onKeyDown={isToc ? undefined : (e) => onCellKeyDown(tbl.id, e)}
          className="text-[11px] border-collapse"
          style={{ tableLayout: 'fixed', width: `${resolvedTableWidth(tbl.widthPct)}%`, minWidth: tableMinWidthPx(widths) }}
        >
          <colgroup>
            {widths.map((w, i) => (
              <col key={i} style={{ width: `${w}%` }} />
            ))}
            <col style={{ width: 44 }} />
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
                    aria-label={kinds[0] === 'title' ? 'Table title row' : 'Procedure name row'}
                    className={`w-full text-center font-bold px-2 py-1.5 focus:outline-none ${
                      kinds[0] === 'title' ? 'text-gray-900 bg-white' : 'bg-transparent text-white'
                    }`}
                  />
                </td>
                <td
                  className="text-center align-middle w-[44px] px-1"
                  style={{ backgroundColor: kinds[0] === 'title' ? '#fff' : headerBlue }}
                >
                  <TableMenu
                    label="Row options"
                    rowMenuKey={`${tbl.id}:0`}
                    tone={kinds[0] === 'title' ? 'light' : 'dark'}
                    items={rowMenuItems(tbl.id, 0, null, () => liftBanner(tbl.id, false), kinds[0] === 'title' ? 'Delete title row' : 'Delete header', [], 0)}
                  />
                </td>
              </tr>
            ) : null}
            {tbl.variant === 'info' ? null : (
            <tr>
              {tbl.headers.map((h, i) => (
                <th
                  key={i}
                  className="text-white font-bold text-center px-2 py-1.5"
                  style={{ backgroundColor: headerBlue }}
                >
                  <input
                    type="text"
                    value={unwrapBold(h)}
                    onChange={(e) => {
                      const headers = tbl.headers.map((x, xi) => (xi === i ? wrapBoldIf(e.target.value, isWrappedBold(h)) : x));
                      updateTable(tbl.id, { ...tbl, headers });
                    }}
                    aria-label={`Header cell ${i + 1}`}
                    className="w-full bg-transparent text-white text-center font-bold focus:outline-none"
                  />
                </th>
              ))}
              <th
                className="text-white text-[10px] font-bold text-center px-1 py-1.5 w-[44px]"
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
                        aria-label={titleRow ? 'Table title row' : 'Procedure name row'}
                        className={`w-full text-center font-bold px-2 py-1.5 focus:outline-none ${titleRow ? 'text-gray-900 bg-white' : 'bg-transparent text-white'}`}
                      />
                    </td>
                    <td
                      className="text-center align-middle w-[44px] px-1"
                      style={{ backgroundColor: titleRow ? '#fff' : headerBlue }}
                    >
                      <TableMenu
                        label="Row options"
                        rowMenuKey={`${tbl.id}:${ri}`}
                        tone={titleRow ? 'light' : 'dark'}
                        items={rowMenuItems(
                          tbl.id,
                          ri,
                          ri > 0 || !tbl.bannerAbove
                            ? () => {
                                if (ri === 0) liftBanner(tbl.id, true);
                                else shiftTableRow(tbl.id, ri, -1);
                              }
                            : null,
                          ri < tbl.rows.length - 1 ? () => shiftTableRow(tbl.id, ri, 1) : null,
                          titleRow ? 'Delete title row' : 'Delete header'
                        )}
                      />
                    </td>
                  </tr>
                );
              }
              return (
                <tr key={ri}>
                  {row.map((cell, ci) => {
                    if (merged?.covered.has(`${ri}:${ci}`)) return null;
                    const span = merged?.span.get(`${ri}:${ci}`);
                    const align = tableCellAlign(tbl, ri, ci);
                    const parsed = parseCellChoices(cell);
                    function writeCell(rest: string, choices: typeof parsed.choices) {
                      updateTableCell(tbl.id, ri, ci, serializeCell(rest, choices));
                    }
                    const showImageField = isImageColumn(tbl, ci) || !!tableCellImage(tbl, ri, ci);
                    const cellImg = tableCellImage(tbl, ri, ci);
                    const cellImgSrc = safeImageSrc(cellImg);
                    return (
                    <td
                      key={ci}
                      rowSpan={span}
                      className="border border-gray-200 p-0 align-top"
                      onMouseDownCapture={(e) => armCellOptions(`${tbl.id}:${ri}:${ci}`, e)}
                      onFocusCapture={(e) => armCellOptions(`${tbl.id}:${ri}:${ci}`, e)}
                    >
                      {showImageField ? (
                        <div className="px-1 pt-1">
                          {cellImg && !cellImgSrc ? (
                            <div className="text-[10px] text-center border border-dashed border-gray-400 bg-gray-50 text-gray-600 px-1 py-3 mb-0.5">
                              {IMAGE_UNAVAILABLE_TEXT}
                            </div>
                          ) : cellImgSrc ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={cellImgSrc}
                              alt=""
                              className="om-cell-image max-w-full h-auto mx-auto mb-0.5"
                              style={{ maxHeight: CELL_IMAGE_MAX_HEIGHT }}
                            />
                          ) : null}
                          <span className="flex flex-wrap justify-center gap-1 py-0.5">
                            <button
                              type="button"
                              onClick={() => pickCellImage(tbl.id, ri, ci)}
                              className="text-[10px] font-semibold px-1.5 py-0.5 rounded border border-[#1565A3] text-[#1565A3]"
                            >
                              {cellImg ? 'Replace image' : '+ Upload image'}
                            </button>
                            {cellImg ? (
                              <button
                                type="button"
                                onClick={() => setCellImage(tbl.id, ri, ci, null)}
                                className="text-[10px] text-red-700 px-1"
                              >
                                Remove
                              </button>
                            ) : null}
                          </span>
                        </div>
                      ) : null}
                      {(() => {
                        const bodyParts = parseCellBody(parsed.rest);
                        const hasAlert = bodyParts.some((p) => p.kind === 'alert');
                        const writeParts = (parts: typeof bodyParts) =>
                          writeCell(serializeCellBody(parts), parsed.choices);
                        if (!hasAlert) {
                          return (parsed.rest.trim() || !parsed.choices.length) ? (
                            <GrowingCell
                              value={parsed.rest}
                              onChange={(next) => writeCell(next, parsed.choices)}
                              className="w-full px-2 py-1 text-[11px] block"
                              style={{ textAlign: align }}
                            />
                          ) : null;
                        }
                        return bodyParts.map((part, pi) => {
                          if (part.kind === 'text') {
                            if (!part.text.trim() && bodyParts.length > 1) return null;
                            return (
                              <GrowingCell
                                key={`t${pi}`}
                                value={part.text}
                                onChange={(next) =>
                                  writeParts(
                                    bodyParts.map((p, i) =>
                                      i === pi ? { kind: 'text' as const, text: next } : p
                                    )
                                  )
                                }
                                className="w-full px-2 py-1 text-[11px] block"
                                style={{ textAlign: align }}
                              />
                            );
                          }
                          return (
                            <OmCellSafetyAlert
                              key={`a${pi}`}
                              type={part.type}
                              message={part.message}
                              onChange={(patch) =>
                                writeParts(
                                  bodyParts.map((p, i) =>
                                    i === pi && p.kind === 'alert'
                                      ? {
                                          kind: 'alert' as const,
                                          type: patch.type ?? p.type,
                                          message: patch.message ?? p.message,
                                        }
                                      : p
                                  )
                                )
                              }
                              onRemove={() => writeParts(bodyParts.filter((_, i) => i !== pi))}
                            />
                          );
                        });
                      })()}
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
                      <span className="flex justify-end px-1 pb-0.5">
                        <TableMenu
                          label="Cell options"
                          items={[
                            { label: 'Add choice', onSelect: () => writeCell(parsed.rest, [...parsed.choices, { on: false, label: '' }]) },
                            { kind: 'separator' },
                            { kind: 'header', label: 'Insert safety alert' },
                            ...SAFETY_ALERT_TYPES.map((t) => ({
                              label: effectiveAlertLabel(t, safetyLegend),
                              onSelect: () => writeCell(insertCellAlert(parsed.rest, t), parsed.choices),
                            })),
                            { kind: 'separator' },
                            { label: 'Merge with cell below', disabled: !canMergeDown(tbl, ri, ci), onSelect: () => updateTable(tbl.id, mergeDown(tbl, ri, ci)) },
                            ...(span ? [{ label: 'Unmerge', onSelect: () => updateTable(tbl.id, unmergeCell(tbl, ri, ci)) }] : []),
                            { kind: 'separator' },
                            {
                              kind: 'check',
                              label: 'Bold',
                              checked: cellRestHas(parsed.rest, 'b'),
                              ...(cellRestHasText(parsed.rest) ? {} : { disabled: true, reason: 'Type text in the cell first' }),
                              onSelect: () =>
                                styleCellSelection(`${tbl.id}:${ri}:${ci}`, 'b') ||
                                writeCell(mapCellBodyText(parsed.rest, (t) => toggleWholeFieldStyle(t, 'b')), parsed.choices),
                            },
                            {
                              kind: 'check',
                              label: 'Underline',
                              checked: cellRestHas(parsed.rest, 'u'),
                              ...(cellRestHasText(parsed.rest) ? {} : { disabled: true, reason: 'Type text in the cell first' }),
                              onSelect: () =>
                                styleCellSelection(`${tbl.id}:${ri}:${ci}`, 'u') ||
                                writeCell(mapCellBodyText(parsed.rest, (t) => toggleWholeFieldStyle(t, 'u')), parsed.choices),
                            },
                            { kind: 'separator' },
                            ...(['left', 'center', 'right'] as const).map((a) => ({
                              kind: 'check' as const,
                              label: `Align ${a}`,
                              checked: align === a,
                              onSelect: () => setCellAlign(tbl.id, ri, ci, a),
                            })),
                          ]}
                        />
                      </span>
                    </td>
                    );
                  })}
                  <td className="border border-gray-200 text-center align-middle w-[44px]">
                    <TableMenu
                      label="Row options"
                      rowMenuKey={`${tbl.id}:${ri}`}
                      items={rowMenuItems(
                        tbl.id,
                        ri,
                        ri > 0 ? () => shiftTableRow(tbl.id, ri, -1) : null,
                        ri < tbl.rows.length - 1 ? () => shiftTableRow(tbl.id, ri, 1) : null,
                        'Delete row'
                      )}
                    />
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

  function setLegendHere(on: boolean) {
    const next = { ...media };
    delete next.safetyLegend;
    emit(on ? { ...next, safetyLegend: true } : next);
  }

  // The legend card sits where the legend prints: after the last text box placed in the block
  // order, or above the blocks when no text box is placed there.
  const legendAfterBox = blockOrder.map((ref) => ref.kind).lastIndexOf('box');
  const legendPrintsHere = !legendDropped && !templateLegend;
  const legendNotice = (
      <div className="border border-gray-300 rounded p-2 bg-white flex items-center justify-between gap-2">
        <span className="text-[11px] text-gray-700">
          {legendDropped ? (
            <>
              <span className="font-semibold">Safety legend</span> does not print: this section is left out of the printed manual (another section has its number, or every section under it is hidden).
            </>
          ) : templateLegend ? (
            <>
              <span className="font-semibold">Safety legend</span> already prints under 1.3, so it is not printed again here.
            </>
          ) : (
            <>
              <span className="font-semibold">Safety legend</span> prints here, after this section&apos;s text.
            </>
          )}
        </span>
        <button
          type="button"
          onClick={() => setLegendHere(false)}
          className="text-[10px] font-semibold px-1.5 py-0.5 rounded border border-gray-300 bg-white"
        >
          Remove
        </button>
      </div>
  );
  // Where it prints, the card also shows the legend as it prints and its editor.
  const legendCard =
    media.safetyLegend && !tablesOnly ? (
      <div className="space-y-1" data-testid="section-safety-legend">
        {legendNotice}
        {legendPrintsHere && setSafetyLegend ? <SafetyLegendEditor value={safetyLegend} onChange={setSafetyLegend} /> : null}
        {legendPrintsHere ? <SafetyLegendPreview legend={safetyLegend} /> : null}
      </div>
    ) : null;

  return (
    <div ref={rootRef} className="mt-2 space-y-2">
      {legendAfterBox < 0 ? legendCard : null}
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
            <Fragment key={`box-${box.id}`}>
              <div data-testid="ordered-text-box">
                {renderTextBox ? (
                  renderTextBox(box, <MoveButtons index={index} />)
                ) : (
                  <div className="flex items-center gap-2 mb-1 min-w-0">
                    <MoveButtons index={index} />
                    <div className="text-[11px] text-gray-600 border border-dashed border-gray-300 rounded px-2 py-1 truncate">
                      Text box: {box.content || '(empty)'}
                    </div>
                  </div>
                )}
              </div>
              {index === legendAfterBox ? legendCard : null}
            </Fragment>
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

      {!editorOnly && (!busy || !tablesOnly) && (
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
              <TableMenu
                label="Section / Data modifiers"
                text="Section / Data modifiers"
                items={[
                  { kind: 'header', label: 'Section modifiers' },
                  ...sectionItems,
                  ...(sectionBreak
                    ? [
                        {
                          kind: 'check' as const,
                          label: 'Page break (start on a new page)',
                          checked: sectionBreak.locked === true || media.startOnNewPage === true,
                          onSelect: () => emit(withStartOnNewPage(media, media.startOnNewPage !== true)),
                          ...(sectionBreak.locked ? { disabled: true, reason: 'Level 1 sections always start on a new page.' } : {}),
                        },
                      ]
                    : []),
                  {
                    label: 'Attachment index (TOC)',
                    onSelect: addAttachmentIndex,
                    ...unavailable(attachmentIndexLocked ? 'Attachment index is locked. Unlock it to add a row.' : noTables),
                  },
                  { kind: 'header', label: 'Data insert' },
                  { label: 'Safety alert', onSelect: () => setShowAlertEditor(true), ...unavailable(busyReason) },
                  {
                    label: 'Safety legend',
                    onSelect: () => setLegendHere(true),
                    ...unavailable(
                      busyReason ||
                        (media.safetyLegend
                          ? 'Safety legend is already in this section. Edit or remove the one here.'
                          : templateLegend
                            ? 'Safety legend is printed here by the template. No need to add it.'
                            : legendDropped
                              ? 'This section does not print. Add the safety legend to a section that prints.'
                              : undefined)
                    ),
                  },
                  { label: 'Figure', onSelect: () => fileRef.current?.click(), ...unavailable(busyReason) },
                  { label: 'Data table', onSelect: () => openNewTable('grid'), ...unavailable(noTables) },
                  { label: 'Info table', onSelect: () => openNewTable('info'), ...unavailable(noTables) },
                  { label: 'Image table', onSelect: addImageTable, ...unavailable(noTables) },
                  // Only the HMI section has plates (not one of the menu's listed items).
                  ...(showHmiPlateAdd && onAddHmiPlate ? [{ label: 'Add HMI plate', onSelect: onAddHmiPlate, ...unavailable(busyReason) }] : []),
                ]}
              />
              <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={onFileSelected} />
              <input ref={cellImageFileRef} type="file" accept="image/*" className="hidden" onChange={onCellImageSelected} />
            </>
          )}
        </div>
      )}
    </div>
  );
}
