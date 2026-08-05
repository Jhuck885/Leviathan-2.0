/** Cover page + revision history front matter for O&M manuals */

import { OM_FONT_STACK, tableHeaderBlue } from './om-media';
import {
  brandLogoDataUrl,
  HEADER_LOGO_HEIGHT,
  COVER_LOGO_HEIGHT,
  FTX_BRAND_BLUE,
} from './brand-logos';

export interface OmCoverData {
  projectTitle: string;
  systemSpecs: string;
  systemImageDataUrl: string;
  systemImageWidthPercent: number;
}

export interface RevisionRow {
  issue: string;
  revision: string;
  date: string;
  revisedSections: string;
  description: string;
}

export function emptyCover(): OmCoverData {
  return {
    projectTitle: '',
    systemSpecs: '',
    systemImageDataUrl: '',
    systemImageWidthPercent: 70,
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
    { issue: '', revision: '', date: '', revisedSections: '', description: '' },
    { issue: '', revision: '', date: '', revisedSections: '', description: '' },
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
  ['IFC', 'ISSUED FOR REVIEW / CLIENT FINAL'],
  ['AS-BUILT', 'RECORD COPY WITH FIELD CHANGES'],
];

export const FTX_CONTACT = {
  phoneDisplay: '+1 (800) 735-1097',
  phoneHref: 'tel:+18007351097',
  faxDisplay: 'Fax: 972-247-8991',
  webDisplay: 'https://mciflowtronex.com/',
  webHref: 'https://mciflowtronex.com/',
} as const;

function esc(s: string): string {
  return s
    .replace(/&/g, '&')
    .replace(/</g, '<')
    .replace(/>/g, '>')
    .replace(/"/g, '"');
}

/** Shared contact line used in every page footer (matches official FTX plates). */
export function contactLineHtml(): string {
  const c = FTX_CONTACT;
  return (
    `<a href="${c.phoneHref}" style="color:#555;text-decoration:none;">${esc(c.phoneDisplay)}</a>` +
    ` <span style="margin:0 6px;color:#999;">|</span> ` +
    `<span style="color:#555;">${esc(c.faxDisplay)}</span>` +
    ` <span style="margin:0 6px;color:#999;">|</span> ` +
    `<a href="${c.webHref}" target="_blank" rel="noopener noreferrer" style="color:${FTX_BRAND_BLUE};text-decoration:underline;">${esc(c.webDisplay)}</a>`
  );
}

/**
 * Standard interior footer — sits at the bottom of the content flow on every page.
 * Matches the official FTX O&M plate footers.
 */
export function pageFooterHtml(pageLabel?: string): string {
  const pageBit = pageLabel
    ? `<span style="float:right;color:#555;">${esc(pageLabel)}</span>`
    : '';
  return (
    `<div class="om-page-footer" style="` +
    `margin-top:28px;padding-top:8px;border-top:1px solid #ccc;` +
    `font-family:${OM_FONT_STACK};font-size:9px;line-height:1.4;color:#555;` +
    `overflow:hidden;clear:both;` +
    `">` +
    `<span style="float:left;">${contactLineHtml()}</span>` +
    pageBit +
    `<div style="clear:both;"></div></div>`
  );
}

export function pageHeaderHtml(projectType: string, docTitle: string): string {
  const logo = brandLogoDataUrl(projectType);
  const h = HEADER_LOGO_HEIGHT;
  return (
    '<div class="om-page-header" style="margin-bottom:14px;padding-bottom:8px;border-bottom:1px solid #ccc;overflow:hidden;font-family:' +
    OM_FONT_STACK +
    ';">' +
    '<img src="' +
    logo +
    '" alt="Logo" crossorigin="anonymous" style="height:' +
    h +
    'px;width:auto;max-width:42%;float:left;display:block;" />' +
    '<span style="float:right;font-size:10px;color:#333;line-height:' +
    h +
    'px;max-width:55%;text-align:right;font-weight:600;">' +
    esc(docTitle) +
    '</span><div style="clear:both;"></div></div>'
  );
}

/** Cover footer pinned to bottom of the cover page (Word-style footer). */
function coverFooterHtml(): string {
  const c = FTX_CONTACT;
  const linkColor = FTX_BRAND_BLUE;
  return (
    `<div class="om-cover-footer" style="` +
    `position:absolute;bottom:18px;left:8px;right:8px;` +
    `text-align:center;` +
    `font-family:${OM_FONT_STACK};font-size:10px;line-height:1.6;color:#444;` +
    `">` +
    `<div style="display:inline-block;max-width:100%;">` +
    `<a href="${c.phoneHref}" style="color:${linkColor};text-decoration:none;margin:0 10px;white-space:nowrap;">${esc(c.phoneDisplay)}</a>` +
    `<span style="color:#aaa;margin:0 4px;">|</span>` +
    `<span style="margin:0 10px;white-space:nowrap;color:#444;">${esc(c.faxDisplay)}</span>` +
    `<span style="color:#aaa;margin:0 4px;">|</span>` +
    `<a href="${c.webHref}" target="_blank" rel="noopener noreferrer" style="color:${linkColor};text-decoration:underline;margin:0 10px;white-space:nowrap;">${esc(c.webDisplay)}</a>` +
    `</div></div>`
  );
}

function shortDocTitle(ctx: {
  documentNumber: string;
  description: string;
  projectType: string;
}): string {
  return ctx.description || 'O&M Manual';
}

export function coverProjectNumberLine(ctx: {
  projectType: string;
  projectNumber: string;
  documentNumber: string;
}): string {
  const type = (ctx.projectType || '').trim();
  const num = (ctx.projectNumber || '').trim();
  if (type && num) return `MCI-${type}-${num}`;
  const parts = ctx.documentNumber.split(/[–—-]/).filter(Boolean);
  if (parts.length >= 3) return parts.slice(0, 3).join('-');
  return ctx.documentNumber;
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
  const title = cover.projectTitle.trim() || ctx.description || ctx.client || 'Project';
  const specs = cover.systemSpecs.trim();
  const imgW = Math.min(100, Math.max(10, cover.systemImageWidthPercent || 70));
  const coverNumber = coverProjectNumberLine(ctx);

  // position:relative + absolute footer pins contact to bottom of the page
  // (avoids flex min-height which previously blanked html2canvas)
  let html =
    `<div class="om-page om-cover" style="` +
    `page-break-after:always;break-after:page;` +
    `font-family:${OM_FONT_STACK};width:100%;box-sizing:border-box;` +
    `display:block;padding:12px 8px 48px;color:#111;background:#fff;` +
    `position:relative;min-height:9.6in;` +
    `">`;

  html += `<div style="text-align:center;margin:4px 0 16px;">`;
  html += `<img src="${logo}" alt="Flowtronex" crossorigin="anonymous" style="height:${COVER_LOGO_HEIGHT}px;width:auto;max-width:260px;display:inline-block;" />`;
  html += `</div>`;

  html += `<div style="text-align:center;">`;
  if (cover.systemImageDataUrl) {
    html += `<div style="margin:8px auto 24px;text-align:center;">`;
    html += `<img src="${cover.systemImageDataUrl}" alt="System" style="width:${imgW}%;max-width:100%;height:auto;display:inline-block;" />`;
    html += `</div>`;
  } else {
    html += `<div style="width:65%;max-width:380px;height:140px;border:1px dashed #bbb;margin:12px auto 24px;line-height:140px;color:#999;font-size:12px;">System image</div>`;
  }
  html += `</div>`;

  html += `<div style="text-align:center;padding:8px 12px 8px;">`;
  html += `<p style="font-size:15px;font-weight:700;margin:0 0 18px;color:#111;letter-spacing:0.02em;">Operation and Maintenance Manual</p>`;
  html += `<p style="font-size:14px;font-weight:700;margin:0 0 16px;color:#111;">${esc(title)}</p>`;
  if (specs) {
    html += `<p style="font-size:13px;margin:0 0 16px;color:#222;">${esc(specs)}</p>`;
  }
  html += `<p style="font-size:13px;font-weight:600;margin:0 0 8px;color:#111;">${esc(coverNumber)}</p>`;
  html += `</div>`;

  html += coverFooterHtml();
  html += `</div>`;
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
  const headerTitle = shortDocTitle(ctx);

  let html = `<div class="om-page om-revision" style="page-break-after:always;break-after:page;font-family:${OM_FONT_STACK};width:100%;box-sizing:border-box;padding:8px 0 16px;color:#111;background:#fff;">`;
  html += pageHeaderHtml(ctx.projectType, headerTitle);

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
  rows.forEach((r, i) => {
    const bg = i % 2 === 0 ? '#fff' : '#f5f5f5';
    html += `<tr style="background:${bg};">`;
    html += `<td style="padding:4px;border:1px solid #ccc;text-align:left;color:#111;">${esc(r.issue)}</td>`;
    html += `<td style="padding:4px;border:1px solid #ccc;text-align:left;color:#111;">${esc(r.revision)}</td>`;
    html += `<td style="padding:4px;border:1px solid #ccc;text-align:left;color:#111;">${esc(r.date)}</td>`;
    html += `<td style="padding:4px;border:1px solid #ccc;text-align:left;color:#111;">${esc(r.revisedSections)}</td>`;
    html += `<td style="padding:4px;border:1px solid #ccc;text-align:left;word-wrap:break-word;color:#111;">${esc(r.description)}</td>`;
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
    html += `<tr>`;
    html += `<td style="padding:5px 6px;border:1px solid #ccc;text-align:left;font-weight:600;color:#111;">${esc(code)}</td>`;
    html += `<td style="padding:5px 6px;border:1px solid #ccc;text-align:left;word-wrap:break-word;color:#111;">${esc(def)}</td>`;
    html += `</tr>`;
  });
  html += `</tbody></table>`;

  // Footer on revision page
  html += pageFooterHtml('1');

  html += `</div>`;
  return html;
}

export function renderTocPageStart(projectType: string, description: string, _documentNumber: string): string {
  const headerTitle = description || 'O&M Manual';
  let html = `<div class="om-page om-toc" style="page-break-after:always;break-after:page;font-family:${OM_FONT_STACK};width:100%;box-sizing:border-box;padding:8px 0 16px;color:#111;background:#fff;">`;
  html += pageHeaderHtml(projectType, headerTitle);
  html += `<h2 style="text-align:center;font-size:14px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;margin:0 0 16px;color:#111;">Table of Contents</h2>`;
  return html;
}

export function renderTocPageEnd(): string {
  // Footer closes the TOC page
  return pageFooterHtml() + `</div>`;
}
