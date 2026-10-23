'use client';

import { Fragment, useEffect, useRef, useState, type KeyboardEvent, type MouseEvent as ReactMouseEvent, type ReactNode } from 'react';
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
  withTableOptions,
  headerRowCells,
  moveTableRow,
  tableCellAlign,
  alignTableColumn,
  setTableCellAlign,
  addTableColumn,
  dropTableColumn,
  parseCellChoices,
  serializeCell,
  isTableLocked,
  withTableLocked,
} from '@/lib/om-media';
import { OmNewTableHeaders, resizeTableDraft } from './OmNewTableHeaders';
import { OmSafetyAlertRow } from './OmSafetyAlertRow';
import { effectiveAlertLabel } from '@/lib/om-safety';
import { useSafetyLegend, useSetSafetyLegend } from './om-safety-legend-context';
import { SafetyLegendEditor } from './SafetyLegendEditor';
import { SafetyLegendPreview } from './SafetyLegendPreview';
import { SAFETY_ICON_DATA, SAFETY_ICON_SIZE_PX } from '@/lib/om-safety-icons';
import { OmTableColSliders } from './OmTableColSliders';
import { TableMenu, openTableMenu, type TableMenuItem } from './TableMenu';
import { canMergeDown, mergeDown, mergesForRowDelete, tableMergeLayout, unmergeCell } from '@/lib/om-table-merge';
import { resolvedColWidths, resolvedTableWidth } from '@/lib/om-table-col-widths';
import {
  fieldScriptAt,
  isWrappedBold,
  SCRIPT_TITLE,
  scriptForKey,
  toggleFieldScript,
  toggleWrappedBold,
  unwrapBold,
  wrapBoldIf,
  formatRichText,
  type RichScript,
} from '@/lib/om-rich-text';
import { SCRIPT_CELL_HINT, ScriptGlyph, ScriptTextInput, typeIntoField } from './OmScriptButtons';
import { OM_DISABLED_TIP, OM_TOGGLE_IDLE, OM_TOGGLE_PRESSED } from './om-toggle-style';
import { UPLOAD_IMAGE_UNREADABLE, uploadImageDataUrl } from '@/lib/om-image-src';
import { insertSymbolText, OM_SYMBOLS } from '@/lib/om-symbols';
import { renderPageTableHtml, renderSectionTableHtml } from '@/lib/om-preview-media';
import { useTablePrintContext } from './om-table-print-context';
import { OmTextColorPicker } from './OmTextColorPicker';
import {
  cellScope,
  cellStyleForKey,
  cellStyleState,
  cellToggleAnnouncement,
  clearCellFormatting,
  hasCellFormatting,
  setCellColor,
  toggleCellStyle,
  unclosedCellMark,
  unclosedMarkHint,
  type CellEdit,
  type CellScope,
  type CellStyleKind,
} from '@/lib/om-cell-format';
import { paletteBrandForTableBlue, textColorName } from '@/lib/om-text-palette';

export const CELL_FORMAT_HINT = 'Formatting shows as {b} codes while you edit.';

// The first-time hint shows once per browser session.
function formatHintSeen(): boolean {
  try {
    if (window.sessionStorage.getItem('om-cell-format-hint') === '1') return true;
    window.sessionStorage.setItem('om-cell-format-hint', '1');
    return false;
  } catch {
    return false;
  }
}

/**
 * A body cell's text field. The field always holds the stored text, marks included. While the cell is
 * not being edited and has formatting, the field is drawn over by the cell rendered as it prints (the
 * field stays in place, invisible, so a click or Tab still lands in it). Editing shows the raw text;
 * the cell may grow, downward only.
 */
function GrowingCell({
  value,
  onChange,
  className,
  style,
  editing,
  render,
  hintId,
}: {
  value: string;
  onChange: (next: string) => void;
  className: string;
  style?: { textAlign?: 'left' | 'center' | 'right' };
  /** The cell is active: show the raw text. */
  editing?: boolean;
  /** The cell's print HTML (undefined when it has no formatting); with it, the cell renders formatted while not editing. */
  render?: (value: string) => string | undefined;
  /** Id of the hidden "Formatting shows as {b} codes" text (aria-describedby). */
  hintId?: string;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const [focused, setFocused] = useState(false);
  const [hint, setHint] = useState<{ top: number; left: number } | null>(null);
  // Without `render` (table of contents cells) the field keeps the whole-cell bold behaviour: a cell
  // stored as {b}text{/b} edits as plain text in bold, and typing keeps the wrap.
  const legacy = !render;
  const bold = legacy && isWrappedBold(value);
  const shown = legacy ? unwrapBold(value) : value;
  const formatted = !legacy && hasCellFormatting(value);
  // An unclosed mark swaps the hint for one that says so, every time the cell is entered.
  const unclosed = formatted ? unclosedCellMark(value) : null;
  const hintText = unclosed ? unclosedMarkHint(unclosed) : CELL_FORMAT_HINT;
  const rendered = render && formatted && !editing && !focused ? render(value) : undefined;
  const showRendered = !!rendered;
  const fit = () => {
    const el = ref.current;
    if (!el) return;
    if (showRendered) {
      el.style.height = '100%';
      return;
    }
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  };
  const fitRef = useRef(fit);
  fitRef.current = fit;
  useEffect(fit, [shown, showRendered]);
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
      frame = requestAnimationFrame(() => fitRef.current());
    });
    observer.observe(el);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, []);
  useEffect(() => {
    if (!hint) return;
    const t = window.setTimeout(() => setHint(null), 4000);
    return () => window.clearTimeout(t);
  }, [hint]);
  const field = (
    <textarea
      ref={ref}
      rows={1}
      value={shown}
      onChange={(e) => onChange(legacy ? wrapBoldIf(e.target.value, bold) : e.target.value)}
      onFocus={(e) => {
        setFocused(true);
        if (formatted && (unclosed || !formatHintSeen())) {
          const r = e.currentTarget.closest('td')?.getBoundingClientRect() || e.currentTarget.getBoundingClientRect();
          setHint({ top: r.bottom + 2, left: r.left });
        }
      }}
      onBlur={() => {
        setFocused(false);
        setHint(null);
      }}
      onKeyDown={() => setHint(null)}
      aria-describedby={formatted && hintId ? hintId : undefined}
      className={`${className}${bold ? ' font-bold' : ''}${showRendered ? ' absolute inset-0 opacity-0' : ''}`}
      style={{ whiteSpace: 'pre-wrap', overflow: 'hidden', wordBreak: 'break-word', resize: 'none', textAlign: style?.textAlign }}
    />
  );
  // Cells that can format keep one structure, so the field is never remounted (and never loses focus).
  if (!render) return field;
  return (
    <div className="relative">
      {showRendered ? (
        <div
          aria-hidden
          data-cell-rendered=""
          className={`${className} pointer-events-none`}
          style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word', textAlign: style?.textAlign }}
          dangerouslySetInnerHTML={{ __html: rendered! }}
        />
      ) : null}
      {field}
      {formatted && hintId ? (
        <span id={hintId} className="sr-only">
          {hintText}
        </span>
      ) : null}
      {hint ? (
        <span
          role="tooltip"
          data-cell-format-hint=""
          className="fixed z-[65] whitespace-nowrap rounded border border-[#E5E7EB] bg-white px-1.5 py-0.5 text-[11px] text-[#4A4A4A] shadow-sm"
          style={{ top: hint.top, left: hint.left }}
        >
          {hintText}
        </span>
      ) : null}
    </div>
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
  /** The table cannot be deleted here (the Revision History table). */
  keepTable?: boolean;
  /** No Remove count: it would make the table an info table, which prints without its column headers. */
  keepColumnHeaders?: boolean;
  /**
   * The section's own items for the Section / Data modifiers menu (page before, text box, page
   * after, add section), listed first under Section modifiers; the Attachment Index follows them.
   */
  sectionItems?: TableMenuItem[];
  /** The template already prints the safety legend here (under 1.3), so no section legend. */
  templateLegend?: boolean;
  /** This section never prints (another section has its number, or every section under it is hidden), so a legend here never prints. */
  legendDropped?: boolean;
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
  keepTable = false,
  keepColumnHeaders = false,
  sectionItems = [],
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
  // Last table cell field the user was in, so the table's Symbol dropdown inserts at its caret.
  const lastCellRef = useRef<{ tableId: string; el: HTMLInputElement | HTMLTextAreaElement } | null>(null);
  // Table whose Symbol dropdown was used before any of its cells or its title was clicked.
  const [symbolHint, setSymbolHint] = useState<string | null>(null);
  // Table whose x₂ / x² are enabled: the one holding the last cell or title clicked.
  const [scriptTable, setScriptTable] = useState<string | null>(null);

  function rememberCell(tableId: string, target: EventTarget) {
    const el = target as HTMLInputElement | HTMLTextAreaElement;
    if (el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && el.type === 'text')) {
      lastCellRef.current = { tableId, el };
      setScriptTable(tableId);
    }
  }

  function rememberField(tableId: string, target: EventTarget) {
    rememberCell(tableId, target);
    // Any table field focus clears the hint, including one left up on another table.
    setSymbolHint(null);
  }

  /**
   * The active table cell: the one holding focus, or the last one clicked. `r` is the row (-1 for the
   * column header row) and `c` the column (-1 for a header-label row or the row-options column). Only
   * the active cell, row and column show their menu buttons; nothing is active when focus leaves the table.
   */
  const [activeCell, setActiveCell] = useState<{ t: string; r: number; c: number; narrow: boolean } | null>(null);
  const keyMenuAt = useRef(0);

  function cellOf(target: EventTarget | null): HTMLElement | null {
    return target instanceof Element ? (target.closest('[data-om-cell]') as HTMLElement | null) : null;
  }

  function markActive(tableId: string, el: HTMLElement | null) {
    if (!el) return;
    const [r, c] = (el.dataset.omCell || '').split(':').map(Number);
    const w = el.getBoundingClientRect().width;
    const narrow = w > 0 && w < 48;
    setActiveCell((a) => (a && a.t === tableId && a.r === r && a.c === c && a.narrow === narrow ? a : { t: tableId, r, c, narrow }));
  }

  // Focus or a press anywhere outside the active table (and outside its open menu) clears the active cell.
  useEffect(() => {
    if (!activeCell) return;
    const leave = (e: Event) => {
      const t = e.target;
      if (t instanceof Element && (t.closest('[data-om-edit-table]')?.getAttribute('data-om-edit-table') === activeCell.t || t.closest('[role="menu"]') || t.closest('[data-om-color-picker]'))) return;
      setActiveCell(null);
    };
    document.addEventListener('focusin', leave);
    document.addEventListener('mousedown', leave, true);
    return () => {
      document.removeEventListener('focusin', leave);
      document.removeEventListener('mousedown', leave, true);
    };
  }, [activeCell]);

  /** The menu a cell opens: its Cell options, a header's column menu, or the row's menu (header-label rows). */
  function menuButtonOf(el: HTMLElement): HTMLButtonElement | null {
    return (
      el.querySelector<HTMLButtonElement>(':scope > [data-cell-menu] button[aria-haspopup]') ||
      el.closest('tr')?.querySelector<HTMLButtonElement>('button[data-row-menu]') ||
      null
    );
  }

  /** Shift+F10 or the Menu key in a cell opens that cell's menu, with focus returning to the field. */
  function onTableMenuKey(tableId: string, e: KeyboardEvent): boolean {
    if (!((e.key === 'F10' && e.shiftKey) || e.key === 'ContextMenu')) return false;
    const el = cellOf(e.target);
    const btn = el && menuButtonOf(el);
    if (!el || !btn) return false;
    e.preventDefault();
    keyMenuAt.current = Date.now();
    markActive(tableId, el);
    openTableMenu(btn, { returnTo: e.target as HTMLElement });
    return true;
  }

  /** Right-click opens the cell's menu at the pointer; Shift+right-click keeps the browser's own menu. */
  function onTableContextMenu(tableId: string, e: ReactMouseEvent) {
    // The Menu key or Shift+F10 also fires contextmenu: the key handler already opened the menu.
    if (Date.now() - keyMenuAt.current < 600) {
      e.preventDefault();
      return;
    }
    if (e.shiftKey) return;
    const el = cellOf(e.target);
    const btn = el && menuButtonOf(el);
    if (!el || !btn) return;
    e.preventDefault();
    markActive(tableId, el);
    const field = el.querySelector<HTMLElement>('textarea, input[type="text"], input:not([type])');
    openTableMenu(btn, { at: { x: e.clientX, y: e.clientY }, returnTo: field });
  }

  // The x₂ / x² button lit for the field last selected in a table.
  const [cellScript, setCellScript] = useState<{ tableId: string; kind: RichScript } | null>(null);

  function readCellScript(tableId: string, target: EventTarget) {
    const el = target as HTMLInputElement | HTMLTextAreaElement;
    if (!(el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && el.type === 'text'))) return;
    const kind = fieldScriptAt(el.value, el.selectionStart ?? 0, el.selectionEnd ?? 0);
    setCellScript(kind ? { tableId, kind } : null);
  }

  /** x₂ / x² on the selection of the last cell or title of this table that was clicked. */
  function toggleCellScript(tableId: string, kind: RichScript) {
    const cell = lastCellRef.current;
    if (!cell || cell.tableId !== tableId || !cell.el.isConnected) {
      // The remembered field is gone (row or column removed): disable again, with the reason as the tooltip.
      setScriptTable(null);
      return;
    }
    setSymbolHint(null);
    const { el } = cell;
    const next = toggleFieldScript(el.value, el.selectionStart ?? el.value.length, el.selectionEnd ?? el.value.length, kind);
    typeIntoField(el, next.text, next.start, next.end);
    readCellScript(tableId, el);
  }

  // Text formatting in body cells: Bold, Italic, Underline, Text color and Clear formatting on the
  // selection, or on the whole cell when nothing is selected. Each toggle is announced once.
  const [announce, setAnnounce] = useState({ text: '', n: 0 });
  const [picker, setPicker] = useState<{ el: HTMLTextAreaElement; anchor: HTMLElement; scope: CellScope; current: string | null | undefined; start: number; end: number } | null>(null);
  const brand = paletteBrandForTableBlue(headerBlue);

  /** The text field of a body cell (not a header, label or choice field), from an event target. */
  function bodyCellField(target: EventTarget | null): HTMLTextAreaElement | null {
    if (!(target instanceof HTMLTextAreaElement)) return null;
    const [r, c] = (cellOf(target)?.dataset.omCell || '').split(':').map(Number);
    return r >= 0 && c >= 0 ? target : null;
  }

  function cellFieldAt(tableId: string, r: number, c: number): HTMLTextAreaElement | null {
    const host = rootRef.current?.querySelector(`[data-om-edit-table="${tableId}"] [data-om-cell="${r}:${c}"]`);
    return host?.querySelector<HTMLTextAreaElement>('textarea') || null;
  }

  const scopeOf = (el: HTMLTextAreaElement) => cellScope(el.value, el.selectionStart ?? 0, el.selectionEnd ?? 0);

  // Writes the way typing does (the field's own onChange saves it) and puts the selection back.
  function putCellEdit(el: HTMLTextAreaElement, next: CellEdit) {
    if (next.text !== el.value) typeIntoField(el, next.text, next.start, next.end);
    else {
      el.focus();
      el.setSelectionRange(next.start, next.end);
    }
  }

  function toggleCellText(el: HTMLTextAreaElement, kind: CellStyleKind) {
    const scope = scopeOf(el);
    if (!cellStyleState(el.value, scope).some) return;
    const next = toggleCellStyle(el.value, scope, kind);
    putCellEdit(el, next);
    setAnnounce((a) => ({ text: cellToggleAnnouncement(kind, next.on, scope), n: a.n + 1 }));
  }

  function closePicker(apply?: { hex: string | null }, refocus = true) {
    const p = picker;
    setPicker(null);
    if (!p || !p.el.isConnected) return;
    if (apply) putCellEdit(p.el, setCellColor(p.el.value, p.scope, apply.hex));
    else if (refocus) {
      p.el.focus();
      p.el.setSelectionRange(p.start, p.end);
    }
  }

  const isMac = () => typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent || '');

  function colorSwatch(hex: string | null | undefined) {
    return hex ? (
      <span className="inline-block h-[10px] w-[10px] rounded-full" style={{ backgroundColor: hex }} />
    ) : (
      <span className="inline-block h-[10px] w-[10px] rounded-full border border-[#4A4A4A]" />
    );
  }

  /** The Text group of a body cell's Cell options, read from the field's selection as the menu opens. */
  function cellTextItems(tableId: string, r: number, c: number): TableMenuItem[] {
    const el = cellFieldAt(tableId, r, c);
    const raw = el?.value ?? '';
    const scope = el ? scopeOf(el) : { selection: false, from: 0, to: 0 };
    const st = cellStyleState(raw, scope);
    const mac = isMac();
    const style = (kind: CellStyleKind, label: string, letter: string): TableMenuItem => ({
      kind: 'check',
      label,
      checked: st.some && st[kind],
      disabled: !el || !st.some,
      shortcut: mac ? `⌘${letter}` : `Ctrl+${letter}`,
      keys: mac ? `Meta+${letter}` : `Control+${letter}`,
      onSelect: () => {
        if (el) toggleCellText(el, kind);
      },
    });
    const colorName = st.color === undefined ? 'Mixed' : textColorName(st.color, brand);
    return [
      { kind: 'note', label: scope.selection ? 'Applies to selected text' : 'Applies to whole cell' },
      style('b', 'Bold', 'B'),
      style('i', 'Italic', 'I'),
      style('u', 'Underline', 'U'),
      {
        label: 'Text color…',
        icon: colorSwatch(st.color),
        ariaLabel: `Text color, ${colorName}`,
        disabled: !el || !st.some,
        onSelect: () => {
          if (!el) return;
          const anchor = (el.closest('td') as HTMLElement | null) || el;
          setPicker({ el, anchor, scope, current: st.color, start: el.selectionStart ?? 0, end: el.selectionEnd ?? 0 });
        },
      },
      {
        label: 'Clear formatting',
        disabled: !el || !st.formatted,
        reason: el && st.some && !st.formatted ? 'No formatting' : undefined,
        onSelect: () => {
          if (el) putCellEdit(el, clearCellFormatting(el.value, scope));
        },
      },
    ];
  }

  function onCellKeyDown(tableId: string, e: KeyboardEvent) {
    const style = cellStyleForKey(e);
    if (style) {
      const el = bodyCellField(e.target);
      if (!el) return;
      e.preventDefault();
      toggleCellText(el, style);
      return;
    }
    const kind = scriptForKey(e);
    if (!kind) return;
    const el = e.target as HTMLElement;
    if (!(el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && el.type === 'text'))) return;
    e.preventDefault();
    rememberCell(tableId, el);
    toggleCellScript(tableId, kind);
  }

  function insertCellSymbol(tableId: string, symbol: string) {
    const cell = lastCellRef.current;
    if (!cell || cell.tableId !== tableId || !cell.el.isConnected) {
      // Nothing in this table was clicked last (or it was in another table): say so instead of doing nothing.
      setSymbolHint(tableId);
      return;
    }
    setSymbolHint(null);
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
  const setSafetyLegend = useSetSafetyLegend();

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
    // A locked index is never edited from here: rows go to an unlocked one (the button is off when all are locked).
    const existing = media.tables.find((t) => t.variant === 'toc' && !isTableLocked(t));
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
        t = mergesForRowDelete(t, rowIdx);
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
    return (
      <div key={img.id} className="border border-dashed border-gray-300 rounded p-2 text-[11px]">
        <div className="flex items-center gap-2 mb-1">
          <MoveButtons index={index} />
          <span className="text-[10px] font-semibold text-gray-500 uppercase">Image</span>
        </div>
        <span className="block mb-1">
          <ScriptTextInput
            value={img.caption}
            onChange={(caption) =>
              emit({
                ...media,
                images: media.images.map((i) => (i.id === img.id ? { ...i, caption } : i)),
              })
            }
            className="flex-1 min-w-0 text-xs px-2 py-1 border border-gray-300 rounded"
          />
        </span>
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

  /** Lock or unlock a table, then put focus on the button that replaces the one just clicked. */
  function setTableLock(tbl: SectionTable, on: boolean) {
    pendingLockFocus.current = { id: tbl.id, role: on ? 'unlock' : 'lock' };
    updateTable(tbl.id, withTableLocked(tbl, on));
  }

  /** A locked table: drawn by the same renderer print uses, with only the Locked chip and its Unlock. */
  function renderLockedTable(tbl: SectionTable) {
    const html = tablePrint?.page
      ? renderPageTableHtml(tbl, headerBlue)
      : renderSectionTableHtml(tbl, headerBlue, tablePrint?.captionFor?.(tbl.id));
    return (
      <div key={tbl.id} data-table-locked={tbl.id} className="border border-gray-300 rounded overflow-x-auto">
        <div className="flex items-center justify-end gap-2 px-2 py-1.5 bg-gray-100 border-b">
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
    if (isTableLocked(tbl)) return renderLockedTable(tbl);
    const isToc = tbl.variant === 'toc';
    const widths = resolvedColWidths(tbl.headers, tbl.colWidths);
    const kinds = syncedRowKinds(tbl);
    const colCount = Math.max(tbl.headers.length, 1);
    const lift = Boolean(tbl.bannerAbove && (kinds[0] === 'header' || kinds[0] === 'title'));
    const merged = tableMergeLayout(tbl);
    const act = activeCell?.t === tbl.id ? activeCell : null;
    const rowActive = (ri: number) => act !== null && act.r === ri;
    const cellActive = (ri: number, ci: number) => act !== null && act.r === ri && act.c === ci;
    // The active cell's 2px blue outline, drawn over the cell (and its fields) without moving anything.
    const outline = <span aria-hidden data-active-outline="" className="pointer-events-none absolute inset-0 z-[1] shadow-[inset_0_0_0_2px_#1565A3]" />;
    // A formatted cell as it prints (the same formatter print uses), only for cells with formatting marks.
    const cellRender = (rest: string, align: 'left' | 'center' | 'right') =>
      hasCellFormatting(rest) ? formatRichText(rest, { linkColor: headerBlue, ...(align === 'left' ? {} : { align }) }) : undefined;
    return (
      <div key={tbl.id} className="border border-gray-300 rounded overflow-x-auto">
        <div className="flex items-center gap-2 px-2 py-1.5 bg-gray-100 border-b">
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
                  label: 'Title rows left-aligned',
                  checked: tbl.titleAlign === 'left',
                  onSelect: () => updateTable(tbl.id, withTableOptions(tbl, { titleAlign: tbl.titleAlign === 'left' ? undefined : 'left' })),
                },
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
          <select
            defaultValue=""
            aria-label="Symbol"
            title="Insert a symbol at the cursor in the last cell or title of this table you clicked"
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
          {/* Attachment Index tables print their text plain, so they get no x₂ / x² (nor the shortcuts). */}
          {!isToc ? (
          <span
            data-cell-script-group={tbl.id}
            data-tip={scriptTable === tbl.id ? undefined : SCRIPT_CELL_HINT}
            className={`relative inline-flex items-center gap-2${scriptTable === tbl.id ? '' : ` ${OM_DISABLED_TIP}`}`}
          >
          {(['sub', 'sup'] as const).map((kind) => {
            const ready = scriptTable === tbl.id;
            const on = ready && cellScript?.tableId === tbl.id && cellScript.kind === kind;
            return (
              <button
                key={kind}
                type="button"
                data-cell-script={kind}
                aria-pressed={on}
                aria-label={kind === 'sub' ? 'Subscript' : 'Superscript'}
                disabled={!ready}
                title={ready ? `${SCRIPT_TITLE[kind]}, in the last cell or title of this table you clicked` : undefined}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => toggleCellScript(tbl.id, kind)}
                className={`inline-flex items-center justify-center h-6 w-6 text-[10px] rounded border disabled:opacity-40 disabled:cursor-not-allowed ${
                  on ? OM_TOGGLE_PRESSED : OM_TOGGLE_IDLE
                }`}
              >
                <ScriptGlyph kind={kind} />
              </button>
            );
          })}
          </span>
          ) : null}
          {symbolHint === tbl.id ? (
            <span role="status" className="text-[10px] text-amber-800">
              Click a cell or the title of this table first, then pick the symbol.
            </span>
          ) : null}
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
            className="text-[10px] px-2 py-0.5 rounded border border-red-200 text-red-600"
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
        />
        <div className="flex justify-center bg-white">
        <span id={`${tbl.id}-cell-hint`} className="sr-only">
          Press Shift+F10 in a cell for cell options.
        </span>
        <table
          data-om-edit-table={tbl.id}
          aria-describedby={`${tbl.id}-cell-hint`}
          onFocus={(e) => {
            rememberField(tbl.id, e.target);
            markActive(tbl.id, cellOf(e.target));
          }}
          onMouseDown={(e) => markActive(tbl.id, cellOf(e.target))}
          onContextMenu={(e) => onTableContextMenu(tbl.id, e)}
          onSelect={(e) => readCellScript(tbl.id, e.target)}
          onKeyDown={(e) => {
            if (onTableMenuKey(tbl.id, e) || isToc) return;
            onCellKeyDown(tbl.id, e);
          }}
          className="text-[11px] border-collapse"
          style={{ tableLayout: 'fixed', width: `${resolvedTableWidth(tbl.widthPct)}%` }}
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
                  data-om-cell="0:-1"
                  className="p-0 relative"
                  style={{ backgroundColor: kinds[0] === 'title' ? '#fff' : headerBlue }}
                >
                  {cellActive(0, -1) ? outline : null}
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
                    placeholder={kinds[0] === 'title' ? (tbl.titleAlign === 'left' ? 'Title…' : 'Centered title…') : 'Procedure name…'}
                    className={`w-full ${kinds[0] === 'title' && tbl.titleAlign === 'left' ? 'text-left' : 'text-center'} px-2 py-1.5 focus:outline-none ${
                      kinds[0] === 'title' ? 'text-gray-900 bg-white' : 'bg-transparent text-white'
                    }`}
                  />
                </td>
                <td
                  data-om-cell="0:-1"
                  className="text-center align-middle w-[44px] px-1"
                  style={{ backgroundColor: kinds[0] === 'title' ? '#fff' : headerBlue }}
                >
                  <TableMenu
                    label="Row options"
                    rowMenuKey={`${tbl.id}:0`}
                    cell={{ hidden: !rowActive(0), describe: 'Row 1' }}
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
                  data-om-cell={`-1:${i}`}
                  className="text-white font-semibold px-2 py-1.5 relative"
                  style={{ backgroundColor: headerBlue }}
                >
                  {cellActive(-1, i) ? outline : null}
                  <input
                    type="text"
                    value={unwrapBold(h)}
                    onChange={(e) => {
                      const headers = tbl.headers.map((x, xi) => (xi === i ? wrapBoldIf(e.target.value, isWrappedBold(h)) : x));
                      updateTable(tbl.id, { ...tbl, headers });
                    }}
                    className={`w-full bg-transparent text-white text-center focus:outline-none ${isWrappedBold(h) ? 'font-bold' : 'font-semibold'}`}
                  />
                  <span data-cell-menu="" className="absolute right-[3px] bottom-[3px] inline-flex">
                    <TableMenu
                      label={`Column ${i + 1} options`}
                      colMenuKey={`${tbl.id}:${i}`}
                      cell={{ hidden: !(act !== null && act.c === i), describe: `Column ${i + 1}` }}
                      tone="dark"
                      items={[
                        {
                          kind: 'check',
                          label: 'Bold',
                          checked: isWrappedBold(h),
                          onSelect: () => {
                            const headers = tbl.headers.map((x, xi) => (xi === i ? toggleWrappedBold(h) : x));
                            updateTable(tbl.id, { ...tbl, headers });
                          },
                        },
                        { kind: 'separator' },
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
                  </span>
                </th>
              ))}
              <th
                className="text-white text-[10px] font-semibold px-1 py-1.5 w-[44px]"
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
                      data-om-cell={`${ri}:-1`}
                      className="p-0 relative"
                      style={{ backgroundColor: titleRow ? '#fff' : headerBlue }}
                    >
                      {cellActive(ri, -1) ? outline : null}
                      <input
                        type="text"
                        value={unwrapBold(row[0] || '')}
                        onChange={(e) => updateHeaderLabel(tbl.id, ri, wrapBoldIf(e.target.value, isWrappedBold(row[0] || '')))}
                        placeholder={titleRow ? (tbl.titleAlign === 'left' ? 'Title…' : 'Centered title…') : 'Procedure name…'}
                        className={`w-full ${titleRow && tbl.titleAlign === 'left' ? 'text-left' : 'text-center'} px-2 py-1.5 focus:outline-none ${
                          isWrappedBold(row[0] || '') ? 'font-bold' : 'font-semibold'
                        } ${titleRow ? 'text-gray-900 bg-white' : 'bg-transparent text-white'}`}
                      />
                    </td>
                    <td
                      data-om-cell={`${ri}:-1`}
                      className="text-center align-middle w-[44px] px-1"
                      style={{ backgroundColor: titleRow ? '#fff' : headerBlue }}
                    >
                      <TableMenu
                        label="Row options"
                        rowMenuKey={`${tbl.id}:${ri}`}
                        cell={{ hidden: !rowActive(ri), describe: `Row ${ri + 1}` }}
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
                          titleRow ? 'Delete title row' : 'Delete header',
                          [
                            {
                              kind: 'check',
                              label: 'Bold',
                              checked: isWrappedBold(row[0] || ''),
                              onSelect: () => updateHeaderLabel(tbl.id, ri, toggleWrappedBold(row[0] || '')),
                            },
                            // White text on the brand fill: no text colour there.
                            ...(titleRow
                              ? []
                              : [{ label: 'Text color…', icon: colorSwatch(null), disabled: true, reason: 'Not on header rows', onSelect: () => {} }]),
                          ]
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
                    return (
                    <td key={ci} rowSpan={span} data-om-cell={`${ri}:${ci}`} className="border border-gray-200 p-0 align-top relative">
                      {cellActive(ri, ci) ? outline : null}
                      {(parsed.rest.trim() || !parsed.choices.length) && (
                        <GrowingCell
                          value={parsed.rest}
                          onChange={(next) => writeCell(next, parsed.choices)}
                          className="w-full px-2 py-1 text-[11px] block focus:outline-none"
                          style={{ textAlign: align }}
                          editing={cellActive(ri, ci)}
                          render={isToc ? undefined : (v) => cellRender(v, align)}
                          hintId={`${tbl.id}-${ri}-${ci}-format-hint`}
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
                      {/* Over the cell's bottom-right corner, taking no room; outside it when the cell is too narrow. */}
                      <span
                        data-cell-menu=""
                        className={`absolute inline-flex ${
                          cellActive(ri, ci) && act?.narrow ? 'right-[-27px] bottom-[3px] z-[3]' : 'right-[3px] bottom-[3px]'
                        }`}
                      >
                        <TableMenu
                          label="Cell options"
                          cell={{
                            hidden: !cellActive(ri, ci),
                            tabbable: false,
                            tooltip: 'Cell options (Shift+F10)',
                            describe: `Row ${ri + 1}, column ${ci + 1}`,
                            returnFocus: (btn) => btn.closest('td')?.querySelector<HTMLElement>('textarea, input[type="text"], input:not([type])'),
                          }}
                          items={() => [
                            ...(isToc
                              ? [{ kind: 'check' as const, label: 'Bold', checked: isWrappedBold(parsed.rest), onSelect: () => writeCell(toggleWrappedBold(parsed.rest), parsed.choices) }]
                              : cellTextItems(tbl.id, ri, ci)),
                            { kind: 'separator' },
                            ...(['left', 'center', 'right'] as const).map((a) => ({
                              kind: 'check' as const,
                              label: `Align ${a}`,
                              checked: align === a,
                              onSelect: () => setCellAlign(tbl.id, ri, ci, a),
                            })),
                            { kind: 'separator' },
                            { label: 'Add choice', onSelect: () => writeCell(parsed.rest, [...parsed.choices, { on: false, label: '' }]) },
                            { label: 'Merge with cell below', disabled: !canMergeDown(tbl, ri, ci), onSelect: () => updateTable(tbl.id, mergeDown(tbl, ri, ci)) },
                            ...(span ? [{ label: 'Unmerge', onSelect: () => updateTable(tbl.id, unmergeCell(tbl, ri, ci)) }] : []),
                          ]}
                        />
                      </span>
                    </td>
                    );
                  })}
                  <td data-om-cell={`${ri}:-1`} className="border border-gray-200 text-center align-middle w-[44px]">
                    <TableMenu
                      label="Row options"
                      rowMenuKey={`${tbl.id}:${ri}`}
                      cell={{ hidden: !rowActive(ri), describe: `Row ${ri + 1}` }}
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
                <div className="flex items-center gap-2 mb-1">
                  <MoveButtons index={index} />
                </div>
                <div className="min-w-0">
                  {renderTextBox ? (
                    renderTextBox(box)
                  ) : (
                    <div className="text-[11px] text-gray-600 border border-dashed border-gray-300 rounded px-2 py-1 truncate">
                      Text box: {box.content || '(empty)'}
                    </div>
                  )}
                </div>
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
                  // Only the HMI section has plates (not one of the menu's listed items).
                  ...(showHmiPlateAdd && onAddHmiPlate ? [{ label: 'Add HMI plate', onSelect: onAddHmiPlate, ...unavailable(busyReason) }] : []),
                ]}
              />
              <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={onFileSelected} />
            </>
          )}
        </div>
      )}
      <span aria-live="polite" className="sr-only" data-cell-format-status="">
        {announce.text ? `${announce.text}${announce.n % 2 ? '' : '\u00a0'}` : ''}
      </span>
      {picker ? (
        <OmTextColorPicker
          anchor={picker.anchor}
          brand={brand}
          context="cell"
          current={picker.current}
          onApply={(hex) => closePicker({ hex })}
          onClose={(refocus) => closePicker(undefined, refocus)}
        />
      ) : null}
    </div>
  );
}
