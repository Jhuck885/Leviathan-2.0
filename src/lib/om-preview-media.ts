import {
  type MediaMap,
  type SectionMedia,
  assignFigureNumbers,
  tableHeaderBlue,
  getMedia,
} from './om-media';

/** Escape text for HTML */
function esc(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Render images + tables for one section key into HTML */
export function renderMediaHtml(
  sectionKey: string,
  mediaMap: MediaMap,
  figureNums: Map<string, number>,
  projectType: string
): string {
  const media = getMedia(mediaMap, sectionKey);
  if (!media.images.length && !media.tables.length) return '';

  const blue = tableHeaderBlue(projectType);
  let html = '';

  media.images.forEach((img) => {
    const n = figureNums.get(`${sectionKey}::${img.id}`) || 0;
    html += `<div class="om-figure">`;
    html += `<img src="${img.dataUrl}" alt="${esc(img.caption)}" style="max-width:100%;height:auto;display:block;margin:12px auto 6px;" />`;
    html += `<p class="om-figure-caption" style="text-align:center;font-size:11px;font-style:italic;margin:0 0 14px;">Figure – ${n} ${esc(img.caption)}</p>`;
    html += `</div>`;
  });

  media.tables.forEach((tbl) => {
    if (tbl.title) {
      html += `<p class="om-table-title" style="text-align:center;font-size:12px;font-weight:700;margin:16px 0 8px;">${esc(tbl.title)}</p>`;
    }
    html += `<table class="om-table" style="width:100%;border-collapse:collapse;margin:8px 0 16px;font-size:11px;">`;
    html += `<thead><tr>`;
    tbl.headers.forEach((h) => {
      html += `<th style="background:${blue};color:#fff;font-weight:600;padding:6px 8px;text-align:left;border:1px solid ${blue};">${esc(h)}</th>`;
    });
    html += `</tr></thead><tbody>`;
    tbl.rows.forEach((row, ri) => {
      const bg = ri % 2 === 0 ? '#fff' : '#f5f5f5';
      html += `<tr style="background:${bg};">`;
      row.forEach((cell) => {
        html += `<td style="padding:5px 8px;border:1px solid #ccc;">${esc(cell)}</td>`;
      });
      html += `</tr>`;
    });
    html += `</tbody></table>`;
  });

  return html;
}

/** Build ordered section keys for figure numbering (document order) */
export function orderedMediaKeys(
  fixedIds: string[],
  customByMajor: Record<number, { id: string }[]>
): string[] {
  const keys: string[] = [];
  // fixed in FIXED order, then customs per major after that major's fixed fields
  // Simpler: all fixed first in order, then customs major 1..10
  // Better: interleave by major
  for (let major = 1; major <= 10; major++) {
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

export type { SectionMedia, MediaMap };
