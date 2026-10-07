/** Media (figures + tables + safety alerts + PDF packs + HMI plates) attached to O&M section fields */

import { brandTableBlue } from './brand-logos';

/** Flowtronex table header blue — sampled from FTX O&M Revision History table */
export const FLOWTRONEX_TABLE_BLUE = '#00468B';

/** WET table / major heading blue — Pantone 306 C (locked 2026-08-11) */
export const WET_TABLE_BLUE = '#17B0E6';

/** Primary document font for all O&M output */
export const OM_FONT_STACK = "'Century Gothic', sans-serif";

/** Default figure width as % of content area */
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

export const PDF_ATTACH_MAX_BYTES = 150 * 1024 * 1024;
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
  /** Display width as percent of content column (10–200). Default 50. */
  widthPercent?: number;
  /** before = above section body text, still under the heading. Default after. */
  placement?: 'before' | 'after';
}

/** data = normal step row. header = full-width procedure banner. title = merged centered row. */
export type TableRowKind = 'data' | 'header' | 'title';

export interface SectionTable {
  id: string;
  headers: string[];
  rows: string[][];
  title?: string;
  colWidths?: number[];
  /** Share of the text width, 40–100. Missing means full width. */
  widthPct?: number;
  /** Parallel to rows. Missing cell means left. */
  cellAlign?: ('left' | 'center' | 'right')[][];
  variant?: 'grid' | 'toc' | 'info';
  /** Parallel to rows. Missing or short array = remaining rows are data. */
  rowKinds?: TableRowKind[];
  /** Leading header or title row sits above the column labels. */
  bannerAbove?: boolean;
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

export interface SectionPdfAttachment {
  id: string;
  fileName: string;
  dataUrl: string;
  byteSize: number;
  pageCount?: number;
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

export type MediaBlockKind = 'alert' | 'table' | 'image';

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
  /** Width of the box, 40–100. Absent = full width. */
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
  /** Optional interleaved order for alerts / images / tables. Missing => alerts then images then tables. */
  blockOrder?: MediaBlockRef[];
  /** Callouts inside the section. Not headings. */
  textBoxes?: SectionTextBox[];
  /** Older drafts stored one box. Read by sectionTextBoxes, not written. */
  textBox?: SectionTextBox;
  /** Section body alignment. Missing means left. */
  bodyAlign?: TextAlign;
  /** Standalone page order: the letter, text boxes, and tables. */
  pageFlow?: PageBlock[];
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

/** Default order for drafts that never set blockOrder. */
export function defaultBlockOrder(m: SectionMedia): MediaBlockRef[] {
  const order: MediaBlockRef[] = [];
  (m.alerts || []).forEach((a) => order.push({ kind: 'alert', id: a.id }));
  (m.images || []).forEach((img) => order.push({ kind: 'image', id: img.id }));
  (m.tables || []).forEach((t) => order.push({ kind: 'table', id: t.id }));
  return order;
}

/** Keep valid existing blockOrder entries, drop orphans, append missing in default order. */
export function ensureBlockOrder(m: SectionMedia): MediaBlockRef[] {
  const valid: Record<MediaBlockKind, Set<string>> = {
    alert: new Set((m.alerts || []).map((a) => a.id)),
    image: new Set((m.images || []).map((img) => img.id)),
    table: new Set((m.tables || []).map((t) => t.id)),
  };
  const seen = new Set<string>();
  const out: MediaBlockRef[] = [];

  for (const ref of m.blockOrder || []) {
    if (!ref || (ref.kind !== 'alert' && ref.kind !== 'image' && ref.kind !== 'table')) continue;
    if (!ref.id || !valid[ref.kind].has(ref.id)) continue;
    const key = `${ref.kind}:${ref.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ kind: ref.kind, id: ref.id });
  }

  for (const ref of defaultBlockOrder(m)) {
    const key = `${ref.kind}:${ref.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(ref);
  }

  return out;
}

/** Swap neighbors; returns a new array. No-op when out of bounds. */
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
  return { choices, rest: rest.join('\n').replace(/^\n+|\n+$/g, '') };
}

export function serializeCell(rest: string, choices: CellChoice[]): string {
  const lines = choices.map((choice) => `{check:${choice.on ? 'on' : 'off'}}${choice.label}`);
  const body = String(rest || '').replace(/\n+$/g, '');
  if (!lines.length) return body;
  if (!body.trim()) return lines.join('\n');
  return `${body}\n${lines.join('\n')}`;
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
  return { ...tbl, rows, rowKinds: kinds, ...(align.length ? { cellAlign: align } : {}) };
}

export function addTableColumn(tbl: SectionTable, label = 'Column'): SectionTable {
  const headers = [...tbl.headers, label];
  const rows = tbl.rows.map((row) => [...row, '']);
  const cellAlign = tbl.cellAlign?.map((row) => [...(row || []), 'left' as const]);
  return {
    ...tbl,
    headers,
    rows,
    colWidths: equalColWidths(headers.length),
    ...(cellAlign ? { cellAlign } : {}),
  };
}

export function dropTableColumn(tbl: SectionTable, index: number): SectionTable {
  if (tbl.headers.length <= 1) return tbl;
  if (index < 0 || index >= tbl.headers.length) return tbl;
  const headers = tbl.headers.filter((_, i) => i !== index);
  const rows = tbl.rows.map((row) => row.filter((_, i) => i !== index));
  const cellAlign = tbl.cellAlign?.map((row) => (row || []).filter((_, i) => i !== index));
  return {
    ...tbl,
    headers,
    rows,
    colWidths: equalColWidths(headers.length),
    ...(cellAlign ? { cellAlign } : {}),
  };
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
  };
}

export function pdfHasPayload(p: SectionPdfAttachment): boolean {
  return !!(p.dataUrl && p.dataUrl.length > 32);
}

function maybeKeepDataUrl(dataUrl: string | undefined): string {
  if (!dataUrl) return '';
  if (dataUrl.length > DRAFT_DATAURL_MAX_CHARS) return '';
  return dataUrl;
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

/** Cover art is stored with the book. Shrink it or the whole save, including section text, is rejected. */
export async function shrinkCoverImage<T extends { systemImageDataUrl?: string }>(cover: T): Promise<T> {
  const img = String(cover?.systemImageDataUrl || '');
  if (!img.startsWith('data:image')) return cover;
  if (img.startsWith('data:image/jpeg') && img.length < 500_000) return cover;
  const next = await compressDataUrl(img, { maxEdge: 1600, quality: 0.8 });
  if (!next || next.length >= img.length) return cover;
  return { ...cover, systemImageDataUrl: next };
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
        dataUrl: maybeKeepDataUrl(img.dataUrl),
      })),
      tables: m.tables,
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
      })),
      ...(Array.isArray(m.blockOrder) ? { blockOrder: m.blockOrder } : {}),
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
    };
  });
  return out;
}

const SERVER_IMAGE_BUDGET = 160_000;
const SERVER_BODY_BUDGET = 3_200_000;

async function fitServerImage(src: string | undefined): Promise<string> {
  const raw = String(src || '');
  if (!raw.startsWith('data:image')) return '';
  if (raw.startsWith('data:image/jpeg') && raw.length <= SERVER_IMAGE_BUDGET) return raw;
  let next = await compressDataUrl(raw, { maxEdge: 1200, quality: 0.68 });
  if (next.length > SERVER_IMAGE_BUDGET) {
    next = await compressDataUrl(raw, { maxEdge: 800, quality: 0.55 });
  }
  if (!next.startsWith('data:image') || next.length > SERVER_IMAGE_BUDGET * 2) return '';
  return next;
}

/** Pictures are shrunk so one Save Draft can reach the server. Text is never dropped to keep a picture. */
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

export function assignFigureNumbers(
  orderedKeys: string[],
  map: MediaMap
): Map<string, number> {
  const out = new Map<string, number>();
  let n = 0;
  orderedKeys.forEach((sectionKey) => {
    const media = map[sectionKey];
    if (!media) return;
    (media.images || []).forEach((img) => {
      if (!img) return;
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
