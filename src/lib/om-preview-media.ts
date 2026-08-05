import {
  type MediaMap,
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

/** Escape + preserve intentional line breaks in table cells. */
function cellHtml(s: string): string {
  return esc(s).replace(/\r\n|\n|\r/g, '<br>');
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
    const widths =
      tbl.colWidths && tbl.colWidths.length === tbl.headers.length
        ? tbl.colWidths
        : equalColWidths(tbl.headers.length);

    html += `<div class="om-table-block" style="page-break-inside:avoid;break-inside:avoid;margin:12px 0 18px;">`;

    if (tbl.title) {
      html += `<p class="om-table-title" style="text-align:center;font-size:12px;font-weight:700;margin:0 0 8px;font-family:${OM_FONT_STACK};">${esc(tbl.title)}</p>`;
    }
    html += `<table class="om-table" style="width:100%;border-collapse:collapse;margin:0;font-size:11px;table-layout:fixed;font-family:${OM_FONT_STACK};page-break-inside:avoid;break-inside:avoid;">`;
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
    tbl.rows.forEach((row, ri) => {
      const bg = ri % 2 === 0 ? '#fff' : '#f5f5f5';
      html += `<tr style="background:${bg};">`;
      row.forEach((cell) => {
        html += `<td style="padding:5px 8px;border:1px solid #ccc;text-align:left;font-family:${OM_FONT_STACK};word-wrap:break-word;vertical-align:top;">${cellHtml(cell)}</td>`;
      });
      html += `</tr>`;
    });
    html += `</tbody></table>`;
    html += `</div>`;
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
