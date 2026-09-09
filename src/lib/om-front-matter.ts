/** Cover page + revision history front matter for O&M manuals */

import { OM_FONT_STACK, tableHeaderBlue } from './om-media';
import {
  brandLogoDataUrl,
  HEADER_LOGO_HEIGHT,
} from './brand-logos';
import { coverJobTitle } from './om-cover-title';

export interface OmCoverData {
  projectTitle: string;
  systemSpecs: string;
  systemImageDataUrl: string;
  systemImageWidthPercent: number;
  logoWidthPercent: number;
  numberLineAbove?: string;
  numberLineBelow?: string;
}

export interface RevisionRow {
  issue: string;
  revision: string;
  date: string;
  revisedSections: string;
  description: string;
}

export const LOGO_WIDTH_MIN = 20;
export const LOGO_WIDTH_MAX = 90;
export const DEFAULT_LOGO_WIDTH_PCT = 48;

const COVER_BODY_PX = 14;
const COVER_BANNER_PX = COVER_BODY_PX * 2;

export function clampLogoWidth(pct: number | undefined): number {
  const n = typeof pct === 'number' && !Number.isNaN(pct) ? pct : DEFAULT_LOGO_WIDTH_PCT;
  return Math.min(LOGO_WIDTH_MAX, Math.max(LOGO_WIDTH_MIN, Math.round(n)));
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
  };
}

export function defaultRevisionRows(ctx: {
  revision: string;
  revisionLabel: string;
}): RevisionRow[] {
  const today = new Date();
  const mm = String(today.getMonth() + 1).padStart(2, '0');
  const dd = String(today.getDate()).padStart(2, '0');
  const yyyy = today.getFullYear();
  return [
    {
      issue: 'IFR',
      revision: ctx.revision || '0.1',
      date: `${mm}.${dd}.${yyyy}`,
      revisedSections: 'ALL',
      description: ctx.revisionLabel || 'Initial draft for review',
    },
  ];
}

const ISSUE_LEGEND: [string, string][] = [
  ['IFR', 'ISSUED FOR REVIEW (INTERNAL/CLIENT)'],
  ['IFA', 'ISSUE FOR APPROVAL'],
];

function esc(s: string): string {
  return String(s || '')
    .replace(/&/g, '&')
    .replace(/</g, '<')
    .replace(/>/g, '>')
    .replace(/"/g, '"');
}

function coverStackLine(text: string): string {
  return `<p class="om-cover-line" style="font-size:13px;font-weight:700;margin:0 0 6px;color:#111;line-height:1.25;">${esc(text)}</p>`;
}

function coverExtraLineHtml(raw: string | undefined): string {
  return String(raw || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => coverStackLine(line))
    .join('');
}

function coverBannerHtml(): string {
  return (
    `<p class="om-cover-banner" style="` +
    `font-size:${COVER_BANNER_PX}px;line-height:1.1;font-weight:700;` +
    `margin:0;color:#111;letter-spacing:0;text-transform:uppercase;` +
    `white-space:nowrap;">OPERATION AND MAINTENANCE MANUAL</p>`
  );
}

export function pageFooterHtml(): string {
  return '';
}

export function pageHeaderHtml(projectType: string, documentNumber: string): string {
  const logo = brandLogoDataUrl(projectType);
  const h = HEADER_LOGO_HEIGHT;
  const title = (documentNumber || '').trim() || 'O&M Manual';
  return (
    '<div class="om-page-header" style="' +
    'margin-bottom:14px;padding-bottom:8px;border-bottom:1px solid #ccc;' +
    'overflow:hidden;">' +
    '<img src="' +
    logo +
    '" alt="Logo" crossorigin="anonymous" style="height:' +
    h +
    'px;width:auto;max-width:40%;float:left;display:block;border:0;" />' +
    '<span class="om-doc-number" style="' +
    'float:right;max-width:58%;text-align:right;' +
    'font-size:8px;color:#1C1C1C;font-weight:700;' +
    'font-family:Courier New,Courier,monospace;' +
    'line-height:' +
    h +
    'px;white-space:nowrap;">' +
    esc(title) +
    '</span>' +
    '<div style="clear:both;"></div>' +
    '</div>'
  );
}

export function coverProjectNumberLine(ctx: {
  projectType: string;
  projectNumber: string;
  documentNumber: string;
}): string {
  const doc = (ctx.documentNumber || '').trim();

  const parts = doc.split(/[\u2013\u2014-]/).map((p) => p.trim()).filter(Boolean);
  if (parts.length >= 3 && /^MCI$/i.test(parts[0])) {
    const type = parts[1].replace(/^MCI$/i, '').trim() || parts[1];
    const num = parts[2];
    if (type && num && !/^MCI$/i.test(num)) {
      return `MCI-${type}-${num}`;
    }
  }

  let type = (ctx.projectType || '').trim();
  let num = (ctx.projectNumber || '').trim();

  type = type.replace(/^MCI[\u2013\u2014-]*/i, '');
  num = num
    .replace(/^MCI[\u2013\u2014-]*/i, '')
    .replace(new RegExp(`^${type}[\u2013\u2014-]*`, 'i'), '')
    .trim();

  if (type && num) return `MCI-${type}-${num}`;
  if (doc) return doc;
  return 'MCI';
}

export function renderCoverPageHtml(
  ctx: {
    documentNumber: string;
    projectType: string;
    projectNumber: string;
    client: string;
    description: string;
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
    `padding:0;color:#111;background:#fff;` +
    `">`;

  html += `<table class="om-cover-frame" style="width:100%;height:9.15in;border:none;border-collapse:collapse;table-layout:fixed;">`;

  html += `<tr><td class="om-cover-top" style="border:none;padding:4px 12px 0;text-align:center;vertical-align:top;height:1%;">`;
  html += `<div style="margin:0 0 14px;">`;
  html += `<img src="${logo}" alt="Logo" crossorigin="anonymous" style="width:${logoW}%;max-width:100%;height:auto;display:inline-block;" />`;
  html += `</div>`;
  html += coverBannerHtml();
  html += `</td></tr>`;

  html += `<tr><td class="om-cover-art" style="border:none;padding:12px 8px;text-align:center;vertical-align:middle;">`;
  if (cover.systemImageDataUrl) {
    html += `<img src="${cover.systemImageDataUrl}" alt="System" style="width:${imgW}%;max-width:92%;max-height:5.15in;height:auto;display:inline-block;" />`;
  } else {
    html += `<div style="width:65%;max-width:380px;height:140px;border:1px dashed #bbb;margin:0 auto;line-height:140px;color:#999;font-size:12px;font-weight:700;">System image</div>`;
  }
  html += `</td></tr>`;

  html += `<tr><td class="om-cover-foot" style="border:none;padding:8px 12px 10px;text-align:center;vertical-align:bottom;height:1%;">`;
  html += `<p class="om-cover-line" style="font-size:${COVER_BODY_PX}px;font-weight:700;margin:0 0 6px;color:#111;line-height:1.25;">${esc(title)}</p>`;
  if (specs) html += coverStackLine(specs);
  html += above;
  html += coverStackLine(coverNumber);
  html += below;
  html += `</td></tr>`;

  html += `</table></div>`;
  return html;
}

export function renderRevisionPageHtml(
  ctx: {
    documentNumber: string;
    projectType: string;
    description: string;
  },
  rows: RevisionRow[]
): string {
  const blue = tableHeaderBlue(ctx.projectType);

  let html =
    `<div class="om-page om-revision" style="` +
    `page-break-before:always;break-before:page;` +
    `page-break-after:always;break-after:page;` +
    `font-family:${OM_FONT_STACK};width:100%;box-sizing:border-box;` +
    `padding:8px 0 16px;color:#111;background:#fff;` +
    `">`;
  html += pageHeaderHtml(ctx.projectType, ctx.documentNumber);

  html += `<h2 style="text-align:center;font-size:13px;font-weight:700;margin:0 0 10px;color:#111;">Revision History</h2>`;
  html += `<table style="width:100%;border-collapse:collapse;font-size:9px;margin-bottom:22px;table-layout:fixed;">`;
  html += `<colgroup>`;
  ['10%', '10%', '12%', '16%', '52%'].forEach((w) => {
    html += `<col style="width:${w};" />`;
  });
  html += `</colgroup>`;
  html += `<thead><tr>`;
  const headers = ['Issue', 'Revision', 'Date', 'Revised Sections', 'Amendment / Description Of Change'];
  headers.forEach((h) => {
    html += `<th style="background:${blue};color:#fff;font-weight:600;padding:5px 4px;text-align:center;border:1px solid ${blue};">${esc(h)}</th>`;
  });
  html += `</tr></thead><tbody>`;
  rows.forEach((r) => {
    html += `<tr style="background:#fff;">`;
    html += `<td style="padding:4px;border:1px solid #ccc;text-align:left;color:#111;background:#fff;">${esc(r.issue)}</td>`;
    html += `<td style="padding:4px;border:1px solid #ccc;text-align:left;color:#111;background:#fff;">${esc(r.revision)}</td>`;
    html += `<td style="padding:4px;border:1px solid #ccc;text-align:left;color:#111;background:#fff;">${esc(r.date)}</td>`;
    html += `<td style="padding:4px;border:1px solid #ccc;text-align:left;color:#111;background:#fff;">${esc(r.revisedSections)}</td>`;
    html += `<td style="padding:4px;border:1px solid #ccc;text-align:left;word-wrap:break-word;color:#111;background:#fff;">${esc(r.description)}</td>`;
    html += `</tr>`;
  });
  html += `</tbody></table>`;

  html += `<h2 style="text-align:center;font-size:13px;font-weight:700;margin:18px 0 10px;color:#111;">Issue Legend</h2>`;
  html += `<table style="width:72%;margin:0 auto 24px;border-collapse:collapse;font-size:9px;table-layout:fixed;">`;
  html += `<thead><tr>`;
  html += `<th style="background:${blue};color:#fff;font-weight:600;padding:5px 6px;text-align:center;border:1px solid ${blue};width:28%;">Revision Type</th>`;
  html += `<th style="background:${blue};color:#fff;font-weight:600;padding:5px 6px;text-align:center;border:1px solid ${blue};">Definition</th>`;
  html += `</tr></thead><tbody>`;
  ISSUE_LEGEND.forEach(([code, def]) => {
    html += `<tr style="background:#fff;">`;
    html += `<td style="padding:5px 6px;border:1px solid #ccc;text-align:left;font-weight:600;color:#111;background:#fff;">${esc(code)}</td>`;
    html += `<td style="padding:5px 6px;border:1px solid #ccc;text-align:left;word-wrap:break-word;color:#111;background:#fff;">${esc(def)}</td>`;
    html += `</tr>`;
  });
  html += `</tbody></table>`;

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
