

import { brandTableBlue, WET_DEEP_BLUE } from './brand-logos';
import { mergesForColumnDelete, mergesForRowDelete, mergesForRowSwap, type TableMerge } from './om-table-merge';
import { isUploadImageDataUrl } from './om-image-src';
import { OM_ATTACH_MAX_TOTAL_BYTES } from './om-publish-caps';


export const FLOWTRONEX_TABLE_BLUE = '#00468B';


export const WET_TABLE_BLUE = WET_DEEP_BLUE;


export const OM_FONT_STACK = "'Century Gothic', sans-serif";


export const DEFAULT_FIGURE_WIDTH_PCT = 50;

export const FIGURE_WIDTH_MIN = 10;
export const FIGURE_WIDTH_MAX = 200;

export const FIGURE_SIZE_PRESETS: { label: string; pct: number }[] = [
  { label: '25%', pct: 25 },
  { label: '50%', pct: 50 },
  { label: '75%', pct: 75 },
  { label: '100%', pct: 100 },
  { label: '150%', pct: 150 },
];

/** Attachments are limited to 45 MB per book (what Generate PDF can take); one PDF likewise. */
export const PDF_ATTACH_MAX_BYTES = OM_ATTACH_MAX_TOTAL_BYTES;
export const PDF_ATTACH_MAX_TOTAL_BYTES = OM_ATTACH_MAX_TOTAL_BYTES;
export const PDF_ATTACH_WARN_BYTES = 40 * 1024 * 1024;
export const DRAFT_DATAURL_MAX_CHARS = 2_500_000;

export const PDF_PACK_SECTION_IDS = ['s6', 's7', 's8', 's9', 's10', 's11'] as const;

export function isPdfPackSection(fieldId: string): boolean {
  return (PDF_PACK_SECTION_IDS as readonly string[]).includes(fieldId);
}

export function tableHeaderBlue(projectType: string): string {
  return brandTableBlue(projectType);
}

export interface SectionImage {
  id: string;
  dataUrl: string;
  caption: string;
  
  widthPercent?: number;
  
  placement?: 'before' | 'after';
  /** Page break: the figure starts on a new page in print and both PDFs (absent: off). */
  startOnNewPage?: boolean;
}


export type TableRowKind = 'data' | 'header' | 'title';
export type { TableMerge };

export interface SectionTable {
  id: string;
  headers: string[];
  rows: string[][];
  title?: string;
  colWidths?: number[];
  
  widthPct?: number;
  
  cellAlign?: ('left' | 'center' | 'right')[][];
  variant?: 'grid' | 'toc' | 'info';
  
  rowKinds?: TableRowKind[];
  /** Vertically merged cells (see om-table-merge); absent when none. */
  merges?: TableMerge[];
  
  bannerAbove?: boolean;
  /** Title rows start at the left edge (absent: centered). */
  titleAlign?: 'left';
  /** Compact rows, outer border and the header row only, a rule above each title row (absent: full grid). */
  tableStyle?: 'checklist';
  /** Start the table, with its heading, on a new page when it does not fit (absent: flows across pages). */
  keepTogether?: boolean;
  /** Page break: the table starts on a new page in print and both PDFs (absent: off). */
  startOnNewPage?: boolean;
  /** false: no "Table M-N" caption and no number used; later tables close up (absent: numbered). */
  numbered?: boolean;
  /** Locked in the builder: shown as a plain fixed table, no editing controls. Print is not affected. */
  locked?: boolean;
  /**
   * Attachment Index (toc) only: parallel to `rows`, the pdf attachment id for a data row.
   * null / absent = hand-typed row. Length is kept in sync with rows (see syncedRowPdfIds).
   */
  rowPdfIds?: (string | null)[];
  /**
   * Optional per-cell image dataUrls, parallel to `rows`. Same storage as figures (draft dataUrl).
   * Absent on existing tables and never backfilled on open. Not stored in images[].
   */
  cellImages?: (string | null)[][];
  /**
   * Which columns take a cell image, by index. Set when an Image table is inserted.
   * Not backfilled on open. Follows the column, not the header text.
   */
  imageCols?: boolean[];
}

/** Print cap for a screenshot in a table cell, the same as HMI plates. */
export const CELL_IMAGE_MAX_HEIGHT = '3.8in';

const IMAGE_HEADER_RE = /^\s*image\s*$/i;
const NO_HEADER_RE = /^\s*no\.?\s*$/i;

export function isImageColumnHeader(header: string | undefined): boolean {
  return IMAGE_HEADER_RE.test(header || '');
}

/** True for the Image table's image column, even after the header is renamed. */
export function isImageColumn(
  tbl: Pick<SectionTable, 'headers' | 'cellImages' | 'imageCols'>,
  col: number
): boolean {
  if (col < 0) return false;
  if (Array.isArray(tbl.imageCols) && tbl.imageCols.length) return tbl.imageCols[col] === true;
  if (isImageColumnHeader(tbl.headers?.[col])) return true;
  return (tbl.cellImages || []).some((row) => typeof row?.[col] === 'string' && !!row[col]);
}

function syncedImageCols(tbl: SectionTable, headers = tbl.headers): boolean[] | undefined {
  if (!tbl.imageCols) return undefined;
  const n = Math.max(headers.length, 1);
  return Array.from({ length: n }, (_, i) => tbl.imageCols![i] === true);
}

export type TableOptions = Pick<SectionTable, 'titleAlign' | 'tableStyle' | 'keepTogether' | 'numbered' | 'startOnNewPage'>;

/** Sets table options; an option set to undefined is removed so the table prints as it did without it. */
export function withTableOptions(tbl: SectionTable, patch: TableOptions): SectionTable {
  const next: SectionTable = { ...tbl, ...patch };
  (Object.keys(patch) as (keyof TableOptions)[]).forEach((k) => {
    if (patch[k] === undefined) delete next[k];
  });
  return next;
}

/** Only a stored `true` locks a table (a stored string such as 'false' does not). */
export function isTableLocked(tbl: Pick<SectionTable, 'locked'> | null | undefined): boolean {
  return tbl?.locked === true;
}

/** The table with the lock on, or with the flag removed (so an unlocked table is stored as before). */
export function withTableLocked<T extends SectionTable>(tbl: T, on: boolean): T {
  const next = { ...tbl };
  if (on) next.locked = true;
  else delete next.locked;
  return next;
}

export type SafetyAlertType =
  | 'WARNING'
  | 'CAUTION'
  | 'NOTE'
  | 'DANGER'
  | 'CHECK'
  | 'DONT'
  | 'ATTENTION';

export interface SectionSafetyAlert {
  id: string;
  type: SafetyAlertType;
  message: string;
}

/** Reference to the PDF in the private Blob store (bytes are not kept in drafts). */
export interface SectionPdfBlobRef {
  pathname: string;
  size: number;
}

export interface SectionPdfAttachment {
  id: string;
  fileName: string;
  dataUrl: string;
  byteSize: number;
  /** Read once at attach time; null when it could not be read. */
  pageCount?: number | null;
  /** Set when the PDF was stored in Blob; draft save keeps this instead of the bytes. */
  blob?: SectionPdfBlobRef;
}

export interface HmiPlate {
  id: string;
  title: string;
  description: string;
  dataUrl: string;
  alerts?: SectionSafetyAlert[];
}

export const SAFETY_ALERT_DEFS: Record<
  SafetyAlertType,
  { label: string; definition: string; iconBg: string; iconColor: string; border: string }
> = {
  WARNING: {
    label: 'WARNING',
    definition:
      'An operation, procedure, practice, or condition which if not strictly observed could result in injury, death, or long-term health hazards to personnel.',
    iconBg: '#F5C518',
    iconColor: '#1a1a1a',
    border: '#1a1a1a',
  },
  CAUTION: {
    label: 'CAUTION',
    definition:
      'An operation, procedure, practice, or condition which if not strictly observed could result in minor or moderate injury or damage to equipment.',
    iconBg: '#E53935',
    iconColor: '#ffffff',
    border: '#1a1a1a',
  },
  NOTE: {
    label: 'NOTE',
    definition:
      'An operation, procedure or condition which is essential to observe for proper operation of equipment.',
    iconBg: '#1E88E5',
    iconColor: '#ffffff',
    border: '#1a1a1a',
  },
  DANGER: {
    label: 'DANGER',
    definition: 'Dangerous or energized machine or equipment.',
    iconBg: '#F57C00',
    iconColor: '#ffffff',
    border: '#1a1a1a',
  },
  CHECK: {
    label: 'SAFETY CHECK ITEM',
    definition: 'An item that must be checked and confirmed before continuing.',
    iconBg: '#ffffff',
    iconColor: '#111111',
    border: '#111111',
  },
  DONT: {
    label: "DON'T DO THIS",
    definition: 'An action that must not be performed.',
    iconBg: '#ffffff',
    iconColor: '#111111',
    border: '#111111',
  },
  ATTENTION: {
    label: 'SPECIAL ATTENTION',
    definition: 'An item that requires special attention.',
    iconBg: '#ffffff',
    iconColor: '#111111',
    border: '#111111',
  },
};

export const SAFETY_ALERT_TYPES: SafetyAlertType[] = [
  'WARNING',
  'CAUTION',
  'NOTE',
  'DANGER',
  'CHECK',
  'DONT',
  'ATTENTION',
];

/**
 * A section's block order. 'box' refs place the section's text boxes among its alerts and tables.
 * A section whose order has no 'box' ref prints its text boxes after the body text, as before.
 */
export type MediaBlockKind = 'alert' | 'table' | 'image' | 'box';

export type MediaBlockRef = { kind: MediaBlockKind; id: string };

export type TextAlign = 'left' | 'center' | 'right' | 'justify';

export function textAlignOf(value: unknown): TextAlign {
  return value === 'center' || value === 'right' || value === 'justify' ? value : 'left';
}

export interface SectionTextBox {
  id: string;
  content: string;
  align: TextAlign;
  border: boolean;
  
  widthPct?: number;
}

export function sectionTextBoxes(m: { textBoxes?: SectionTextBox[]; textBox?: SectionTextBox } | undefined): SectionTextBox[] {
  if (!m) return [];
  const list = Array.isArray(m.textBoxes) && m.textBoxes.length ? m.textBoxes : m.textBox ? [m.textBox] : [];
  return list.map((box, index) => ({
    id: box.id || `tb${index}`,
    content: box.content || '',
    align: textAlignOf(box.align),
    border: box.border !== false,
    ...(typeof box.widthPct === 'number' && !Number.isNaN(box.widthPct)
      ? { widthPct: Math.min(100, Math.max(40, Math.round(box.widthPct))) }
      : {}),
  }));
}

export interface SectionMedia {
  images: SectionImage[];
  tables: SectionTable[];
  alerts: SectionSafetyAlert[];
  pdfs?: SectionPdfAttachment[];
  hmiPlates?: HmiPlate[];
  
  blockOrder?: MediaBlockRef[];
  
  textBoxes?: SectionTextBox[];
  
  textBox?: SectionTextBox;
  
  bodyAlign?: TextAlign;
  
  pageFlow?: PageBlock[];
  /** Print the manual's safety legend at the top of this section's blocks (after its body text). */
  safetyLegend?: boolean;
  /**
   * After-body figures in blockOrder print in that order only after a real move
   * joins them (MoveButtons). Legacy books/presets may store image refs that main
   * ignored for print; those stay on the figure-after slot until this is true.
   */
  imagesJoined?: boolean;
  /** Page break: the section (from its heading) starts on a new page in print and both PDFs (absent: off). */
  startOnNewPage?: boolean;
}

/** Turns the page break on or off for a section, figure or table; off removes the flag, so the item stores what it did before. */
export function withStartOnNewPage<T extends { startOnNewPage?: boolean }>(item: T, on: boolean): T {
  const next = { ...item };
  if (on) next.startOnNewPage = true;
  else delete next.startOnNewPage;
  return next;
}

export type PageBlock = { kind: 'body' | 'box' | 'table' | 'image'; id: string };

export function pageFlowOf(m: SectionMedia | undefined): PageBlock[] {
  const boxes = sectionTextBoxes(m);
  const tables = m?.tables || [];
  const images = m?.images || [];
  const boxIds = new Set(boxes.map((box) => box.id));
  const tableIds = new Set(tables.map((table) => table.id));
  const imageIds = new Set(images.map((img) => img.id));
  const seen = new Set<string>();
  const out: PageBlock[] = [];
  const push = (item: PageBlock) => {
    const key = `${item.kind}:${item.id}`;
    if (seen.has(key)) return;
    if (item.kind === 'box' && !boxIds.has(item.id)) return;
    if (item.kind === 'table' && !tableIds.has(item.id)) return;
    if (item.kind === 'image' && !imageIds.has(item.id)) return;
    seen.add(key);
    out.push(item);
  };
  const saved = m?.pageFlow;
  if (Array.isArray(saved) && saved.length) saved.forEach((item) => item && push(item));
  else {
    push({ kind: 'body', id: 'body' });
    boxes.forEach((box) => push({ kind: 'box', id: box.id }));
  }
  if (!seen.has('body:body')) out.unshift({ kind: 'body', id: 'body' });
  boxes.forEach((box) => push({ kind: 'box', id: box.id }));
  tables.forEach((table) => push({ kind: 'table', id: table.id }));
  const missingBefore = images.filter((img) => img.placement === 'before' && !seen.has(`image:${img.id}`));
  const missingAfter = images.filter((img) => img.placement !== 'before' && !seen.has(`image:${img.id}`));
  if (missingBefore.length) {
    const bodyAt = out.findIndex((item) => item.kind === 'body');
    const at = bodyAt >= 0 ? bodyAt : 0;
    missingBefore.forEach((img, i) => out.splice(at + i, 0, { kind: 'image', id: img.id }));
  }
  if (missingAfter.length) {
    const tableAt = out.findIndex((item) => item.kind === 'table');
    const at = tableAt >= 0 ? tableAt : out.length;
    missingAfter.forEach((img, i) => out.splice(at + i, 0, { kind: 'image', id: img.id }));
  }
  return out;
}

export type MediaMap = Record<string, SectionMedia>;

export function emptyMedia(): SectionMedia {
  return { images: [], tables: [], alerts: [], pdfs: [], hmiPlates: [] };
}


export function defaultBlockOrder(m: SectionMedia): MediaBlockRef[] {
  const order: MediaBlockRef[] = [];
  // Alerts then tables only. After-body figures stay on the figure-after print
  // slot until the user moves one (joinAfterImagesForOrder); auto-listing them
  // here would append them after an existing non-image blockOrder and flip print.
  (m.alerts || []).forEach((a) => order.push({ kind: 'alert', id: a.id }));
  (m.tables || []).forEach((t) => order.push({ kind: 'table', id: t.id }));
  return order;
}


export function ensureBlockOrder(m: SectionMedia): MediaBlockRef[] {
  const boxes = sectionTextBoxes(m);
  const valid: Record<MediaBlockKind, Set<string>> = {
    alert: new Set((m.alerts || []).map((a) => a.id)),
    image: new Set((m.images || []).map((img) => img.id)),
    table: new Set((m.tables || []).map((t) => t.id)),
    box: new Set(boxes.map((box) => box.id)),
  };
  const seen = new Set<string>();
  const out: MediaBlockRef[] = [];

  const beforeImageIds = new Set(
    (m.images || []).filter((img) => img.placement === 'before').map((img) => img.id)
  );
  for (const ref of m.blockOrder || []) {
    if (!ref || (ref.kind !== 'alert' && ref.kind !== 'image' && ref.kind !== 'table' && ref.kind !== 'box')) continue;
    if (!ref.id || !valid[ref.kind].has(ref.id)) continue;
    // Before-body figures stay on the figure-placement path; do not list them here.
    if (ref.kind === 'image' && beforeImageIds.has(ref.id)) continue;
    const key = `${ref.kind}:${ref.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ kind: ref.kind, id: ref.id });
  }

  // Once a section orders any text box, every text box takes a place in the order (new ones at the end).
  // Same for after-body figures: only fill missing image refs when images are already ordered
  // (user joined via move). Never auto-append images onto a non-image-only blockOrder.
  const ordersBoxes = out.some((ref) => ref.kind === 'box');
  const ordersImages = out.some((ref) => ref.kind === 'image');
  const missing = [
    ...defaultBlockOrder(m),
    ...(ordersImages
      ? (m.images || [])
          .filter((img) => img.placement !== 'before')
          .map((img): MediaBlockRef => ({ kind: 'image', id: img.id }))
      : []),
    ...(ordersBoxes ? boxes.map((box): MediaBlockRef => ({ kind: 'box', id: box.id })) : []),
  ];
  for (const ref of missing) {
    const key = `${ref.kind}:${ref.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(ref);
  }

  return out;
}

/**
 * Print-native after-body order: after-figures, then alerts/tables/boxes from the
 * stored non-image blockOrder. Used to show MoveButtons before a figure has joined
 * blockOrder, and as the base for the first figure (or block) move.
 */
export function joinAfterImagesForOrder(m: SectionMedia): MediaBlockRef[] {
  const withoutImages: SectionMedia = {
    ...m,
    blockOrder: (m.blockOrder || []).filter((ref) => ref && ref.kind !== 'image'),
  };
  const rest = ensureBlockOrder(withoutImages);
  const afterImgs = (m.images || [])
    .filter((img) => img.placement !== 'before')
    .map((img): MediaBlockRef => ({ kind: 'image', id: img.id }));
  return [...afterImgs, ...rest];
}

/** Text boxes this section prints in its block order rather than after its body text. */
export function orderedTextBoxIds(m: SectionMedia | undefined): Set<string> {
  if (!m || !(m.blockOrder || []).some((ref) => ref && ref.kind === 'box')) return new Set();
  return new Set(ensureBlockOrder(m).filter((ref) => ref.kind === 'box').map((ref) => ref.id));
}

/** After-body figures this section prints from blockOrder rather than the figure-after slot. */
export function orderedImageIds(m: SectionMedia | undefined): Set<string> {
  // Legacy image refs in blockOrder (RO preset, older books) are ignored until a
  // move sets imagesJoined — same print as main's figure-after slot.
  if (!m || m.imagesJoined !== true) return new Set();
  if (!(m.blockOrder || []).some((ref) => ref && ref.kind === 'image')) return new Set();
  const afterIds = new Set(
    (m.images || []).filter((img) => img.placement !== 'before').map((img) => img.id)
  );
  return new Set(
    ensureBlockOrder(m)
      .filter((ref) => ref.kind === 'image' && afterIds.has(ref.id))
      .map((ref) => ref.id)
  );
}

/**
 * Block order the editor lists, matching print: blockOrder when after-figures
 * print from it, else the print-native order (after-figures first). Covers a
 * joined section whose figure was added after the join and never got a ref.
 */
export function editorBlockOrder(m: SectionMedia): MediaBlockRef[] {
  return orderedImageIds(m).size ? ensureBlockOrder(m) : joinAfterImagesForOrder(m);
}

/** Add a text box and put it (and any existing boxes, on first join) into blockOrder. */
export function appendOrderedTextBox(m: SectionMedia, box: SectionTextBox): SectionMedia {
  const existing = sectionTextBoxes(m);
  const textBoxes = [...existing, box];
  const prev = Array.isArray(m.blockOrder) ? m.blockOrder.filter((ref) => ref && ref.kind) : [];
  const hasBox = prev.some((ref) => ref.kind === 'box');
  // Keep alerts/images/tables where they are; on first box join, append every existing
  // box then the new one so orderedTextBoxIds engages for the whole set.
  const mediaOrder = ensureBlockOrder({ ...m, textBoxes: existing }).filter((ref) => ref.kind !== 'box');
  const blockOrder: MediaBlockRef[] = hasBox
    ? [...prev, { kind: 'box', id: box.id }]
    : [
        ...mediaOrder,
        ...existing.map((row): MediaBlockRef => ({ kind: 'box', id: row.id })),
        { kind: 'box', id: box.id },
      ];
  const withNew: SectionMedia = { ...m, textBox: undefined, textBoxes, blockOrder };
  return { ...withNew, blockOrder: ensureBlockOrder(withNew) };
}


export function moveMediaBlock(
  order: MediaBlockRef[],
  index: number,
  dir: -1 | 1
): MediaBlockRef[] {
  const next = order.slice();
  const j = index + dir;
  if (index < 0 || index >= next.length || j < 0 || j >= next.length) return next;
  const tmp = next[index];
  next[index] = next[j];
  next[j] = tmp;
  return next;
}

export function syncedRowKinds(tbl: Pick<SectionTable, 'rows' | 'rowKinds'>): TableRowKind[] {
  const n = (tbl.rows || []).length;
  const raw = tbl.rowKinds || [];
  const out: TableRowKind[] = [];
  for (let i = 0; i < n; i++) {
    if (raw[i] === 'header') out.push('header');
    else if (raw[i] === 'title') out.push('title');
    else out.push('data');
  }
  return out;
}

export function tableRowKind(tbl: Pick<SectionTable, 'rowKinds'>, index: number): TableRowKind {
  if (tbl.rowKinds?.[index] === 'header') return 'header';
  if (tbl.rowKinds?.[index] === 'title') return 'title';
  return 'data';
}

export interface CellChoice {
  on: boolean;
  label: string;
}

const CHECK_LINE = /^\{check:(on|off)\}(.*)$/;

export function parseCellChoices(text: string): { choices: CellChoice[]; rest: string } {
  const choices: CellChoice[] = [];
  const rest: string[] = [];
  String(text || '').split('\n').forEach((line) => {
    const match = CHECK_LINE.exec(line);
    if (match) choices.push({ on: match[1] === 'on', label: match[2] });
    else rest.push(line);
  });
  const joined = rest.join('\n');
  // Plain cells: keep every empty line (including several trailing Enter presses).
  // Choice cells: keep the old trim so the \n before {check:} stays a separator only.
  if (choices.length) return { choices, rest: joined.replace(/^\n+|\n+$/g, '') };
  return { choices, rest: joined };
}

export function serializeCell(rest: string, choices: CellChoice[]): string {
  const lines = choices.map((choice) => `{check:${choice.on ? 'on' : 'off'}}${choice.label}`);
  const body = String(rest || '');
  if (!lines.length) return body; // keep trailing empty lines (Enter at end of a cell)
  const trimmed = body.replace(/\n+$/g, '');
  if (!trimmed.trim()) return lines.join('\n');
  return `${trimmed}\n${lines.join('\n')}`;
}

/** One in-cell safety alert stored as `{alert:TYPE}message{/alert}` inside the cell string. */
export interface CellAlert {
  type: SafetyAlertType;
  message: string;
}

/** Ordered pieces of a cell body: plain/rich text and in-cell alerts. */
export type CellBodyPart =
  | { kind: 'text'; text: string }
  | { kind: 'alert'; type: SafetyAlertType; message: string };

function knownCellAlertType(raw: string): SafetyAlertType | null {
  return (SAFETY_ALERT_TYPES as readonly string[]).includes(raw) ? (raw as SafetyAlertType) : null;
}

/** Serialize one in-cell alert marker. */
export function serializeCellAlert(type: SafetyAlertType, message: string): string {
  return `{alert:${type}}${String(message || '')}{/alert}`;
}

/** True when the cell string holds at least one known-level in-cell alert marker. */
export function cellHasAlertMarker(text: string): boolean {
  return parseCellBody(String(text || '')).some((p) => p.kind === 'alert');
}

/**
 * Split a cell body (the `rest` from parseCellChoices) into text and alert parts in order.
 * Cells with no marker yield a single text part (or nothing when empty).
 */
export function parseCellBody(rest: string): CellBodyPart[] {
  const raw = String(rest || '');
  if (!raw) return [];
  const parts: CellBodyPart[] = [];
  let last = 0;
  const re = /\{alert:([A-Za-z0-9_]+)\}([\s\S]*?)\{\/alert\}/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(raw))) {
    if (m.index > last) parts.push({ kind: 'text', text: raw.slice(last, m.index) });
    const type = knownCellAlertType(m[1]);
    if (type) {
      parts.push({ kind: 'alert', type, message: m[2] });
    } else {
      // Unknown LEVEL: leave the wire text as-is (do not coerce to NOTE).
      parts.push({ kind: 'text', text: m[0] });
    }
    last = m.index + m[0].length;
  }
  if (last < raw.length) parts.push({ kind: 'text', text: raw.slice(last) });
  if (!parts.length) parts.push({ kind: 'text', text: raw });
  return parts;
}

/**
 * Plain text of a table cell for search / spell / issue-check corpora.
 * Runs parseCellChoices then parseCellBody so `{alert:…}` / `{check:…}` wire never
 * appears — only plain segments, alert messages, and choice labels.
 */
export function cellIndexText(cell: string): string {
  const { choices, rest } = parseCellChoices(String(cell ?? ''));
  let body = '';
  for (const p of parseCellBody(rest)) {
    body += p.kind === 'text' ? p.text : p.message;
  }
  const labels = choices.map((c) => c.label).filter((l) => String(l || '').trim());
  if (!labels.length) return body;
  if (!body.trim()) return labels.join('\n');
  return `${body.replace(/\n+$/g, '')}\n${labels.join('\n')}`;
}

/** Join text and alert parts back into a cell body string. */
export function serializeCellBody(parts: CellBodyPart[]): string {
  return parts
    .map((p) => (p.kind === 'text' ? p.text : serializeCellAlert(p.type, p.message)))
    .join('');
}

/**
 * Apply a text transform to each plain/rich segment only. Alert markers are never passed
 * through the transform, so bold wrap (and similar) cannot swallow a marker.
 */
export function mapCellBodyText(rest: string, mapText: (text: string) => string): string {
  const parts = parseCellBody(rest);
  if (!parts.some((p) => p.kind === 'alert')) return mapText(rest);
  return serializeCellBody(
    parts.map((p) => (p.kind === 'text' ? { kind: 'text' as const, text: mapText(p.text) } : p))
  );
}
export function headerRowCells(colCount: number, label = ''): string[] {
  const cols = Math.max(colCount, 1);
  return Array.from({ length: cols }, (_, i) => (i === 0 ? label : ''));
}

export function tableCellAlign(
  tbl: Pick<SectionTable, 'cellAlign'>,
  row: number,
  col: number
): 'left' | 'center' | 'right' {
  const a = tbl.cellAlign?.[row]?.[col];
  return a === 'center' || a === 'right' ? a : 'left';
}

/** Set one cell's alignment. Stores nothing when every cell ends up left-aligned. */
export function setTableCellAlign(tbl: SectionTable, row: number, col: number, align: 'left' | 'center' | 'right'): SectionTable {
  const grid = tbl.rows.map((r, ri) => r.map((_, ci) => tableCellAlign(tbl, ri, ci)));
  if (!grid[row]) return tbl;
  grid[row][col] = align;
  const used = grid.some((r) => r.some((a) => a !== 'left'));
  return { ...tbl, cellAlign: used ? grid : undefined };
}

/**
 * Align every body cell of a column (header and title rows are left as they are). The stored data is
 * the same as choosing that alignment in each of those cells one at a time.
 */
export function alignTableColumn(tbl: SectionTable, col: number, align: 'left' | 'center' | 'right'): SectionTable {
  const kinds = syncedRowKinds(tbl);
  const grid = tbl.rows.map((row, r) =>
    row.map((_, c) => (c === col && kinds[r] !== 'header' && kinds[r] !== 'title' ? align : tableCellAlign(tbl, r, c)))
  );
  const used = grid.some((row) => row.some((a) => a !== 'left'));
  return { ...tbl, cellAlign: used ? grid : undefined };
}

export function moveTableRow(tbl: SectionTable, index: number, dir: -1 | 1): SectionTable {
  const j = index + dir;
  if (index < 0 || j < 0 || index >= tbl.rows.length || j >= tbl.rows.length) return tbl;
  const rows = tbl.rows.slice();
  const kinds = syncedRowKinds(tbl);
  const tmp = rows[index];
  rows[index] = rows[j];
  rows[j] = tmp;
  const tk = kinds[index];
  kinds[index] = kinds[j];
  kinds[j] = tk;
  const align = (tbl.cellAlign || []).slice();
  if (align.length) {
    const ta = align[index];
    align[index] = align[j];
    align[j] = ta;
  }
  const pdfIds = (tbl.rowPdfIds || []).slice();
  if (pdfIds.length || tbl.variant === 'toc') {
    while (pdfIds.length < rows.length) pdfIds.push(null);
    const tp = pdfIds[index];
    pdfIds[index] = pdfIds[j];
    pdfIds[j] = tp;
  }
  const images = tbl.cellImages ? tbl.cellImages.slice() : undefined;
  if (images) {
    while (images.length < rows.length) images.push([]);
    const ti = images[index];
    images[index] = images[j];
    images[j] = ti;
  }
  const swapped = mergesForRowSwap(
    {
      ...tbl,
      rows,
      rowKinds: kinds,
      ...(align.length ? { cellAlign: align } : {}),
      ...(tbl.variant === 'toc' || (tbl.rowPdfIds && tbl.rowPdfIds.length)
        ? { rowPdfIds: pdfIds.slice(0, rows.length) }
        : {}),
      ...(images ? { cellImages: images } : {}),
    },
    Math.min(index, j)
  );
  return images ? withCellImages(swapped, swapped.cellImages) : swapped;
}

export function addTableColumn(tbl: SectionTable, label = 'Column'): SectionTable {
  const headers = [...tbl.headers, label];
  const rows = tbl.rows.map((row) => [...row, '']);
  const cellAlign = tbl.cellAlign?.map((row) => [...(row || []), 'left' as const]);
  const images = tbl.cellImages?.map((row) => [...(row || []), null]);
  const imageCols = tbl.imageCols ? [...syncedImageCols(tbl)!, false] : undefined;
  const next: SectionTable = {
    ...tbl,
    headers,
    rows,
    colWidths: equalColWidths(headers.length),
    ...(cellAlign ? { cellAlign } : {}),
    ...(images ? { cellImages: images } : {}),
    ...(imageCols ? { imageCols } : {}),
  };
  return images ? withCellImages(next, images) : next;
}

export function dropTableColumn(tbl: SectionTable, index: number): SectionTable {
  if (tbl.headers.length <= 1) return tbl;
  if (index < 0 || index >= tbl.headers.length) return tbl;
  tbl = mergesForColumnDelete(tbl, index);
  const headers = tbl.headers.filter((_, i) => i !== index);
  const rows = tbl.rows.map((row) => row.filter((_, i) => i !== index));
  const cellAlign = tbl.cellAlign?.map((row) => (row || []).filter((_, i) => i !== index));
  const images = tbl.cellImages?.map((row) => (row || []).filter((_, i) => i !== index));
  const imageCols = tbl.imageCols ? (syncedImageCols(tbl) || []).filter((_, i) => i !== index) : undefined;
  const next: SectionTable = {
    ...tbl,
    headers,
    rows,
    colWidths: equalColWidths(headers.length),
    ...(cellAlign ? { cellAlign } : {}),
    ...(images ? { cellImages: images } : {}),
    ...(imageCols ? { imageCols } : {}),
  };
  return images ? withCellImages(next, images) : next;
}

export function tableCellImage(tbl: Pick<SectionTable, 'cellImages'>, row: number, col: number): string {
  const src = tbl.cellImages?.[row]?.[col];
  return typeof src === 'string' && src.length ? src : '';
}

function cellImageSlot(v: string | null | undefined): string | null {
  if (typeof v === 'string' && v.length) return v;
  if (v === '') return '';
  if (v === undefined) return '';
  return null;
}

/** A grid sized to the table's rows and headers, or undefined when the field is absent. */
export function syncedCellImages(tbl: SectionTable): (string | null)[][] | undefined {
  if (!tbl.cellImages) return undefined;
  const cols = Math.max(tbl.headers.length, 1);
  return tbl.rows.map((_, ri) => {
    const src = tbl.cellImages?.[ri];
    const rowExists = Array.isArray(src);
    return Array.from({ length: cols }, (_, ci) => {
      if (!rowExists) return '';
      if (!(ci in src!) || src![ci] === undefined) return '';
      return cellImageSlot(src![ci]);
    });
  });
}

/**
 * Sets cellImages. The field stays omitted on tables that never had it and have
 * no pictures and no explicit removals. A `null` slot is a user removal; `''`
 * is a missing/stripped picture that fill may restore.
 */
export function withCellImages(tbl: SectionTable, grid: (string | null)[][] | undefined): SectionTable {
  const cols = Math.max(tbl.headers.length, 1);
  if (!grid && !tbl.cellImages) return tbl;
  const padded = tbl.rows.map((_, ri) => {
    const src = (grid || tbl.cellImages || [])[ri] || [];
    return Array.from({ length: cols }, (_, ci) => cellImageSlot(src[ci]));
  });
  const hasKept = padded.some((row) => row.some((v) => typeof v === 'string' && v.length));
  const hasRemoved = padded.some((row) => row.some((v) => v === null));
  const hasMissing = padded.some((row) => row.some((v) => v === ''));
  if (!hasKept && !hasRemoved && !hasMissing && !tbl.cellImages) return tbl;
  if (!hasKept && !hasRemoved && !hasMissing) {
    const next = { ...tbl };
    delete next.cellImages;
    return next;
  }
  return { ...tbl, cellImages: padded };
}

export function setTableCellImage(tbl: SectionTable, row: number, col: number, dataUrl: string | null): SectionTable {
  const cols = Math.max(tbl.headers.length, 1);
  if (row < 0 || row >= tbl.rows.length || col < 0 || col >= cols) return tbl;
  const grid = (syncedCellImages(tbl) || tbl.rows.map(() => Array.from({ length: cols }, () => null))).map((r) => r.slice());
  grid[row][col] = dataUrl && dataUrl.length ? dataUrl : null;
  return withCellImages(tbl, grid);
}

export function blankTableRow(tbl: SectionTable): string[] {
  const cols = Math.max(tbl.headers.length, 1);
  const blank = Array.from({ length: cols }, () => '');
  if (tbl.variant === 'toc' && cols >= 2) blank[cols - 1] = 'X';
  return blank;
}

function nextNoValue(tbl: SectionTable): string {
  if (!NO_HEADER_RE.test(tbl.headers[0] || '')) return '';
  const kinds = syncedRowKinds(tbl);
  let max = 0;
  let any = false;
  tbl.rows.forEach((row, i) => {
    if (kinds[i] !== 'data') return;
    const n = parseInt(String(row[0] || '').trim(), 10);
    if (!Number.isFinite(n)) return;
    any = true;
    if (n > max) max = n;
  });
  if (any) return String(max + 1);
  return String(tbl.rows.filter((_, i) => kinds[i] === 'data').length + 1);
}

/** Append a data, header, or title row, keeping cellImages / rowKinds / rowPdfIds in sync. */
export function appendTableRow(tbl: SectionTable, kind: TableRowKind = 'data'): SectionTable {
  const row = kind === 'data' ? blankTableRow(tbl) : headerRowCells(tbl.headers.length, '');
  if (kind === 'data') {
    const no = nextNoValue(tbl);
    if (no) row[0] = no;
  }
  const next: SectionTable = {
    ...tbl,
    rows: [...tbl.rows, row],
    rowKinds: [...syncedRowKinds(tbl), kind],
  };
  if (tbl.variant === 'toc' || (tbl.rowPdfIds && tbl.rowPdfIds.length)) {
    const pdfIds = (tbl.rowPdfIds || []).slice();
    while (pdfIds.length < tbl.rows.length) pdfIds.push(null);
    pdfIds.push(null);
    next.rowPdfIds = pdfIds;
  }
  if (!tbl.cellImages) return next;
  const images = (tbl.cellImages || []).slice();
  images.push(Array.from({ length: Math.max(tbl.headers.length, 1) }, () => null));
  return withCellImages(next, images);
}

export function removeTableRowAt(tbl: SectionTable, rowIdx: number): SectionTable {
  if (rowIdx < 0 || rowIdx >= tbl.rows.length) return tbl;
  tbl = mergesForRowDelete(tbl, rowIdx);
  const nextRows = tbl.rows.filter((_, i) => i !== rowIdx);
  const nextKinds = syncedRowKinds(tbl).filter((_, i) => i !== rowIdx);
  const nextAlign = (tbl.cellAlign || []).filter((_, i) => i !== rowIdx);
  const nextPdfIds = (tbl.rowPdfIds || []).filter((_, i) => i !== rowIdx);
  const nextImages = tbl.cellImages ? tbl.cellImages.filter((_, i) => i !== rowIdx) : undefined;
  if (!nextRows.length) {
    const blank: SectionTable = { ...tbl, rows: [blankTableRow(tbl)], rowKinds: ['data'], cellAlign: [] };
    if (tbl.variant === 'toc') blank.rowPdfIds = [null];
    else delete blank.rowPdfIds;
    delete blank.cellImages;
    return blank;
  }
  const next: SectionTable = { ...tbl, rows: nextRows, rowKinds: nextKinds, cellAlign: nextAlign };
  if (tbl.variant === 'toc' || (tbl.rowPdfIds && tbl.rowPdfIds.length)) next.rowPdfIds = nextPdfIds;
  return nextImages ? withCellImages(next, nextImages) : next;
}

export function getMedia(map: MediaMap, key: string): SectionMedia {
  const m = map[key];
  if (!m) return emptyMedia();
  return {
    images: m.images || [],
    tables: m.tables || [],
    alerts: m.alerts || [],
    pdfs: m.pdfs || [],
    hmiPlates: (m.hmiPlates || []).map((p) => ({
      ...p,
      alerts: p.alerts || [],
    })),
    ...(Array.isArray(m.blockOrder) ? { blockOrder: m.blockOrder } : {}),
    ...(sectionTextBoxes(m).length ? { textBoxes: sectionTextBoxes(m) } : {}),
    ...(m.bodyAlign && m.bodyAlign !== 'left' ? { bodyAlign: textAlignOf(m.bodyAlign) } : {}),
    ...(Array.isArray(m.pageFlow) ? { pageFlow: m.pageFlow } : {}),
    ...(m.safetyLegend === true ? { safetyLegend: true } : {}),
    ...(m.startOnNewPage === true ? { startOnNewPage: true } : {}),
    ...(m.imagesJoined === true
      ? { imagesJoined: true }
      : m.imagesJoined === false
        ? { imagesJoined: false }
        : {}),
  };
}

export function pdfHasPayload(p: SectionPdfAttachment): boolean {
  return !!(p.dataUrl && p.dataUrl.length > 32);
}

/** Bytes in this session, or a stored Blob reference that export can fetch. */
export function pdfIsAvailable(p: SectionPdfAttachment): boolean {
  return pdfHasPayload(p) || !!p.blob?.pathname;
}


/** Soft file-naming convention: Manufacturer-PartNumber-Description.pdf (≥3 hyphen segments). */
export function stampPdfNameLooksOk(fileName: string): boolean {
  const n = (fileName || '').trim();
  if (!/\.pdf$/i.test(n)) return false;
  const stem = n.replace(/\.pdf$/i, '');
  const parts = stem.split('-');
  return parts.length >= 3 && parts.every((part) => part.length > 0);
}

function maybeKeepDataUrl(dataUrl: string | undefined | null): string {
  if (!dataUrl) return '';
  if (dataUrl.length > DRAFT_DATAURL_MAX_CHARS) return '';
  if (!isUploadImageDataUrl(dataUrl)) return '';
  return dataUrl;
}

function sanitizePictureRecord<T>(item: T): T {
  if (!item || typeof item !== 'object') return item;
  const rec = item as T & { dataUrl?: unknown };
  if (!('dataUrl' in rec)) return item;
  return { ...rec, dataUrl: maybeKeepDataUrl(typeof rec.dataUrl === 'string' ? rec.dataUrl : '') };
}

function sanitizeSectionImages(media: Record<string, unknown>): Record<string, unknown> {
  const next = { ...media };
  if (Array.isArray(next.images)) next.images = next.images.map((img) => sanitizePictureRecord(img));
  if (Array.isArray(next.hmiPlates)) next.hmiPlates = next.hmiPlates.map((p) => sanitizePictureRecord(p));
  if (Array.isArray(next.tables)) {
    next.tables = next.tables.map((t) => {
      if (!t || typeof t !== 'object') return t;
      const tbl = t as SectionTable;
      return tbl.cellImages ? persistTableCellImages(tbl) : t;
    });
  }
  return next;
}

/** Tighten image validation on a draft payload before it is stored. Does not reshape other media. */
export function sanitizeBookImages<T extends Record<string, unknown>>(body: T): T {
  const next: Record<string, unknown> = { ...body };
  if (next.mediaMap && typeof next.mediaMap === 'object' && !Array.isArray(next.mediaMap)) {
    const map = next.mediaMap as Record<string, unknown>;
    const cleaned: Record<string, unknown> = {};
    Object.keys(map).forEach((key) => {
      const section = map[key];
      cleaned[key] =
        section && typeof section === 'object' && !Array.isArray(section)
          ? sanitizeSectionImages(section as Record<string, unknown>)
          : section;
    });
    next.mediaMap = cleaned;
  }
  if (next.cover && typeof next.cover === 'object' && !Array.isArray(next.cover)) {
    const cover = { ...(next.cover as Record<string, unknown>) };
    if ('systemImageDataUrl' in cover) cover.systemImageDataUrl = maybeKeepDataUrl(String(cover.systemImageDataUrl || ''));
    if ('logoDataUrl' in cover) cover.logoDataUrl = maybeKeepDataUrl(String(cover.logoDataUrl || ''));
    next.cover = cover;
  }
  return next as T;
}

export function compressDataUrl(
  src: string,
  opts?: { maxEdge?: number; quality?: number }
): Promise<string> {
  const maxEdge = opts?.maxEdge ?? 1100;
  const quality = opts?.quality ?? 0.72;
  if (!src) return Promise.resolve('');
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        let { width, height } = img;
        const scale = Math.min(1, maxEdge / Math.max(width, height, 1));
        width = Math.max(1, Math.round(width * scale));
        height = Math.max(1, Math.round(height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(src);
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      } catch {
        resolve(src);
      }
    };
    img.onerror = () => resolve(src);
    img.src = src;
  });
}

export function compressImageToDataUrl(
  file: Blob,
  opts?: { maxEdge?: number; quality?: number }
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read image'));
    reader.onload = () => {
      void compressDataUrl(String(reader.result || ''), opts).then(resolve);
    };
    reader.readAsDataURL(file);
  });
}


export async function shrinkCoverImage<T extends { systemImageDataUrl?: string }>(cover: T): Promise<T> {
  const img = String(cover?.systemImageDataUrl || '');
  if (!img.startsWith('data:image')) return cover;
  if (img.startsWith('data:image/jpeg') && img.length < 500_000) return cover;
  const next = await compressDataUrl(img, { maxEdge: 1600, quality: 0.8 });
  if (!next || next.length >= img.length) return cover;
  return { ...cover, systemImageDataUrl: next };
}

function persistTableCellImages(t: SectionTable): SectionTable {
  if (!t.cellImages) return t;
  const grid = t.cellImages.map((row) =>
    (row || []).map((v) => {
      if (v === null) return null;
      if (!v) return '';
      return maybeKeepDataUrl(v) || '';
    })
  );
  return withCellImages(t, grid);
}

export function mediaMapForDraftSave(map: MediaMap): MediaMap {

  const out: MediaMap = {};
  Object.keys(map).forEach((key) => {
    const m = getMedia(map, key);
    out[key] = {
      images: (m.images || []).map((img) => ({
        id: img.id,
        caption: img.caption || '',
        widthPercent: img.widthPercent,
        placement: img.placement,
        ...(img.startOnNewPage === true ? { startOnNewPage: true } : {}),
        dataUrl: maybeKeepDataUrl(img.dataUrl),
      })),
      tables: (m.tables || []).map(persistTableCellImages),
      alerts: m.alerts,
      hmiPlates: (m.hmiPlates || []).map((p) => ({
        id: p.id,
        title: p.title || '',
        description: p.description || '',
        dataUrl: maybeKeepDataUrl(p.dataUrl),
        alerts: p.alerts || [],
      })),
      pdfs: (m.pdfs || []).map((p) => ({
        id: p.id,
        fileName: p.fileName,
        byteSize: p.byteSize,
        pageCount: p.pageCount,
        dataUrl: '',
        ...(p.blob?.pathname ? { blob: { pathname: p.blob.pathname, size: p.blob.size } } : {}),
      })),
      ...(Array.isArray(m.blockOrder) ? { blockOrder: m.blockOrder } : {}),
      ...(m.imagesJoined === true ? { imagesJoined: true } : {}),
      ...(sectionTextBoxes(m).length
        ? {
            textBoxes: sectionTextBoxes(m).map((box) => ({
              id: box.id,
              content: box.content || '',
              align: textAlignOf(box.align),
              border: box.border !== false,
              ...(typeof box.widthPct === 'number' ? { widthPct: box.widthPct } : {}),
            })),
          }
        : {}),
      ...(m.bodyAlign && m.bodyAlign !== 'left' ? { bodyAlign: textAlignOf(m.bodyAlign) } : {}),
      ...(m.safetyLegend === true ? { safetyLegend: true } : {}),
      ...(m.startOnNewPage === true ? { startOnNewPage: true } : {}),
    };
  });
  return out;
}

const SERVER_IMAGE_BUDGET = 160_000;
const SERVER_BODY_BUDGET = 3_200_000;

async function fitServerImage(src: string | undefined): Promise<string> {
  const raw = String(src || '');
  if (!raw.startsWith('data:image')) return '';
  if (isUploadImageDataUrl(raw) && raw.startsWith('data:image/jpeg') && raw.length <= SERVER_IMAGE_BUDGET) return raw;
  let next = await compressDataUrl(raw, { maxEdge: 1200, quality: 0.68 });
  if (next.length > SERVER_IMAGE_BUDGET) {
    next = await compressDataUrl(raw, { maxEdge: 800, quality: 0.55 });
  }
  if (!isUploadImageDataUrl(next) || next.length > SERVER_IMAGE_BUDGET * 2) return '';
  return next;
}


export async function shrinkMediaMapForSave(map: MediaMap): Promise<MediaMap> {
  const out = mediaMapForDraftSave(map);
  const jobs: Promise<void>[] = [];
  Object.keys(out).forEach((key) => {
    const media = out[key];
    (media.images || []).forEach((img) => {
      jobs.push(
        fitServerImage(img.dataUrl).then((dataUrl) => {
          img.dataUrl = dataUrl;
        })
      );
    });
    (media.hmiPlates || []).forEach((plate) => {
      jobs.push(
        fitServerImage(plate.dataUrl).then((dataUrl) => {
          plate.dataUrl = dataUrl;
        })
      );
    });
    (media.tables || []).forEach((tbl, ti) => {
      if (!tbl.cellImages) return;
      const grid = tbl.cellImages.map((row) => (row || []).slice());
      media.tables[ti] = { ...tbl, cellImages: grid };
      grid.forEach((row) => {
        row.forEach((src, ci) => {
          if (!src) return;
          jobs.push(
            fitServerImage(src).then((dataUrl) => {
              row[ci] = dataUrl || '';
            })
          );
        });
      });
    });
  });
  await Promise.all(jobs);
  return out;
}

export function dropOversizedDraftImages(map: MediaMap, budget = SERVER_BODY_BUDGET): MediaMap {
  if (JSON.stringify(map).length <= budget) return map;
  const ranked: { clear: () => void; len: number }[] = [];
  Object.keys(map).forEach((key) => {
    const media = map[key];
    (media.images || []).forEach((img) => {
      if (img.dataUrl) ranked.push({ len: img.dataUrl.length, clear: () => { img.dataUrl = ''; } });
    });
    (media.hmiPlates || []).forEach((plate) => {
      if (plate.dataUrl) ranked.push({ len: plate.dataUrl.length, clear: () => { plate.dataUrl = ''; } });
    });
    (media.tables || []).forEach((tbl) => {
      (tbl.cellImages || []).forEach((row) => {
        (row || []).forEach((src, ci) => {
          if (src) ranked.push({ len: src.length, clear: () => { row[ci] = ''; } });
        });
      });
    });
  });
  ranked.sort((a, b) => b.len - a.len);
  ranked.forEach((item) => {
    if (JSON.stringify(map).length <= budget) return;
    item.clear();
  });
  return map;
}

export function collectOrderedPdfAttachments(mediaMap: MediaMap): SectionPdfAttachment[] {
  const out: SectionPdfAttachment[] = [];
  const seen = new Set<string>();

  PDF_PACK_SECTION_IDS.forEach((id) => {
    const media = getMedia(mediaMap, id);
    (media.pdfs || []).forEach((p) => {
      if (seen.has(p.id)) return;
      if (!pdfHasPayload(p)) return;
      seen.add(p.id);
      out.push(p);
    });
  });

  Object.keys(mediaMap).forEach((key) => {
    if ((PDF_PACK_SECTION_IDS as readonly string[]).includes(key)) return;
    const media = getMedia(mediaMap, key);
    (media.pdfs || []).forEach((p) => {
      if (seen.has(p.id)) return;
      if (!pdfHasPayload(p)) return;
      seen.add(p.id);
      out.push(p);
    });
  });

  return out;
}

export function clampFigureWidth(pct: number | undefined): number {
  const n = typeof pct === 'number' && !Number.isNaN(pct) ? pct : DEFAULT_FIGURE_WIDTH_PCT;
  return Math.min(FIGURE_WIDTH_MAX, Math.max(FIGURE_WIDTH_MIN, Math.round(n)));
}

export function equalColWidths(count: number): number[] {
  if (count <= 0) return [];
  const w = Math.floor((100 / count) * 100) / 100;
  const widths = Array.from({ length: count }, () => w);
  const sum = widths.reduce((a, b) => a + b, 0);
  widths[widths.length - 1] = Math.round((widths[widths.length - 1] + (100 - sum)) * 100) / 100;
  return widths;
}


/**
 * Figures in PRINT order for numbering: before-body first (images[] order among
 * before), then after-body — blockOrder when imagesJoined, else images[] after order.
 * Does not mutate images[] / captions (open never writes).
 */
export function imagesInPrintOrder(m: SectionMedia | undefined): SectionImage[] {
  if (!m) return [];
  const images = (m.images || []).filter((img): img is SectionImage => !!img && !!img.id);
  const before = images.filter((img) => img.placement === 'before');
  const after = images.filter((img) => img.placement !== 'before');
  const joinedIds = orderedImageIds(m);
  if (!joinedIds.size) {
    return [...before, ...after];
  }
  const byId = new Map(after.map((img) => [img.id, img]));
  const orderedAfter: SectionImage[] = [];
  const seen = new Set<string>();
  for (const ref of ensureBlockOrder(m)) {
    if (ref.kind !== 'image' || !joinedIds.has(ref.id) || seen.has(ref.id)) continue;
    const img = byId.get(ref.id);
    if (!img) continue;
    seen.add(ref.id);
    orderedAfter.push(img);
  }
  // Any after-body not in the joined set stays on the figure-after slot (images[] order).
  for (const img of after) {
    if (seen.has(img.id)) continue;
    orderedAfter.push(img);
  }
  return [...before, ...orderedAfter];
}

export function assignFigureNumbers(
  orderedKeys: string[],
  map: MediaMap
): Map<string, number> {
  const out = new Map<string, number>();
  let n = 0;
  orderedKeys.forEach((sectionKey) => {
    const media = map[sectionKey];
    if (!media) return;
    imagesInPrintOrder(media).forEach((img) => {
      n += 1;
      out.set(`${sectionKey}::${img.id}`, n);
    });
  });
  return out;
}

/** Pre-print-order figure indexes: walk each section's images[] array order (legacy numbering). */
export function assignFigureNumbersByArrayOrder(
  orderedKeys: string[],
  map: MediaMap
): Map<string, number> {
  const out = new Map<string, number>();
  let n = 0;
  orderedKeys.forEach((sectionKey) => {
    const media = map[sectionKey];
    if (!media) return;
    (media.images || []).forEach((img) => {
      if (!img?.id) return;
      n += 1;
      out.set(`${sectionKey}::${img.id}`, n);
    });
  });
  return out;
}

export function newImageId(): string {
  return 'img_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
}

export function newTableId(): string {
  return 'tbl_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
}

export function newAlertId(): string {
  return 'alrt_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
}

export function newPdfId(): string {
  return 'pdf_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
}

export function newHmiPlateId(): string {
  return 'hmi_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
}

export function defaultTable(): Omit<SectionTable, 'id'> {
  const headers = ['Column 1', 'Column 2', 'Column 3'];
  return {
    title: '',
    headers,
    colWidths: equalColWidths(headers.length),
    rows: [
      ['', '', ''],
      ['', '', ''],
    ],
    variant: 'grid',
  };
}

/** Numbered grid: No. | Screen | Image | Description. No cellImages until the first upload. */
export function defaultImageTable(): Omit<SectionTable, 'id'> {
  const headers = ['No.', 'Screen', 'Image', 'Description'];
  return {
    title: '',
    headers,
    colWidths: [8, 18, 48, 26],
    rows: [['1', '', '', '']],
    variant: 'grid',
    imageCols: [false, false, true, false],
  };
}

export function defaultAttachmentIndexTable(title?: string): Omit<SectionTable, 'id'> {
  return {
    title: title || '',
    headers: ['Attachment / Document', 'Page'],
    colWidths: [88, 12],
    rows: [['', 'X']],
    variant: 'toc',
  };
}

export function formatBytes(n: number): string {
  if (n < 1024) return n + ' B';
  if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
  return (n / (1024 * 1024)).toFixed(1) + ' MB';
}

/** Bytes of every PDF attached anywhere in the book (the attach screen's total limit). */
export function totalAttachedPdfBytes(mediaMap: MediaMap | undefined): number {
  let total = 0;
  for (const m of Object.values(mediaMap || {})) {
    for (const p of m?.pdfs || []) total += Math.max(0, p.byteSize || 0);
  }
  return total;
}
