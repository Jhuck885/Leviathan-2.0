

import { headerDocNumberInnerHtml, printedDocNumber } from './om-unnumbered';
import { equalColWidths, OM_FONT_STACK, syncedRowKinds, tableHeaderBlue, type SectionTable } from './om-media';
import {
  brandPageRule,
  HEADER_DOC_NUMBER_PT,
  HEADER_LOGO_HEIGHT,
} from './brand-logos';
import { coverJobTitle } from './om-cover-title';
import { brandProjectType } from './om-brand-resolve';
import { coverBannerText, DEFAULT_COVER_BANNER } from './om-cover-banner';
import { COVER_SPACING } from './om-cover-spacing';
import { OM_GRID_STYLE } from './om-print-table-css';
import { renderPageTableHtml, renderStandaloneTableHtml } from './om-preview-media';
import { resolvedTableWidth } from './om-table-col-widths';
import { isWrappedBold, unwrapBold, wrapBoldIf } from './om-rich-text';
import { checkImageSrc, imageSrcAttr, imageUnavailableHtml } from './om-image-src';
import { coverLogoSrc, headerLogoSrc } from './om-cover-logo';

export interface OmCoverData {
  /** null = cleared (print nothing). '' / omit = unset (template default). */
  projectTitle: string | null;
  systemSpecs: string;
  systemImageDataUrl: string;
  systemImageWidthPercent: number;
  logoWidthPercent: number;
  /**
   * This book's own cover logo (Replace). Absent or '' (Remove): the brand default prints, as
   * before uploads existed. Sized by logoWidthPercent either way.
   */
  logoDataUrl?: string;
  numberLineAbove?: string;
  numberLineBelow?: string;
  gapBeforeBanner?: number;
  gapBeforeImage?: number;
  gapBeforeTitle?: number;
  bannerTitle?: string;
  
  revisionExtraColumns?: RevisionExtraColumn[];
  
  revisionHeaderSize?: number;
  
  revisionHiddenColumns?: string[];
  
  revisionHeaderLabels?: Partial<Record<string, string>>;
  
  revisionTableWidth?: number;
  
  issueLegend?: IssueLegendData | null;
  
  revisionTables?: SectionTable[];
  /** The Revision History table once edited in the regular table editor (absent: built from revisionRows). */
  revisionTable?: SectionTable;
  /**
   * true on a copied book: revisionTable holds the source's columns only and shows this book's
   * revisionRows until the table is edited. Absent: revisionTable shows exactly as stored.
   */
  revisionTableCopied?: boolean;
  /** The Issue Legend once edited in the regular table editor (absent: built from issueLegend). */
  issueLegendTable?: SectionTable;
}

export interface RevisionRow {
  issue: string;
  revision: string;
  date: string;
  revisedSections: string;
  description: string;
  
  rowAlign?: 'left' | 'center';
  
  extra?: Record<string, string>;
}

export interface RevisionExtraColumn {
  id: string;
  label: string;
}

export const REVISION_STANDARD_COLUMNS = [
  { key: 'issue', label: 'Issue', print: 'Issue', width: 10 },
  { key: 'revision', label: 'Revision', print: 'Revision', width: 10 },
  { key: 'date', label: 'Date', print: 'Date', width: 12 },
  { key: 'revisedSections', label: 'Revised Sections', print: 'Revised Sections', width: 16 },
  { key: 'description', label: 'Amendment / Description', print: 'Description of Change', width: 52 },
] as const;

/** Header words the stock Revision History table printed before; a stored table may still carry them. */
const REVISION_HEADER_WAS: Partial<Record<string, string>> = { description: 'Amendment / Description Of Change' };

export type RevisionColumnKey = (typeof REVISION_STANDARD_COLUMNS)[number]['key'];

export const REVISION_STANDARD_HEADERS = REVISION_STANDARD_COLUMNS.map((col) => col.print);

export function hiddenRevisionColumns(
  cover: { revisionHiddenColumns?: string[] } | null | undefined
): RevisionColumnKey[] {
  const allowed = new Set(REVISION_STANDARD_COLUMNS.map((col) => col.key));
  const raw = cover?.revisionHiddenColumns;
  if (!Array.isArray(raw)) return [];
  return raw.filter((key): key is RevisionColumnKey => allowed.has(key as RevisionColumnKey));
}

export function revisionHeaderText(
  cover: { revisionHeaderLabels?: Partial<Record<string, string>> } | null | undefined,
  key: string,
  fallback: string
): string {
  const custom = cover?.revisionHeaderLabels?.[key];
  return typeof custom === 'string' ? custom : fallback;
}

export function visibleRevisionColumns(cover: { revisionHiddenColumns?: string[] } | null | undefined) {
  const hidden = new Set(hiddenRevisionColumns(cover));
  return REVISION_STANDARD_COLUMNS.filter((col) => !hidden.has(col.key));
}

export const REVISION_HEADER_SIZES = [8, 9, 10, 11, 12, 14, 16] as const;

export function revisionExtraColumns(cover: { revisionExtraColumns?: RevisionExtraColumn[] } | null | undefined): RevisionExtraColumn[] {
  const list = cover?.revisionExtraColumns;
  if (!Array.isArray(list)) return [];
  return list.filter((col) => col && String(col.id || '').trim());
}

export function revisionHeaderSize(cover: { revisionHeaderSize?: number } | null | undefined): number | null {
  const n = cover?.revisionHeaderSize;
  return typeof n === 'number' && (REVISION_HEADER_SIZES as readonly number[]).includes(n) && n !== 9 ? n : null;
}

export const LOGO_WIDTH_MIN = 20;
export const LOGO_WIDTH_MAX = 90;
export const DEFAULT_LOGO_WIDTH_PCT = 48;
export const COVER_GAP_MIN = 0;
export const COVER_GAP_MAX = 12;
/** Blank lines above the banner, the system image and the project block on a new or blank cover. */
export const COVER_GAP_DEFAULT = 5;


export function clampLogoWidth(pct: number | undefined): number {
  const n = typeof pct === 'number' && !Number.isNaN(pct) ? pct : DEFAULT_LOGO_WIDTH_PCT;
  return Math.min(LOGO_WIDTH_MAX, Math.max(LOGO_WIDTH_MIN, Math.round(n)));
}

export function clampCoverGap(n: number | undefined): number {
  const v = typeof n === 'number' && !Number.isNaN(n) ? Math.round(n) : 1;
  return Math.min(COVER_GAP_MAX, Math.max(COVER_GAP_MIN, v));
}

export function emptyCover(): OmCoverData {
  return {
    projectTitle: '',
    systemSpecs: '',
    systemImageDataUrl: '',
    systemImageWidthPercent: 70,
    logoWidthPercent: DEFAULT_LOGO_WIDTH_PCT,
    numberLineAbove: '',
    numberLineBelow: '',
    gapBeforeBanner: 1,
    gapBeforeImage: 1,
    gapBeforeTitle: 1,
    bannerTitle: DEFAULT_COVER_BANNER,
  };
}

/** The cover a new book or Blank Doc starts with. emptyCover stays what a saved cover lacking a gap prints. */
export function newCover(): OmCoverData {
  return {
    ...emptyCover(),
    gapBeforeBanner: COVER_GAP_DEFAULT,
    gapBeforeImage: COVER_GAP_DEFAULT,
    gapBeforeTitle: COVER_GAP_DEFAULT,
  };
}

/** MM.DD.YYYY of a stored creation time in America/Chicago (as issuedOnDate in draft-cabinet), or '' when it is not a time. */
function createdOnDate(createdAt: string | undefined): string {
  const t = Date.parse(String(createdAt || ''));
  if (!Number.isFinite(t)) return '';
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Chicago',
    month: '2-digit',
    day: '2-digit',
    year: 'numeric',
  })
    .format(new Date(t))
    .replace(/\//g, '.');
}

/** The first revision row; dated the day the saved manual was created, or today for one not saved yet. */
export function defaultRevisionRows(
  ctx: {
    revision: string;
    revisionLabel: string;
  },
  createdAt?: string
): RevisionRow[] {
  const today = new Date();
  const mm = String(today.getMonth() + 1).padStart(2, '0');
  const dd = String(today.getDate()).padStart(2, '0');
  const yyyy = today.getFullYear();
  return [
    {
      issue: 'IFR',
      revision: ctx.revision || '0.1',
      date: createdOnDate(createdAt) || `${mm}.${dd}.${yyyy}`,
      revisedSections: 'ALL',
      description: ctx.revisionLabel || 'Initial draft for review',
    },
  ];
}

const ISSUE_LEGEND: [string, string][] = [
  ['IFR', 'ISSUED FOR REVIEW (INTERNAL/CLIENT)'],
  ['IFA', 'ISSUED FOR APPROVAL'],
];

export interface IssueLegendData {
  title: string;
  headers: string[];
  rows: string[][];
  
  rowAlign?: ('left' | 'center')[];
  width?: number;
  headerSize?: number;
}

export function defaultIssueLegend(): IssueLegendData {
  return {
    title: 'Issue Legend',
    headers: ['Revision Type', 'Definition'],
    rows: ISSUE_LEGEND.map((row) => [...row]),
  };
}

function esc(s: string): string {
  return String(s || '')
    .replace(/&/g, '&' + 'amp;')
    .replace(/</g, '&' + 'lt;')
    .replace(/>/g, '&' + 'gt;')
    .replace(/"/g, '&' + 'quot;');
}

/** Fixed gap for print HTML + text PDF (data-pdf-gap). Stored stepper values are ignored. */
function coverGapHtml(pt: number): string {
  return (
    `<div class="om-cover-gap om-pdf-gap" data-pdf-gap="${pt}" style="` +
    `height:${pt}pt;min-height:${pt}pt;margin:0;padding:0;line-height:0;font-size:0;flex:none;"></div>`
  );
}

function coverBannerHtml(cover: OmCoverData): string {
  const s = COVER_SPACING;
  const text = coverBannerText({ bannerTitle: cover.bannerTitle });
  return (
    `<p class="om-cover-banner" style="` +
    `font-size:${s.bannerPt}pt !important;line-height:${s.bannerLineHeight};font-weight:700;` +
    `margin:0 !important;padding:0;color:${s.ink};letter-spacing:0;text-transform:uppercase;` +
    `white-space:normal;max-width:100%;flex:none;">${esc(text)}</p>`
  );
}

export function pageFooterHtml(): string {
  return '';
}

/** The cover field the running header shares: the book's chosen logo. */
export type HeaderLogoCover = Pick<OmCoverData, 'logoDataUrl'>;

export function pageHeaderHtml(
  projectType: string,
  documentNumber: string,
  wetTemplateId?: string | null,
  workingOf?: string | null,
  cover?: HeaderLogoCover | null
): string {
  const brand = brandProjectType({ projectType, documentNumber, wetTemplateId, workingOf });
  // One logo per book: the header reads the cover's choice, never a second brand pick.
  const logo = headerLogoSrc(cover, brand);
  const h = HEADER_LOGO_HEIGHT;
  // An upload can be any shape, so it is contained in the same box; the brand marks print as before.
  const img = logo.broken
    ? ''
    : '<img src="' +
      (logo.uploaded ? imageSrcAttr(logo.src) : logo.src) +
      '" alt="Logo" crossorigin="anonymous" style="height:' +
      h +
      'px;width:auto;max-width:40%;' +
      (logo.uploaded ? 'object-fit:contain;object-position:left center;' : '') +
      'float:left;display:block;border:0;" />';
  return (
    '<div class="om-page-header" style="' +
    'margin-bottom:14px;padding-bottom:8px;border-bottom:' +
    brandPageRule(brand) +
    ';' +
    'overflow:visible;">' +
    img +
    '<span class="om-doc-number" style="' +
    'display:block;margin-left:42%;text-align:right;' +
    'font-size:' + HEADER_DOC_NUMBER_PT + 'pt;color:#1C1C1C;font-weight:700;' +
    'font-family:Courier New,Courier,monospace;' +
    'line-height:1.3;white-space:normal;word-break:keep-all;overflow-wrap:normal;hyphens:none;">' +
    headerDocNumberInnerHtml(documentNumber) +
    '</span>' +
    '<div style="clear:both;"></div>' +
    '</div>'
  );
}

/**
 * Cover page HTML: fixed tokens from the design spec.
 * Ignores stored gapBefore* (GapSteppers deleted; JSON left). numberLineAbove/Below not printed.
 * Document number is always the last block; no revision table or footer on the cover.
 */
export function renderCoverPageHtml(
  ctx: {
    documentNumber: string;
    projectType: string;
    projectNumber: string;
    client: string;
    description: string;
    docType?: string;
    wetTemplateId?: string;
    workingOf?: string;
  },
  cover: OmCoverData
): string {
  const logo = coverLogoSrc(cover, brandProjectType(ctx));
  const title = coverJobTitle({
    projectType: ctx.projectType,
    documentNumber: ctx.documentNumber,
    projectTitle: cover.projectTitle,
    description: ctx.description,
    client: ctx.client,
  });
  const specs = cover.systemSpecs.trim();
  const imgW = Math.min(100, Math.max(10, cover.systemImageWidthPercent || 70));
  const logoW = clampLogoWidth(cover.logoWidthPercent);
  // Same expression as pageHeaderHtml — never a separate cover formatter.
  const coverNumber = printedDocNumber(ctx.documentNumber);
  const s = COVER_SPACING;
  const g = s.gapPt;

  // Hard page break lives on the outer .om-page (no overflow). Clamp/overflow sit on the
  // inner .om-cover-clamp so Chromium print fragmentation is not swallowed by overflow:hidden.
  let html =
    `<div class="om-page om-cover" style="` +
    `page-break-after:always;break-after:page;` +
    `page-break-inside:avoid;break-inside:avoid;` +
    `font-family:${OM_FONT_STACK};width:100%;box-sizing:border-box;` +
    `padding:0;color:${s.ink};background:#fff;text-align:center;` +
    `">` +
    `<div class="om-cover-clamp" style="` +
    `width:100%;box-sizing:border-box;` +
    `height:${s.contentHeightIn}in;max-height:${s.contentHeightIn}in;overflow:hidden;` +
    `display:flex;flex-direction:column;align-items:center;` +
    `padding:0;color:${s.ink};background:#fff;text-align:center;` +
    `">`;

  // 1. Logo — width from logo-size %, height capped at logoMaxHeightPt.
  html += `<div class="om-cover-logo" style="margin:0;flex:none;max-height:${s.logoMaxHeightPt}pt;">`;
  if (logo.broken) {
    html += imageUnavailableHtml(`width:${logoW}%;max-width:100%;margin:0 auto;padding:8px;font-family:${OM_FONT_STACK};`);
  } else {
    // The brand default prints its source as before; an upload is escaped like every stored image.
    const src = logo.uploaded ? imageSrcAttr(logo.src) : logo.src;
    html += (
      `<img src="${src}" alt="Logo" crossorigin="anonymous" style="` +
      `width:${logoW}%;max-width:100%;max-height:${s.logoMaxHeightPt}pt;height:auto;display:inline-block;" />`
    );
  }
  html += `</div>`;

  // 2. Banner (fixed 24pt above). Stored gapBeforeBanner ignored (steppers deleted).
  html += coverGapHtml(g);
  html += `<div class="om-cover-top" style="margin:0;flex:none;">${coverBannerHtml(cover)}</div>`;

  // 3. System image — only flexible block (180–324pt).
  html += coverGapHtml(g);
  html += (
    `<div class="om-cover-art" style="` +
    `margin:0;width:100%;flex:1 1 ${s.artMaxHeightPt}pt;` +
    `min-height:${s.artMinHeightPt}pt;max-height:${s.artMaxHeightPt}pt;` +
    `display:flex;align-items:center;justify-content:center;overflow:hidden;` +
    `">`
  );
  const systemImage = checkImageSrc(cover.systemImageDataUrl);
  if (systemImage.ok) {
    html += (
      `<img src="${imageSrcAttr(systemImage.src)}" alt="System" style="` +
      `width:${imgW}%;max-width:100%;max-height:100%;height:auto;object-fit:contain;display:block;margin:0 auto;" />`
    );
  } else if (cover.systemImageDataUrl) {
    html += imageUnavailableHtml(`width:65%;max-width:380px;margin:0 auto;font-family:${OM_FONT_STACK};`);
  } else {
    html += (
      `<div style="width:65%;max-width:380px;min-height:${s.artMinHeightPt}pt;border:1px dashed #bbb;margin:0 auto;` +
      `display:flex;align-items:center;justify-content:center;color:#999;font-size:12px;font-weight:700;">System image</div>`
    );
  }
  html += `</div>`;

  // 4–6. Title / specs / number. Blank fields removed with their gaps. Number always last.
  // Stored gapBeforeTitle ignored. Spec: 24 before title; 8 title→specs; 24 if title blank before specs; 24 before number.
  html += `<div class="om-cover-foot" style="margin:0;flex:none;width:100%;">`;
  if (title) {
    html += coverGapHtml(g);
    html += (
      `<p class="om-cover-line om-cover-title" style="` +
      `font-size:${s.titlePt}pt;font-weight:700;margin:0 !important;padding:0;` +
      `color:${s.ink};line-height:${s.titleLineHeight};">${esc(title)}</p>`
    );
  }
  if (specs) {
    html += coverGapHtml(title ? s.titleToSpecsGapPt : g);
    html += (
      `<p class="om-cover-line om-cover-specs" style="` +
      `font-size:${s.specsPt}pt;font-weight:400;margin:0 !important;padding:0;` +
      `color:${s.ink};line-height:${s.specsLineHeight};">${esc(specs)}</p>`
    );
  }
  html += coverGapHtml(g);
  html += (
    `<p class="om-cover-line om-cover-number" style="` +
    `font-size:${s.numberPt}pt;font-weight:700;margin:0 !important;padding:0;` +
    `color:${s.ink};line-height:${s.numberLineHeight};overflow-wrap:anywhere;word-break:break-word;">${esc(coverNumber)}</p>`
  );
  html += `</div>`; // .om-cover-foot

  html += `</div>`; // .om-cover-clamp (overflow / one-page height)
  html += `</div>`; // .om-page.om-cover (hard break-after)
  return html;
}

function revisionColumnWidths(standardWidths: number[], extraCount: number): number[] {
  const extra = Math.max(0, extraCount);
  const each = 12;
  const base = standardWidths.length ? standardWidths : [100];
  const weights = [...base, ...Array(extra).fill(each)];
  const sum = weights.reduce((n, w) => n + w, 0) || 1;
  return weights.map((n) => Math.round((n / sum) * 100));
}

type RevisionCover = {
  logoDataUrl?: string;
  revisionExtraColumns?: RevisionExtraColumn[];
  revisionHeaderSize?: number;
  revisionHiddenColumns?: string[];
  revisionHeaderLabels?: Partial<Record<string, string>>;
  revisionTableWidth?: number;
  issueLegend?: IssueLegendData | null;
  revisionTables?: SectionTable[];
  revisionTable?: SectionTable;
  revisionTableCopied?: boolean;
  issueLegendTable?: SectionTable;
};

export const REVISION_TABLE_ID = 'revision-history';
export const ISSUE_LEGEND_TABLE_ID = 'issue-legend';

function storedTable(tbl: unknown): SectionTable | null {
  if (!tbl || typeof tbl !== 'object') return null;
  const t = tbl as SectionTable;
  return Array.isArray(t.headers) && t.headers.length && Array.isArray(t.rows) ? t : null;
}

/** Row alignment of the old editor as the regular table's per-cell alignment (absent when every row is left). */
function rowAlignToCells(align: ('left' | 'center' | undefined)[], cols: number): SectionTable['cellAlign'] {
  if (!align.some((a) => a === 'center')) return undefined;
  return align.map((a) => Array.from({ length: cols }, () => (a === 'center' ? 'center' : 'left')));
}

/** Print width (px) a date such as 03.04.2026 needs in a table cell at 11px, padding and border included. */
const REVISION_DATE_CELL_PX = 84;
/** Text width (px) of a portrait Letter print page: 8.5in less the 0.5in side margins. */
const PRINT_TEXT_WIDTH_PX = 720;

/**
 * Column widths of a converted revision table with each Date column wide enough to print a full
 * date on one line at the table's width; the space comes from the widest other column.
 */
function widenDateColumns(widths: number[], dateCols: number[], tablePct: number): number[] {
  if (!dateCols.length || widths.length <= dateCols.length) return widths;
  const tablePx = (PRINT_TEXT_WIDTH_PX * tablePct) / 100;
  const min = Math.ceil((REVISION_DATE_CELL_PX / tablePx) * 100);
  const next = [...widths];
  let need = 0;
  dateCols.forEach((i) => {
    if (next[i] < min) {
      need += min - next[i];
      next[i] = min;
    }
  });
  if (!need) return widths;
  let donor = -1;
  next.forEach((w, i) => {
    if (!dateCols.includes(i) && (donor < 0 || w > next[donor])) donor = i;
  });
  if (donor < 0 || next[donor] - need < min) return widths;
  next[donor] -= need;
  return next;
}

/**
 * The stored revision rows and column settings as a regular table, in memory only (nothing is
 * stored until the table is edited). Every visible column and every row keeps its text; the
 * Issue column keeps its bold as the regular cell bold.
 */
export function legacyRevisionTable(rows: RevisionRow[], cover?: RevisionCover | null): SectionTable {
  const visible = visibleRevisionColumns(cover);
  const extras = revisionExtraColumns(cover);
  const standard = visible.length === REVISION_STANDARD_COLUMNS.length && !extras.length;
  const headers = [
    ...visible.map((col) => revisionHeaderText(cover, col.key, col.print)),
    ...extras.map((col) => col.label || 'Column'),
  ];
  const list = Array.isArray(rows) ? rows.filter((r) => r && typeof r === 'object') : [];
  const tbl: SectionTable = {
    id: REVISION_TABLE_ID,
    title: '',
    headers,
    rows: list.map((r) => [
      ...visible.map((col) => {
        const text = String(r[col.key] ?? '');
        return col.key === 'issue' && text.trim() ? wrapBoldIf(text, true) : text;
      }),
      ...extras.map((col) => String((r.extra || {})[col.id] ?? '')),
    ]),
    colWidths: standard ? [10, 10, 12, 16, 52] : revisionColumnWidths(visible.map((col) => col.width), extras.length),
    variant: 'grid',
    numbered: false,
  };
  const cellAlign = rowAlignToCells(list.map((r) => r.rowAlign), headers.length);
  if (cellAlign) tbl.cellAlign = cellAlign;
  if (typeof cover?.revisionTableWidth === 'number' && resolvedTableWidth(cover.revisionTableWidth) < 100) {
    tbl.widthPct = resolvedTableWidth(cover.revisionTableWidth);
  }
  // The Date column (and an added column headed Date) holds a full date on one line.
  const dateCols = [
    ...visible.flatMap((col, i) => (col.key === 'date' ? [i] : [])),
    ...extras.flatMap((col, i) => (headerKey(col.label || '') === 'date' ? [visible.length + i] : [])),
  ];
  tbl.colWidths = widenDateColumns(tbl.colWidths || [], dateCols, tbl.widthPct ?? 100);
  return tbl;
}

function headerKey(text: string): string {
  return unwrapBold(String(text || '')).replace(/\s+/g, ' ').trim().toLowerCase();
}

/**
 * Revision rows added at the end of an edited Revision History table: each value goes to the
 * column whose header names it (standard or extra column, as labelled now or by default), or
 * else to the field at that column's position in the old order. Bold follows the cell above
 * (the Issue column is bold when there is none).
 */
export function appendRevisionRows(tbl: SectionTable, rows: RevisionRow[], cover?: RevisionCover | null): SectionTable {
  if (!rows.length) return tbl;
  const cols = tbl.headers.length;
  const visible = visibleRevisionColumns(cover);
  const extras = revisionExtraColumns(cover);
  type Pick = (r: RevisionRow) => string;
  type Field = { field: string; pick: Pick; issue: boolean };
  // Every field a header text can name, standard fields first. A header names the first of its
  // fields that no earlier header has taken, so a second "Date" (an extra column with the same
  // label as a standard one) gets the extra column, not the standard date again.
  const byHeader = new Map<string, Field[]>();
  const add = (label: string, field: Field) => {
    const k = headerKey(label);
    if (!k) return;
    const list = byHeader.get(k) || [];
    if (!list.some((f) => f.field === field.field)) list.push(field);
    byHeader.set(k, list);
  };
  const standardField = (key: RevisionColumnKey): Field => ({ field: key, pick: (r) => String(r[key] ?? ''), issue: key === 'issue' });
  const extraField = (id: string): Field => ({ field: `extra:${id}`, pick: (r) => String((r.extra || {})[id] ?? ''), issue: false });
  REVISION_STANDARD_COLUMNS.forEach((col) => {
    const field = standardField(col.key);
    add(revisionHeaderText(cover, col.key, col.print), field);
    add(col.print, field);
    add(col.label, field);
    add(REVISION_HEADER_WAS[col.key] || '', field);
  });
  extras.forEach((col) => add(col.label || 'Column', extraField(col.id)));
  const taken = new Set<string>();
  const named = tbl.headers.map((h) => {
    const field = (byHeader.get(headerKey(h)) || []).find((f) => !taken.has(f.field)) || null;
    if (field) taken.add(field.field);
    return field;
  });
  // A header that names no free field takes the field at its position in the old column order,
  // unless another header already has that field.
  const byPosition: Field[] = [...visible.map((col) => standardField(col.key)), ...extras.map((col) => extraField(col.id))];
  const picks = named.map((p, ci) => {
    if (p) return p;
    const at = byPosition[ci];
    if (!at || taken.has(at.field)) return null;
    taken.add(at.field);
    return at;
  });
  const kinds = syncedRowKinds(tbl);
  const lastData = kinds.lastIndexOf('data');
  const prev = lastData >= 0 ? tbl.rows[lastData] || [] : null;
  const added = rows.map((r) =>
    picks.map((p, ci) => {
      const text = p ? p.pick(r) : '';
      const above = prev ? prev[ci] || '' : '';
      const bold = above.trim() ? isWrappedBold(above) : !!p?.issue;
      return bold && text.trim() ? wrapBoldIf(text, true) : text;
    })
  );
  const next: SectionTable = { ...tbl, rows: [...tbl.rows, ...added] };
  if (tbl.rowKinds) next.rowKinds = [...kinds, ...added.map(() => 'data' as const)];
  if (tbl.cellAlign && lastData >= 0 && tbl.cellAlign[lastData]) {
    const align = Array.from({ length: tbl.rows.length }, (_, i) => tbl.cellAlign?.[i] || []);
    next.cellAlign = [...align, ...added.map(() => tbl.cellAlign![lastData].slice(0, cols))];
  }
  return next;
}

/** The Revision History table as it shows and prints: the edited table, or the stored rows as one. */
export function revisionHistoryTable(rows: RevisionRow[], cover?: RevisionCover | null): SectionTable {
  const stored = storedTable(cover?.revisionTable);
  if (!stored) return legacyRevisionTable(rows, cover);
  // A copied book keeps the table's columns and shows its own rows until the table is edited. An
  // edited table shows as stored, even with every row deleted.
  return cover?.revisionTableCopied === true ? appendRevisionRows(stored, rows, cover) : stored;
}

/** The cover with an edited Revision History table: the table is stored as shown, no longer a copy's.
 *  The flag is set to false rather than removed, so merging this cover over an older copy's cover
 *  (draft merge keeps keys the newer cover lacks) cannot bring `true` back. */
export function withRevisionTable<T extends RevisionCover>(cover: T, tbl: SectionTable): T {
  const next: T = { ...cover, revisionTable: tbl };
  if ('revisionTableCopied' in next) next.revisionTableCopied = false;
  return next;
}

/** The edited table for a copied book: its columns and layout, without the source book's rows (the copy sets revisionTableCopied). */
export function revisionTableForCopy(tbl: unknown): SectionTable | undefined {
  const stored = storedTable(tbl);
  if (!stored) return undefined;
  const next: SectionTable = { ...stored, rows: [] };
  delete next.cellAlign;
  delete next.merges;
  delete next.rowKinds;
  delete next.bannerAbove;
  return next;
}

/** A stored issue legend (or the standard one) as a regular table, in memory only. */
export function legacyIssueLegendTable(legend: IssueLegendData): SectionTable {
  const headers = Array.isArray(legend.headers) && legend.headers.length ? legend.headers.map(String) : ['Column'];
  const source = Array.isArray(legend.rows) && legend.rows.length ? legend.rows : [['']];
  const rows = source.map((row) => {
    const next = (Array.isArray(row) ? row : []).slice(0, headers.length).map((c) => String(c ?? ''));
    while (next.length < headers.length) next.push('');
    return next.map((c, i) => (i === 0 && c.trim() ? wrapBoldIf(c, true) : c));
  });
  const tbl: SectionTable = {
    id: ISSUE_LEGEND_TABLE_ID,
    title: String(legend.title ?? ''),
    headers,
    rows,
    colWidths: headers.length === 2 ? [28, 72] : equalColWidths(headers.length),
    variant: 'grid',
    numbered: false,
  };
  const cellAlign = rowAlignToCells(
    rows.map((_, i) => legend.rowAlign?.[i]),
    headers.length
  );
  if (cellAlign) tbl.cellAlign = cellAlign;
  if (typeof legend.width === 'number' && resolvedTableWidth(legend.width) < 100) tbl.widthPct = resolvedTableWidth(legend.width);
  return tbl;
}

/** The Issue Legend table as it shows and prints, or null once deleted. */
export function issueLegendTable(cover?: RevisionCover | null): SectionTable | null {
  if (cover?.issueLegend === null) return null;
  return storedTable(cover?.issueLegendTable) || legacyIssueLegendTable(cover?.issueLegend || defaultIssueLegend());
}

// Revision page tables print in capitals, one line per cell; marks ({b}, {color:#hex}) and link
// targets keep their case. Typed text is only put in capitals. Two stock cells print the settled
// words: a header still holding a stock column's old words, and the legend's old stock IFA wording.
const STOCK_HEADER_NOW = new Map(
  REVISION_STANDARD_COLUMNS.flatMap((col) => [col.label, REVISION_HEADER_WAS[col.key]].filter((w): w is string => !!w).map((w) => [headerKey(w), col.print]))
);
const STOCK_LEGEND_WAS = { code: 'IFA', was: 'ISSUE FOR APPROVAL', now: 'ISSUED FOR APPROVAL' };

function revisionCaps(raw: string): string {
  return String(raw ?? '')
    .split(/(\{[^}]*\}|\]\([^)]*\))/)
    .map((part, i) => (i % 2 ? part : part.toUpperCase()))
    .join('');
}

/** A revision page table as it prints: headers and cells in capitals (stored text is unchanged). */
export function revisionPageTable(tbl: SectionTable, kind: 'history' | 'legend'): SectionTable {
  const header = (h: string) => (kind === 'history' && STOCK_HEADER_NOW.get(headerKey(h))) || h;
  const cell = (row: string[], c: string, ci: number) =>
    kind === 'legend' && ci === 1 && unwrapBold(String(row[0] ?? '')).trim() === STOCK_LEGEND_WAS.code && c === STOCK_LEGEND_WAS.was ? STOCK_LEGEND_WAS.now : c;
  return {
    ...tbl,
    ...(tbl.title ? { title: revisionCaps(tbl.title) } : {}),
    headers: tbl.headers.map((h) => revisionCaps(header(h))),
    rows: tbl.rows.map((row) => row.map((c, ci) => revisionCaps(cell(row, c, ci)))),
  };
}

export function renderRevisionPageHtml(
  ctx: {
    documentNumber: string;
    projectType: string;
    description: string;
    wetTemplateId?: string | null;
    workingOf?: string | null;
  },
  rows: RevisionRow[],
  cover?: RevisionCover | null
): string {
  const blue = tableHeaderBlue(brandProjectType(ctx));

  let html =
    `<div class="om-page om-revision" style="` +
    `page-break-before:always;break-before:page;` +
    `page-break-after:always;break-after:page;` +
    `font-family:${OM_FONT_STACK};width:100%;box-sizing:border-box;` +
    `padding:8px 2px 16px 0;overflow:visible;color:#111;background:#fff;` +
    `--om-table-blue:${blue};` +
    `">`;
  html += `<style>${OM_GRID_STYLE}</style>`;
  html += pageHeaderHtml(ctx.projectType, ctx.documentNumber, ctx.wetTemplateId, ctx.workingOf, cover);

  html += `<h2 style="text-align:center;font-size:13px;font-weight:700;margin:0 0 10px;color:#111;">Revision History</h2>`;
  // Both tables print as every other table does (the same renderer as a full-page table).
  html += renderPageTableHtml(revisionPageTable(revisionHistoryTable(rows, cover), 'history'), blue, { oneLine: true });
  const legend = issueLegendTable(cover);
  // In the text PDF the legend keeps the space its old heading had above it (28pt with its title line);
  // no height in print.
  if (legend) html += `<div class="om-pdf-gap" data-pdf-gap="11" style="height:0;margin:0;padding:0;line-height:0;"></div>` + renderPageTableHtml(revisionPageTable(legend, 'legend'), blue, { oneLine: true });

  (cover?.revisionTables || []).forEach((tbl) => {
    if (!tbl || !tbl.headers || !tbl.headers.length) return;
    html += renderStandaloneTableHtml(tbl, ctx.projectType);
  });

  html += `</div>`;
  return html;
}

export function renderTocPageStart(
  projectType: string,
  _description: string,
  documentNumber: string,
  wetTemplateId?: string | null,
  workingOf?: string | null,
  cover?: HeaderLogoCover | null
): string {
  let html =
    `<div class="om-page om-toc" style="` +
    `page-break-before:always;break-before:page;` +
    `page-break-after:always;break-after:page;` +
    `font-family:${OM_FONT_STACK};width:100%;box-sizing:border-box;` +
    `padding:8px 0 16px;color:#111;background:#fff;` +
    `">`;
  html += pageHeaderHtml(projectType, documentNumber, wetTemplateId, workingOf, cover);
  html += `<h2 style="text-align:center;font-size:14px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;margin:0 0 16px;color:#111;">Table of Contents</h2>`;
  return html;
}

export function renderTocPageEnd(): string {
  return `</div>`;
}
