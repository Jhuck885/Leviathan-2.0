import {
  type MediaMap,
  type SectionTable,
  assignFigureNumbers,
  tableHeaderBlue,
  getMedia,
  equalColWidths,
  clampFigureWidth,
  OM_FONT_STACK,
} from './om-media';
import { MAJOR_SECTION_COUNT } from './om-template';
import { renderSafetyAlertsHtml } from './om-safety';

function esc(s: string): string {
  return s
    .replace(/&/g, '&')
    .replace(/</g, '<')
    .replace(/>/g, '>')
    .replace(/"/g, '"');
}

function cellHtml(s: string): string {
  return esc(s).replace(/\r\n|\n|\r/g, '<br>');
}

/**
 * TOC-style attachment line: Title ........ page
 * Uses display:table so leader dots survive Chrome print.
 * Empty page defaults to "X" (Acrobat fill-in after pack merge).
 */
function renderTocAttachmentLine(title: string, page: string): string {
  const pageStr = (page || '').trim() || 'X';
  return (
    `<div class="om-attach-line" style="` +
    `display:table;width:100%;table-layout:fixed;` +
    `font-size:12px;line-height:1.6;` +
    `padding:2px 0;color:#111;font-family:${OM_FONT_STACK};` +
    `">` +
    `<span class="om-attach-title" style="display:table-cell;width:auto;white-space:nowrap;vertical-align:bottom;padding-right:4px;font-family:${OM_FONT_STACK};">${esc(title)}</span>` +
    `<span class="om-attach-dots" style="display:table-cell;width:99%;border-bottom:1px dotted #555;vertical-align:bottom;line-height:1em;">&nbsp;</span>` +
    `<span class="om-attach-page" style="display:table-cell;width:2em;text-align:right;white-space:nowrap;vertical-align:bottom;padding-left:4px;font-family:${OM_FONT_STACK};">${esc(pageStr)}</span>` +
    `</div>`
  );
}

/**
 * Attachment index — dotted-leader TOC lines only.
 * No blue table header. Generic "Attachment Index" titles are suppressed
 * so extra/empty indexes never print as bare labels.
 */
function renderTocTable(tbl: SectionTable): string {
  const rows = tbl.rows.filter((row) => (row[0] || '').trim());
  if (!rows.length) return '';

  let html = `<div class="om-attach-index" style="margin:12px 0 18px;font-family:${OM_FONT_STACK};">`;
  const title = (tbl.title || '').trim();
  // Keep real section labels (e.g. "Section 10 — Attached Documentation").
  // Never print the placeholder "Attachment Index" header.
  if (title && title.toLowerCase() !== 'attachment index') {
    html += `<p style="font-size:12px;font-weight:700;margin:0 0 10px;color:#111;font-family:${OM_FONT_STACK};">${esc(title)}</p>`;
  }
  rows.forEach((row) => {
    const name = (row[0] || '').trim();
    const page = row[1] || '';
    html += renderTocAttachmentLine(name, page);
  });
  html += `</div>`;
  return html;
}

function renderGridTable(tbl: SectionTable, blue: string): string {
  const widths =
    tbl.colWidths && tbl.colWidths.length === tbl.headers.length
      ? tbl.colWidths
      : equalColWidths(tbl.headers.length);

  // Do NOT set page-break-inside:avoid on body tables — large tables must
  // break across pages so thead can repeat and content is not clipped.
  let html = `<div class="om-table-block" style="margin:12px 0 18px;">`;

  if (tbl.title) {
    html += `<p class="om-table-title" style="text-align:center;font-size:12px;font-weight:700;margin:0 0 8px;font-family:${OM_FONT_STACK};">${esc(tbl.title)}</p>`;
  }
  html += `<table class="om-table" style="width:100%;border-collapse:collapse;margin:0;font-size:11px;table-layout:fixed;font-family:${OM_FONT_STACK};">`;
  html += `<colgroup>`;
  widths.forEach((w) => {
    html += `<col style="width:${w}%;" />`;
  });
  html += `</colgroup>`;
  html += `<thead><tr>`;
  tbl.headers.forEach((h) => {
    html += `<th style="background:${blue};color:#fff;font-weight:600;padding:6px 8px;text-align:center;border:1px solid ${blue};font-family:${OM_FONT_STACK};">${esc(h)}</th>`;
  });
  html += `</tr></thead><tbody>`;
  tbl.rows.forEach((row) => {
    html += `<tr style="background:#fff;">`;
    row.forEach((cell) => {
      html += `<td style="padding:5px 8px;border:1px solid #ccc;text-align:left;font-family:${OM_FONT_STACK};word-wrap:break-word;vertical-align:top;background:#fff;">${cellHtml(cell)}</td>`;
    });
    html += `</tr>`;
  });
  html += `</tbody></table>`;
  html += `</div>`;
  return html;
}

export function renderMediaHtml(
  sectionKey: string,
  mediaMap: MediaMap,
  figureNums: Map<string, number>,
  projectType: string
): string {
  const media = getMedia(mediaMap, sectionKey);
  if (!media.images.length && !media.tables.length && !media.alerts.length) return '';

  const blue = tableHeaderBlue(projectType);
  let html = '';

  html += renderSafetyAlertsHtml(media.alerts);

  media.images.forEach((img) => {
    const n = figureNums.get(`${sectionKey}::${img.id}`) || 0;
    const w = clampFigureWidth(img.widthPercent);
    html += `<div class="om-figure" style="margin:12px 0 16px;text-align:center;page-break-inside:avoid;break-inside:avoid;">`;
    html += `<img src="${img.dataUrl}" alt="${esc(img.caption)}" style="width:${w}%;max-width:${w}%;height:auto;display:block;margin:0 auto 6px;" />`;
    html += `<p class="om-figure-caption" style="text-align:center;font-size:11px;font-style:italic;margin:0;font-family:${OM_FONT_STACK};">Figure – ${n} ${esc(img.caption)}</p>`;
    html += `</div>`;
  });

  media.tables.forEach((tbl) => {
    if (tbl.variant === 'toc') {
      html += renderTocTable(tbl);
    } else {
      html += renderGridTable(tbl, blue);
    }
  });

  return html;
}

export function orderedMediaKeys(
  fixedIds: string[],
  customByMajor: Record<number, { id: string }[]>
): string[] {
  const keys: string[] = [];
  for (let major = 1; major <= MAJOR_SECTION_COUNT; major++) {
    fixedIds
      .filter((id) => id === 's' + major || id.startsWith('s' + major + '_'))
      .forEach((id) => keys.push(id));
    (customByMajor[major] || []).forEach((s) => keys.push(s.id));
  }
  return keys;
}

export function buildFigureMap(
  mediaMap: MediaMap,
  fixedIds: string[],
  customByMajor: Record<number, { id: string }[]>
): Map<string, number> {
  return assignFigureNumbers(orderedMediaKeys(fixedIds, customByMajor), mediaMap);
}

export type { MediaMap };
