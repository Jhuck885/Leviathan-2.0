/** Cover page + revision history front matter for O&M manuals */

import { OM_FONT_STACK, tableHeaderBlue } from './om-media';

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

const FTX_LOGO =
  'https://raw.githubusercontent.com/Jhuck885/Leviathan/feat/nextjs-scaffold/MCI_Primary_Red_Logo.png';
const FTX_FOOTER =
  '+1 (800) 735-1097 &nbsp;|&nbsp; Fax: 972-247-8991 &nbsp;|&nbsp; <a href="https://mciflowtronex.com/" style="color:#1565A3;text-decoration:none;">https://mciflowtronex.com/</a>';
const WET_FOOTER =
  '+1 (800) 735-1097 &nbsp;|&nbsp; Fax: 972-247-8991 &nbsp;|&nbsp; <a href="https://mciflowtronex.com/" style="color:#1565A3;text-decoration:none;">https://mciflowtronex.com/</a>';

function esc(s: string): string {
  return s
    .replace(/&/g, '&')
    .replace(/</g, '<')
    .replace(/>/g, '>')
    .replace(/"/g, '"');
}

function isWet(projectType: string): boolean {
  return projectType === 'TRT';
}

function brandLogoUrl(_projectType: string): string {
  return FTX_LOGO;
}

function footerHtml(projectType: string): string {
  return isWet(projectType) ? WET_FOOTER : FTX_FOOTER;
}

function shortDocTitle(ctx: {
  documentNumber: string;
  description: string;
  projectType: string;
}): string {
  return ctx.description || 'O&M Manual';
}

/**
 * Cover line matches official sample: MCI-PS-166249
 * (MCI + project type + project number only — not the full register number)
 */
export function coverProjectNumberLine(ctx: {
  projectType: string;
  projectNumber: string;
  documentNumber: string;
}): string {
  const type = (ctx.projectType || '').trim();
  const num = (ctx.projectNumber || '').trim();
  if (type && num) return `MCI-${type}-${num}`;
  // Fallback: first three segments of full document number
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
  const logo = brandLogoUrl(ctx.projectType);
  const title = cover.projectTitle.trim() || ctx.description || ctx.client || 'Project';
  const specs = cover.systemSpecs.trim();
  const imgW = Math.min(200, Math.max(10, cover.systemImageWidthPercent || 70));
  const coverNumber = coverProjectNumberLine(ctx);

  let html = `<div class="om-page om-cover" style="page-break-after:always;font-family:${OM_FONT_STACK};text-align:center;min-height:9.5in;display:flex;flex-direction:column;box-sizing:border-box;padding:0.2in 0.3in;">`;
  html += `<div style="margin-bottom:18px;"><img src="${logo}" alt="MCI" style="height:48px;width:auto;" /></div>`;
  html += `<div style="flex:1;display:flex;align-items:center;justify-content:center;margin:12px 0 24px;">`;
  if (cover.systemImageDataUrl) {
    html += `<img src="${cover.systemImageDataUrl}" alt="System" style="width:${imgW}%;max-width:${imgW}%;height:auto;display:block;margin:0 auto;" />`;
  } else {
    html += `<div style="width:70%;max-width:420px;height:220px;border:1px dashed #bbb;display:flex;align-items:center;justify-content:center;color:#999;font-size:12px;margin:0 auto;">System image</div>`;
  }
  html += `</div>`;
  html += `<div style="margin-top:auto;padding-bottom:28px;">`;
  html += `<p style="font-size:16px;font-weight:700;margin:0 0 14px;color:#111;">Operation and Maintenance Manual</p>`;
  html += `<p style="font-size:14px;font-weight:700;margin:0 0 10px;color:#111;">${esc(title)}</p>`;
  if (specs) html += `<p style="font-size:13px;margin:0 0 14px;color:#222;">${esc(specs)}</p>`;
  // Official sample: MCI-PS-166249 (project number line — not full register string)
  html += `<p style="font-size:13px;font-weight:600;margin:0 0 28px;color:#111;letter-spacing:0.02em;">${esc(coverNumber)}</p>`;
  html += `<p style="font-size:10px;color:#555;margin:0;">${footerHtml(ctx.projectType)}</p>`;
  html += `</div></div>`;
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
  const logo = brandLogoUrl(ctx.projectType);
  const headerTitle = shortDocTitle(ctx);

  let html = `<div class="om-page om-revision" style="page-break-after:always;font-family:${OM_FONT_STACK};box-sizing:border-box;padding:0.15in 0.2in;min-height:9.5in;position:relative;">`;
  html += `<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:28px;padding-bottom:8px;border-bottom:1px solid #ddd;">`;
  html += `<img src="${logo}" alt="MCI" style="height:32px;width:auto;" /><span style="font-size:11px;color:#444;">${esc(headerTitle)}</span></div>`;
  html += `<h2 style="text-align:center;font-size:14px;font-weight:700;margin:0 0 12px;color:#111;">Revision History</h2>`;
  html += `<table style="width:100%;border-collapse:collapse;font-size:11px;margin-bottom:28px;table-layout:fixed;"><thead><tr>`;
  const headers = ['Issue', 'Revision', 'Date', 'Revised Sections', 'Amendment / Description Of Change'];
  const colW = ['12%', '12%', '14%', '18%', '44%'];
  headers.forEach((h, i) => {
    html += `<th style="background:${blue};color:#fff;font-weight:600;padding:7px 8px;text-align:center;border:1px solid ${blue};width:${colW[i]};">${h}</th>`;
  });
  html += `</tr></thead><tbody>`;
  rows.forEach((r) => {
    html += `<tr>`;
    [r.issue, r.revision, r.date, r.revisedSections, r.description].forEach((cell) => {
      html += `<td style="padding:6px 8px;border:1px solid #ccc;text-align:left;">${esc(cell || '')}</td>`;
    });
    html += `</tr>`;
  });
  html += `</tbody></table>`;
  html += `<h2 style="text-align:center;font-size:14px;font-weight:700;margin:24px 0 12px;color:#111;">Issue Legend</h2>`;
  html += `<table style="width:70%;margin:0 auto;border-collapse:collapse;font-size:11px;"><thead><tr>`;
  html += `<th style="background:${blue};color:#fff;font-weight:600;padding:7px 8px;text-align:center;border:1px solid ${blue};width:28%;">Revision Type</th>`;
  html += `<th style="background:${blue};color:#fff;font-weight:600;padding:7px 8px;text-align:center;border:1px solid ${blue};">Definition</th>`;
  html += `</tr></thead><tbody>`;
  ISSUE_LEGEND.forEach(([code, def]) => {
    html += `<tr><td style="padding:6px 8px;border:1px solid #ccc;text-align:left;font-weight:600;">${code}</td>`;
    html += `<td style="padding:6px 8px;border:1px solid #ccc;text-align:left;">${def}</td></tr>`;
  });
  html += `</tbody></table>`;
  html += `<div style="position:absolute;bottom:0.15in;left:0.2in;right:0.2in;display:flex;justify-content:space-between;align-items:center;font-size:9px;color:#555;border-top:1px solid #ddd;padding-top:6px;">`;
  html += `<span>${footerHtml(ctx.projectType)}</span><span>1</span></div></div>`;
  return html;
}

export function renderTocPageStart(projectType: string, description: string, _documentNumber: string): string {
  const logo = brandLogoUrl(projectType);
  const headerTitle = description || 'O&M Manual';
  let html = `<div class="om-page om-toc" style="page-break-after:always;font-family:${OM_FONT_STACK};box-sizing:border-box;padding:0.15in 0.2in;">`;
  html += `<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:24px;padding-bottom:8px;border-bottom:1px solid #ddd;">`;
  html += `<img src="${logo}" alt="MCI" style="height:32px;width:auto;" /><span style="font-size:11px;color:#444;">${esc(headerTitle)}</span></div>`;
  html += `<h2 style="text-align:center;font-size:15px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;margin:0 0 18px;color:#111;">Table of Contents</h2>`;
  return html;
}

export function renderTocPageEnd(): string {
  return `</div>`;
}
