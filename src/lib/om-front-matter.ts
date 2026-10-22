

import { displayDocNumber } from './om-unnumbered';
import { OM_FONT_STACK, tableHeaderBlue, type SectionTable } from './om-media';
import {
  brandHeaderLogoDataUrl,
  brandLogoDataUrl,
  brandPageRule,
  HEADER_LOGO_HEIGHT,
} from './brand-logos';
import { coverJobTitle } from './om-cover-title';
import { coverBannerText, DEFAULT_COVER_BANNER } from './om-cover-banner';
import { OM_GRID_STYLE } from './om-print-table-css';
import { renderStandaloneTableHtml } from './om-preview-media';
import { resolvedTableWidth } from './om-table-col-widths';
export { coverProjectNumberLine } from './om-cover-project-number';
import { coverProjectNumberLine } from './om-cover-project-number';
import { formatInlineMarks } from './om-rich-text';
import { checkImageSrc, imageSrcAttr, imageUnavailableHtml } from './om-image-src';

export interface OmCoverData {
  projectTitle: string;
  systemSpecs: string;
  systemImageDataUrl: string;
  systemImageWidthPercent: number;
  logoWidthPercent: number;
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
  { key: 'description', label: 'Amendment / Description', print: 'Amendment / Description Of Change', width: 52 },
] as const;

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

const COVER_BODY_PX = 14;
const COVER_BANNER_PX = COVER_BODY_PX * 2;
const COVER_SPACER_PX = 16;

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
  ['IFA', 'ISSUE FOR APPROVAL'],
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

function coverStackLine(text: string): string {
  return `<p class="om-cover-line" style="font-size:13px;font-weight:700;margin:0 0 8px !important;color:#111;line-height:1.25;">${esc(text)}</p>`;
}

function coverExtraLineHtml(raw: string | undefined): string {
  return String(raw || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => coverStackLine(line))
    .join('');
}

function coverBlankLines(count: number | undefined): string {
  const n = clampCoverGap(count);
  if (n <= 0) return '';
  let html = '';
  for (let i = 0; i < n; i += 1) {
    html +=
      `<p class="om-cover-spacer" style="margin:0 !important;padding:0 !important;` +
      `line-height:${COVER_SPACER_PX}px;font-size:${COVER_SPACER_PX}px;` +
      `height:${COVER_SPACER_PX}px;">&nbsp;</p>`;
  }
  return html;
}

function coverBannerHtml(cover: OmCoverData): string {
  const text = coverBannerText({ bannerTitle: cover.bannerTitle });
  return (
    `<p class="om-cover-banner" style="` +
    `font-size:${COVER_BANNER_PX}px !important;line-height:1.1;font-weight:700;` +
    `margin:0 !important;padding:0;color:#111;letter-spacing:0;text-transform:uppercase;` +
    `white-space:nowrap;">${esc(text)}</p>`
  );
}

function tableCell(text: string, extra = ''): string {
  return `<td style="padding:4px 6px;text-align:left;color:#111;background:#fff;${extra}">${formatInlineMarks(text)}</td>`;
}

export function pageFooterHtml(): string {
  return '';
}

export function pageHeaderHtml(projectType: string, documentNumber: string): string {
  const logo = brandHeaderLogoDataUrl(projectType);
  const h = HEADER_LOGO_HEIGHT;
  const title = displayDocNumber(documentNumber) || 'O&M Manual';
  return (
    '<div class="om-page-header" style="' +
    'margin-bottom:14px;padding-bottom:8px;border-bottom:' +
    brandPageRule(projectType) +
    ';' +
    'overflow:hidden;">' +
    '<img src="' +
    logo +
    '" alt="Logo" crossorigin="anonymous" style="height:' +
    h +
    'px;width:auto;max-width:40%;float:left;display:block;border:0;" />' +
    '<span class="om-doc-number" style="' +
    'display:block;margin-left:42%;text-align:right;' +
    'font-size:8px;color:#1C1C1C;font-weight:700;' +
    'font-family:Courier New,Courier,monospace;' +
    'line-height:1.3;white-space:normal;word-break:break-word;">' +
    esc(title) +
    '</span>' +
    '<div style="clear:both;"></div>' +
    '</div>'
  );
}

export function renderCoverPageHtml(
  ctx: {
    documentNumber: string;
    projectType: string;
    projectNumber: string;
    client: string;
    description: string;
    docType?: string;
  },
  cover: OmCoverData
): string {
  const logo = brandLogoDataUrl(ctx.projectType);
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
  const coverNumber = coverProjectNumberLine(ctx);
  const above = coverExtraLineHtml(cover.numberLineAbove);
  const below = coverExtraLineHtml(cover.numberLineBelow);

  let html =
    `<div class="om-page om-cover" style="` +
    `page-break-after:always;break-after:page;` +
    `font-family:${OM_FONT_STACK};width:100%;box-sizing:border-box;` +
    `padding:8px 20px 20px;color:#111;background:#fff;text-align:center;` +
    `">`;

  html += `<div class="om-cover-logo" style="margin:0;">`;
  html += `<img src="${logo}" alt="Logo" crossorigin="anonymous" style="width:${logoW}%;max-width:100%;height:auto;display:inline-block;" />`;
  html += `</div>`;

  html += coverBlankLines(cover.gapBeforeBanner);
  html += `<div class="om-cover-top" style="margin:0;">${coverBannerHtml(cover)}</div>`;

  html += coverBlankLines(cover.gapBeforeImage);
  html += `<div class="om-cover-art" style="margin:0;">`;
  const systemImage = checkImageSrc(cover.systemImageDataUrl);
  if (systemImage.ok) {
    html += `<img src="${imageSrcAttr(systemImage.src)}" alt="System" style="width:${imgW}%;max-width:90%;max-height:5.1in !important;height:auto;display:inline-block;" />`;
  } else if (cover.systemImageDataUrl) {
    html += imageUnavailableHtml(`width:65%;max-width:380px;margin:0 auto;font-family:${OM_FONT_STACK};`);
  } else {
    html += `<div style="width:65%;max-width:380px;height:140px;border:1px dashed #bbb;margin:0 auto;line-height:140px;color:#999;font-size:12px;font-weight:700;">System image</div>`;
  }
  html += `</div>`;

  html += coverBlankLines(cover.gapBeforeTitle);
  html += `<div class="om-cover-foot">`;
  html += `<p class="om-cover-line" style="font-size:${COVER_BODY_PX}px;font-weight:700;margin:0 0 8px !important;color:#111;line-height:1.25;">${esc(title)}</p>`;
  if (specs) html += coverStackLine(specs);
  html += above;
  html += coverStackLine(coverNumber);
  html += below;
  html += `</div>`;

  html += `</div>`;
  return html;
}

function standardIssueLegendHtml(blue: string): string {
  let html = `<h2 style="text-align:center;font-size:13px;font-weight:700;margin:18px 0 10px;color:#111;">Issue Legend</h2>`;
  html += `<table class="om-grid" style="width:calc(100% - 2px);margin:0 auto 24px;font-size:9px;table-layout:fixed;">`;
  html += `<thead><tr>`;
  html += `<th style="background:${blue};color:#fff;font-weight:600;padding:5px 6px;text-align:center;width:28%;">Revision Type</th>`;
  html += `<th style="background:${blue};color:#fff;font-weight:600;padding:5px 6px;text-align:center;">Definition</th>`;
  html += `</tr></thead><tbody>`;
  ISSUE_LEGEND.forEach(([code, def]) => {
    html += `<tr style="background:#fff;">`;
    html += tableCell(code, 'font-weight:700;');
    html += tableCell(def, 'word-wrap:break-word;');
    html += `</tr>`;
  });
  html += `</tbody></table>`;
  return html;
}

function issueLegendHtml(legend: IssueLegendData, blue: string): string {
  const headers = legend.headers.length ? legend.headers : ['Column'];
  const rows = (legend.rows.length ? legend.rows : [['']]).map((row) => {
    const next = row.slice(0, headers.length);
    while (next.length < headers.length) next.push('');
    return next;
  });
  const width = resolvedTableWidth(legend.width);
  const sized = typeof legend.width === 'number' && width < 100;
  const headerSize =
    typeof legend.headerSize === 'number' && (REVISION_HEADER_SIZES as readonly number[]).includes(legend.headerSize) && legend.headerSize !== 9
      ? legend.headerSize
      : null;
  const title = (legend.title || '').trim();
  let html = '';
  if (title) {
    html += `<h2 style="text-align:center;font-size:13px;font-weight:700;margin:18px 0 10px;color:#111;">${esc(title)}</h2>`;
  }
  html += `<table class="om-grid" style="width:${sized ? `${width}%` : 'calc(100% - 2px)'};margin:0 auto 24px;font-size:9px;table-layout:fixed;">`;
  html += `<colgroup>`;
  const colW =
    headers.length === 2 ? ['28%', '72%'] : headers.map(() => `${Math.round(100 / headers.length)}%`);
  colW.forEach((w) => {
    html += `<col style="width:${w};" />`;
  });
  html += `</colgroup><thead><tr>`;
  const thSize = headerSize ? `font-size:${headerSize}px;` : '';
  headers.forEach((h) => {
    html += `<th style="background:${blue};color:#fff;font-weight:600;padding:5px 6px;text-align:center;${thSize}">${formatInlineMarks(h)}</th>`;
  });
  html += `</tr></thead><tbody>`;
  rows.forEach((row, ri) => {
    html += `<tr style="background:#fff;">`;
    const centered = legend.rowAlign?.[ri] === 'center' ? 'text-align:center;' : '';
    row.forEach((cell, i) => {
      html += tableCell(cell, (i === 0 ? 'font-weight:700;' : 'word-wrap:break-word;') + centered);
    });
    html += `</tr>`;
  });
  html += `</tbody></table>`;
  return html;
}

function revisionColumnWidths(standardWidths: number[], extraCount: number): string[] {
  const extra = Math.max(0, extraCount);
  const each = 12;
  const base = standardWidths.length ? standardWidths : [100];
  const weights = [...base, ...Array(extra).fill(each)];
  const sum = weights.reduce((n, w) => n + w, 0) || 1;
  return weights.map((n) => `${Math.round((n / sum) * 100)}%`);
}

export function renderRevisionPageHtml(
  ctx: {
    documentNumber: string;
    projectType: string;
    description: string;
  },
  rows: RevisionRow[],
  cover?: {
    revisionExtraColumns?: RevisionExtraColumn[];
    revisionHeaderSize?: number;
    revisionHiddenColumns?: string[];
    revisionHeaderLabels?: Partial<Record<string, string>>;
    revisionTableWidth?: number;
    issueLegend?: IssueLegendData | null;
    revisionTables?: SectionTable[];
  } | null
): string {
  const blue = tableHeaderBlue(ctx.projectType);
  const extras = revisionExtraColumns(cover);
  const headerSize = revisionHeaderSize(cover);
  const visible = visibleRevisionColumns(cover);
  const standard = visible.length === REVISION_STANDARD_COLUMNS.length && !extras.length && !headerSize;

  let html =
    `<div class="om-page om-revision" style="` +
    `page-break-before:always;break-before:page;` +
    `page-break-after:always;break-after:page;` +
    `font-family:${OM_FONT_STACK};width:100%;box-sizing:border-box;` +
    `padding:8px 2px 16px 0;overflow:visible;color:#111;background:#fff;` +
    `--om-table-blue:${blue};` +
    `">`;
  html += `<style>${OM_GRID_STYLE}</style>`;
  html += pageHeaderHtml(ctx.projectType, ctx.documentNumber);

  html += `<h2 style="text-align:center;font-size:13px;font-weight:700;margin:0 0 10px;color:#111;">Revision History</h2>`;
  const tableWidth = resolvedTableWidth(cover?.revisionTableWidth);
  const sized = typeof cover?.revisionTableWidth === 'number' && tableWidth < 100;
  html += `<table class="om-grid" style="width:${sized ? `${tableWidth}%` : 'calc(100% - 2px)'};margin:0 auto 22px;font-size:9px;table-layout:fixed;">`;
  html += `<colgroup>`;
  const widths = standard
    ? ['10%', '10%', '12%', '16%', '52%']
    : revisionColumnWidths(visible.map((col) => col.width), extras.length);
  widths.forEach((w) => {
    html += `<col style="width:${w};" />`;
  });
  html += `</colgroup>`;
  html += `<thead><tr>`;
  const headers = [
    ...visible.map((col) => revisionHeaderText(cover, col.key, col.print)),
    ...extras.map((col) => col.label || 'Column'),
  ];
  const thSize = headerSize ? `font-size:${headerSize}px;` : '';
  headers.forEach((h) => {
    html += `<th style="background:${blue};color:#fff;font-weight:600;padding:5px 4px;text-align:center;${thSize}">${formatInlineMarks(h)}</th>`;
  });
  html += `</tr></thead><tbody>`;
  rows.forEach((r) => {
    html += `<tr style="background:#fff;">`;
    const centered = r.rowAlign === 'center' ? 'text-align:center;' : '';
    visible.forEach((col) => {
      const text = r[col.key] || '';
      html += tableCell(
        text,
        (col.key === 'issue' ? 'font-weight:700;' : col.key === 'description' ? 'word-wrap:break-word;' : '') + centered
      );
    });
    extras.forEach((col) => {
      html += tableCell((r.extra || {})[col.id] || '', 'word-wrap:break-word;' + centered);
    });
    html += `</tr>`;
  });
  html += `</tbody></table>`;

  if (cover?.issueLegend !== null) {
    html += cover?.issueLegend ? issueLegendHtml(cover.issueLegend, blue) : standardIssueLegendHtml(blue);
  }

  (cover?.revisionTables || []).forEach((tbl) => {
    if (!tbl || !tbl.headers || !tbl.headers.length) return;
    html += renderStandaloneTableHtml(tbl, ctx.projectType);
  });

  html += `</div>`;
  return html;
}

export function renderTocPageStart(projectType: string, _description: string, documentNumber: string): string {
  let html =
    `<div class="om-page om-toc" style="` +
    `page-break-before:always;break-before:page;` +
    `page-break-after:always;break-after:page;` +
    `font-family:${OM_FONT_STACK};width:100%;box-sizing:border-box;` +
    `padding:8px 0 16px;color:#111;background:#fff;` +
    `">`;
  html += pageHeaderHtml(projectType, documentNumber);
  html += `<h2 style="text-align:center;font-size:14px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;margin:0 0 16px;color:#111;">Table of Contents</h2>`;
  return html;
}

export function renderTocPageEnd(): string {
  return `</div>`;
}
