import {
  type MediaMap,
  type SectionPdfAttachment,
  type SectionTable,
  type SectionTextBox,
  assignFigureNumbers,
  assignFigureNumbersByArrayOrder,
  tableHeaderBlue,
  getMedia,
  equalColWidths,
  OM_FONT_STACK,
  ensureBlockOrder,
  orderedTextBoxIds,
  orderedImageIds,
  sectionTextBoxes,
  syncedRowKinds,
  tableCellAlign,
  parseCellChoices,
  parseCellBody,
  cellHasAlertMarker,
  tableCellImage,
  CELL_IMAGE_MAX_HEIGHT,
} from './om-media';
import { checkImageSrc, imageSrcAttr, imageUnavailableHtml } from './om-image-src';
import { pageBreakClass } from './om-page-break';
import {
  attachIndexFillTargetIndex,
  attachmentIndexPrintTitle,
  reconcileAttachmentIndex,
  syncedRowPdfIds,
} from './om-attach-index';
import { bodyFontSizeCss, tableTitleFontSizeCss } from './om-body-typo';
import { printMarkerTag, renderOneFigureHtml } from './om-figure-html';
import { MAJOR_SECTION_COUNT } from './om-template';
import { renderSafetyAlertHtml, renderSafetyLegendHtml } from './om-safety';
import { escHtml, visibleRichText, formatRichText, formatInlineMarks, formatScriptMarks } from './om-rich-text';
import { buildTableCaptionMap, stripTableNumberPrefix } from './om-table-numbering';
import { resolvedTableWidth } from './om-table-col-widths';
import { tableMergeLayout } from './om-table-merge';

const TABLE_LINE = '#111';

function esc(s: string): string {
  return escHtml(s);
}

function choiceBox(on: boolean): string {
  return `<span style="display:inline-block;width:11px;height:11px;min-width:11px;border:1px solid #111;text-align:center;line-height:9px;font-size:9px;margin-right:4px;vertical-align:middle;font-family:${OM_FONT_STACK};">${on ? '✓' : ''}</span>`;
}

function cellBodyHtml(
  rest: string,
  linkColor: string,
  align: 'left' | 'center' | 'right',
  legend?: unknown
): string {
  // No marker: identical to the pre-alert path (freeze byte-identity).
  if (!cellHasAlertMarker(rest)) {
    return rest.trim()
      ? formatRichText(rest, { linkColor, keepBlankRuns: true, ...(align === 'left' ? {} : { align }) })
      : '';
  }
  const parts = parseCellBody(rest);
  let html = '';
  parts.forEach((part) => {
    if (part.kind === 'text') {
      const t = part.text;
      if (!t.trim()) return;
      html += formatRichText(t, { linkColor, keepBlankRuns: true, ...(align === 'left' ? {} : { align }) });
      return;
    }
    html += renderSafetyAlertHtml(
      { id: 'cell-alert', type: part.type, message: part.message },
      linkColor,
      legend,
      { bare: true }
    );
  });
  return html;
}

function cellHtml(
  s: string,
  linkColor: string,
  align: 'left' | 'center' | 'right' = 'left',
  legend?: unknown
): string {
  const { choices, rest } = parseCellChoices(s);
  const body = cellBodyHtml(rest, linkColor, align, legend);
  if (!choices.length) {
    // Match prior fallback when rest is empty after trim and there are no choices.
    if (!cellHasAlertMarker(rest) && !body) {
      return formatRichText(s, { linkColor, keepBlankRuns: true, ...(align === 'left' ? {} : { align }) });
    }
    return body;
  }
  let html = body;
  html += `<div style="display:grid;grid-template-columns:1fr 1fr;gap:3px 14px;${body ? 'margin-top:4px;' : ''}">`;
  choices.forEach((choice) => {
    html += `<span style="display:flex;align-items:flex-start;">${choiceBox(choice.on)}<span>${esc(choice.label) || '&nbsp;'}</span></span>`;
  });
  html += `</div>`;
  return html;
}

function cellImageHtml(src: string): string {
  if (!src) return '';
  const check = checkImageSrc(src);
  if (check.ok) {
    return (
      `<img class="om-cell-image" src="${imageSrcAttr(check.src)}" alt=""` +
      ` style="max-width:100%;width:auto;height:auto;max-height:${CELL_IMAGE_MAX_HEIGHT};display:block;margin:0 auto 4px;" />`
    );
  }
  return imageUnavailableHtml('min-height:80px;margin-bottom:4px;');
}

function renderTocAttachmentLine(
  title: string,
  page: string,
  opts?: { pdfId?: string | null; missing?: boolean }
): string {
  const pageStr = (page || '').trim() || 'X';
  const pdfAttr = opts?.pdfId ? ` data-pdf-id="${esc(opts.pdfId)}"` : '';
  const missingAttr = opts?.missing ? ' data-attach-missing="1"' : '';
  return (
    `<div class="om-attach-line"${pdfAttr}${missingAttr} style="` +
    `display:table;width:calc(100% - 2px);table-layout:fixed;` +
    `font-size:12px;line-height:1.6;` +
    `padding:2px 0;color:#111;font-family:${OM_FONT_STACK};` +
    `">` +
    `<span class="om-attach-title" style="display:table-cell;width:auto;white-space:nowrap;vertical-align:bottom;padding-right:4px;font-family:${OM_FONT_STACK};">${esc(title)}</span>` +
    `<span class="om-attach-dots" style="display:table-cell;width:99%;border-bottom:1px dotted #555;vertical-align:bottom;line-height:1em;">&nbsp;</span>` +
    `<span class="om-attach-page" style="display:table-cell;width:2em;text-align:right;white-space:nowrap;vertical-align:bottom;padding-left:4px;font-family:${OM_FONT_STACK};">${esc(pageStr)}</span>` +
    `</div>`
  );
}

function isRedundantSectionTitle(title: string): boolean {
  const t = (title || '').trim();
  if (!t) return true;
  if (/^attachment index$/i.test(t)) return true;
  if (/^section\s+\d+(\s+[\u2013\u2014\-].*)?$/i.test(t)) return true;
  return false;
}

function renderTocTable(tbl: SectionTable, pdfs?: SectionPdfAttachment[]): string {
  // Reconcile at print so every attached PDF is listed even if the stored index lagged.
  const effective = Array.isArray(pdfs) ? reconcileAttachmentIndex(tbl, pdfs) : tbl;
  const kinds = syncedRowKinds(effective);
  const pdfIds = syncedRowPdfIds(effective);
  const pdfById = new Map((pdfs || []).map((p) => [p.id, p]));
  const rowIndexes: number[] = [];
  effective.rows.forEach((row, i) => {
    if (kinds[i] !== 'data') return;
    const linked = pdfIds[i];
    const title = (row[0] || '').trim();
    // Linked rows always print (even when title empty / file missing); hand rows need a title.
    if (!linked && !title) return;
    rowIndexes.push(i);
  });
  if (!rowIndexes.length) return '';

  let html = `<div class="om-attach-index" style="margin:8px 0 18px;font-family:${OM_FONT_STACK};">`;
  const heading = (effective.title || '').trim();
  if (heading && !isRedundantSectionTitle(heading)) {
    html += `<p style="font-size:12px;font-weight:700;margin:0 0 10px;color:#111;font-family:${OM_FONT_STACK};">${esc(visibleRichText(heading))}</p>`;
  }
  rowIndexes.forEach((i) => {
    const row = effective.rows[i] || [];
    const pdfId = pdfIds[i];
    const pdf = pdfId ? pdfById.get(pdfId) : undefined;
    const nameRaw = (row[0] || '').trim();
    // Attachment Index text prints plain: marker text pasted in from a table cell is dropped.
    const title = pdfId
      ? attachmentIndexPrintTitle(visibleRichText(nameRaw), pdf ?? null)
      : visibleRichText(nameRaw);
    const page = visibleRichText(row[1] || '');
    const missing = !!(pdfId && title.includes('[missing]'));
    html += renderTocAttachmentLine(title, page, { pdfId, missing });
  });
  html += `</div>`;
  return html;
}

function renderGridTable(tbl: SectionTable, blue: string, assignedTitle?: string, legend?: unknown): string {
  const widths =
    tbl.colWidths && tbl.colWidths.length === tbl.headers.length
      ? tbl.colWidths
      : equalColWidths(tbl.headers.length);
  const kinds = syncedRowKinds(tbl);
  const colCount = Math.max(tbl.headers.length, 1);
  // Vertically merged cells: the top cell spans the rows below it, the cells under it are left out.
  const merged = tableMergeLayout(tbl);
  const lead =
    tbl.bannerAbove && (kinds[0] === 'header' || kinds[0] === 'title') ? 1 : 0;
  // Checklist style: compact rows, outer border and the header rows only, a rule above each title row.
  const checklist = tbl.tableStyle === 'checklist';
  const bannerPad = checklist ? '2px 8px' : '5px 8px';
  const cellCss = checklist ? 'padding:1px 8px;border:0;line-height:1.2;' : `padding:5px 8px;border:1px solid ${TABLE_LINE};`;

  const bannerCell = (ri: number) => {
    const row = tbl.rows[ri] || [];
    const titleRow = kinds[ri] === 'title';
    const text = (row[0] || '').trim();
    if (titleRow) {
      const titleBorder = checklist ? `border:0;border-top:1px solid ${TABLE_LINE};` : `border:1px solid ${TABLE_LINE};`;
      // Title rows are header rows: always bold and centered (an old stored titleAlign is ignored).
      return `<tr${checklist ? ' class="om-tbl-group"' : ''}><td class="om-tbl-title" colspan="${colCount}" style="padding:${bannerPad};${titleBorder}text-align:center;font-weight:700;color:#111;background:#fff;font-family:${OM_FONT_STACK};">${formatInlineMarks(text)}</td></tr>`;
    }
    return (
      `<tr><th class="om-proc-banner" colspan="${colCount}" scope="colgroup" style="` +
      `padding:${bannerPad};border:1px solid ${TABLE_LINE};text-align:center;font-weight:700;` +
      `color:#fff;background:${blue};background-color:${blue};font-family:${OM_FONT_STACK};` +
      `-webkit-print-color-adjust:exact;print-color-adjust:exact;">${formatInlineMarks(text)}</th></tr>`
    );
  };

  const tableWidth = resolvedTableWidth(tbl.widthPct);
  const widthCss = tableWidth >= 100 ? 'calc(100% - 2px)' : `${tableWidth}%`;
  let html = `<div class="om-table-block${tbl.keepTogether === true ? ' om-table-keep' : ''}${pageBreakClass(tbl)}" style="margin:12px 0 18px;overflow:visible;">`;

  // An unnumbered table prints its own title (any old number taken off) and no "Table M-N".
  const ownTitle = tbl.numbered === false ? stripTableNumberPrefix(tbl.title || '') : tbl.title;
  const title = (assignedTitle || ownTitle || '').trim();
  if (title) {
    html += `<p class="om-table-title" style="text-align:center;font-size:${tableTitleFontSizeCss()};font-weight:700;margin:0 0 8px;font-family:${OM_FONT_STACK};">${formatScriptMarks(esc(title))}</p>`;
  }
  html += `<table class="om-table om-grid${checklist ? ' om-tbl-checklist' : ''}" style="width:${widthCss};margin:6px auto 12px;border-collapse:collapse;font-size:${bodyFontSizeCss()};table-layout:fixed;font-family:${OM_FONT_STACK};${checklist ? `border:1px solid ${TABLE_LINE}` : 'border:0'};outline:0;">`;
  html += `<colgroup>`;
  widths.forEach((w) => {
    html += `<col style="width:${w}%;" />`;
  });
  html += `</colgroup>`;
  if (tbl.variant !== 'info' || lead) html += `<thead>`;
  if (lead) html += bannerCell(0);
  if (tbl.variant !== 'info') {
    html += `<tr>`;
    tbl.headers.forEach((h) => {
      html += `<th style="background:${blue};color:#fff;font-weight:700;padding:${checklist ? '2px 8px' : '6px 8px'};text-align:center;border:1px solid ${TABLE_LINE};font-family:${OM_FONT_STACK};">${formatInlineMarks(h)}</th>`;
    });
    html += `</tr>`;
  }
  if (tbl.variant !== 'info' || lead) html += `</thead>`;
  html += `<tbody>`;
  tbl.rows.forEach((row, ri) => {
    if (ri < lead) return;
    if (kinds[ri] === 'title' || kinds[ri] === 'header') {
      html += bannerCell(ri);
      return;
    }
    const cells = row.length >= colCount ? row : [...row, ...Array(colCount - row.length).fill('')];
    html += `<tr style="background:#fff;">`;
    cells.slice(0, colCount).forEach((cell, ci) => {
      if (merged?.covered.has(`${ri}:${ci}`)) return;
      const span = merged?.span.get(`${ri}:${ci}`);
      const align = tableCellAlign(tbl, ri, ci);
      const image = cellImageHtml(tableCellImage(tbl, ri, ci));
      html += `<td${span ? ` class="om-merged" rowspan="${span}"` : ''} style="${cellCss}text-align:${align};font-weight:400;color:#111;font-family:${OM_FONT_STACK};white-space:normal;overflow-wrap:break-word;height:auto;vertical-align:top;background:#fff;">${image}${cellHtml(cell, blue, align, legend)}</td>`;
    });
    html += `</tr>`;
  });
  html += `</tbody></table>`;
  html += `</div>`;
  return html;
}


export function renderStandaloneTableHtml(tbl: SectionTable, projectType: string): string {
  return renderGridTable(tbl, tableHeaderBlue(projectType));
}

/** One table as it prints in a section body (Attachment Index, info table, or grid table with its caption). */
export function renderSectionTableHtml(
  tbl: SectionTable,
  blue: string,
  caption?: string,
  legend?: unknown,
  pdfs?: SectionPdfAttachment[]
): string {
  if (tbl.variant === 'toc') return renderTocTable(tbl, pdfs);
  if (tbl.variant === 'info') return renderGridTable(tbl, blue, undefined, legend);
  return renderGridTable(tbl, blue, caption, legend);
}

/** One table as it prints on a full page or the revision page (no caption). */
export function renderPageTableHtml(tbl: SectionTable, blue: string): string {
  return renderGridTable(tbl, blue);
}

/**
 * Table captions decided after print's walk, as figure numbers are: each numbered table's caption prints as a marker
 * (letters and digits, so the caption's escaping leaves it whole), its section goes on the shared `order`, and
 * `resolve` writes the "Table M-N" captions numbered in print order.
 */
export class DeferredTableCaptions extends Map<string, string> {
  private readonly items: string[] = [];
  private readonly tag = printMarkerTag('tbl');

  constructor(private readonly numbered: Map<string, string>, private readonly order: string[]) {
    super();
  }

  get(key: string): string | undefined {
    if (!this.numbered.has(key)) return undefined;
    this.order.push(key.slice(0, key.lastIndexOf('::')));
    this.items.push(key);
    return `${this.tag}z${this.items.length - 1}z`;
  }

  /** `html` with every caption marker replaced by its caption from `captions` (escaped as the caption prints). */
  resolve(html: string, captions: Map<string, string>): string {
    if (!this.items.length) return html;
    const re = new RegExp(`${this.tag}z(\\d+)z`, 'g');
    return html.replace(re, (_m, i: string) => formatScriptMarks(esc(captions.get(this.items[Number(i)]) || '')));
  }
}

export function renderMediaHtml(
  sectionKey: string,
  mediaMap: MediaMap,
  figureNums: Map<string, number>,
  projectType: string,
  tableCaptions?: Map<string, string>,
  safetyLegend?: unknown,
  renderTextBox?: (box: SectionTextBox) => string,
  priorNums?: Map<string, number>,
): string {
  const captions = tableCaptions || new Map<string, string>();
  const media = getMedia(mediaMap, sectionKey);
  const legendHere = media.safetyLegend === true;
  const ordered = renderTextBox ? orderedTextBoxIds(media) : new Set<string>();
  const orderedImages = orderedImageIds(media);
  if (!media.images.length && !media.tables.length && !media.alerts.length && !legendHere && !ordered.size) return '';

  const blue = tableHeaderBlue(projectType);
  const order = ensureBlockOrder(media);
  // The legend prints after the section's text: after the last text box placed in the block
  // order, or first (right after the body text and unordered text boxes) when none is.
  let legendAfter = -1;
  if (legendHere) order.forEach((ref, i) => {
    if (ref.kind === 'box' && ordered.has(ref.id)) legendAfter = i;
  });
  let html = legendHere && legendAfter < 0 ? renderSafetyLegendHtml(safetyLegend) : '';

  // #175: attached PDFs fill exactly one Index (first unlocked, else first toc).
  const fillTargetId = (() => {
    const idx = attachIndexFillTargetIndex(media.tables || []);
    return idx >= 0 ? media.tables[idx].id : null;
  })();

  order.forEach((ref, i) => {
    if (ref.kind === 'alert') {
      const al = media.alerts.find((a) => a.id === ref.id);
      if (al) html += renderSafetyAlertHtml(al, blue, safetyLegend);
      return;
    }
    if (ref.kind === 'image') {
      // Only after-body figures that joined blockOrder print here; before-body
      // figures stay on the figure-before slot, and unordered after-figures stay
      // on the figure-after slot (freeze parity for books with no image moves).
      if (!orderedImages.has(ref.id)) return;
      const img = media.images.find((row) => row.id === ref.id);
      if (img) html += renderOneFigureHtml(sectionKey, img, figureNums, priorNums);
      return;
    }
    if (ref.kind === 'box') {
      const box = ordered.has(ref.id) ? sectionTextBoxes(media).find((row) => row.id === ref.id) : undefined;
      if (box && renderTextBox) html += renderTextBox(box);
      if (i === legendAfter) html += renderSafetyLegendHtml(safetyLegend);
      return;
    }
    const tbl = media.tables.find((t) => t.id === ref.id);
    if (!tbl) return;
    const pdfsForTable =
      tbl.variant === 'toc' && fillTargetId && tbl.id === fillTargetId ? media.pdfs : undefined;
    html += renderSectionTableHtml(tbl, blue, captions.get(`${sectionKey}::${tbl.id}`), safetyLegend, pdfsForTable);
  });

  return html;
}

function sectionParts(id: string): number[] | null {
  const m = /^s(\d+(?:_\d+)*)$/.exec(id);
  if (!m) return null;
  return m[1].split('_').map((n) => parseInt(n, 10) || 0);
}

function compareParts(a: number[], b: number[]): number {
  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i++) {
    const d = (a[i] || 0) - (b[i] || 0);
    if (d) return d;
  }
  return 0;
}


function includeStoredFigureKeys(keys: string[], mediaMap: MediaMap): string[] {
  const next = keys.slice();
  Object.keys(mediaMap).forEach((id) => {
    if (next.includes(id)) return;
    const images = mediaMap[id]?.images;
    if (!images || !images.length) return;
    const parts = sectionParts(id);
    if (!parts) {
      next.push(id);
      return;
    }
    let at = next.length;
    for (let i = 0; i < next.length; i++) {
      const other = sectionParts(next[i]);
      if (!other) continue;
      if (compareParts(other, parts) > 0) {
        at = i;
        break;
      }
    }
    next.splice(at, 0, id);
  });
  return next;
}

export function orderedMediaKeys(
  fixedIds: string[],
  customByMajor: Record<number, { id: string }[]>,
  numberOverrides?: Record<string, string>
): string[] {
  const keys: string[] = [];
  const pushKey = (id: string) => {
    if (!id || keys.includes(id)) return;
    const parts = id.split('_');
    if (parts.length > 2 && parts[0] === 's') {
      const parent = parts.slice(0, -1).join('_');
      if (!keys.includes(parent)) keys.push(parent);
    }
    keys.push(id);
  };
  const customMajors = Object.keys(customByMajor)
    .map((k) => parseInt(k, 10))
    .filter((n) => Number.isFinite(n) && n > 0);
  const shownOfFixed = (id: string): number => {
    const m = /^s(\d+)(?:_|$)/.exec(id);
    if (!m) return 0;
    const templateMajor = parseInt(m[1], 10);
    const majorId = 's' + templateMajor;
    const raw =
      (numberOverrides?.[id] || '').trim() ||
      (numberOverrides?.[majorId] || '').trim();
    if (raw) {
      const shown = parseInt(raw.split('.')[0], 10);
      if (Number.isFinite(shown) && shown > 0) return shown;
    }
    return templateMajor;
  };
  const shownMajors = new Set<number>(customMajors);
  fixedIds.forEach((id) => {
    const s = shownOfFixed(id);
    if (s > 0) shownMajors.add(s);
  });
  const customShown = (s: { id: string; sectionNum?: string }, bucket: number): number => {
    const fromNum = parseInt(String(s.sectionNum || '').split('.')[0], 10);
    if (Number.isFinite(fromNum) && fromNum > 0) return fromNum;
    return bucket;
  };
  Object.entries(customByMajor).forEach(([k, list]) => {
    const bucket = parseInt(k, 10) || 0;
    (list || []).forEach((s) => {
      const shown = customShown(s as { id: string; sectionNum?: string }, bucket);
      if (shown > 0) shownMajors.add(shown);
    });
  });
  const maxShown = Math.max(MAJOR_SECTION_COUNT, ...shownMajors, 1);
  for (let shown = 1; shown <= maxShown; shown++) {
    fixedIds.filter((id) => shownOfFixed(id) === shown).forEach(pushKey);
    Object.entries(customByMajor).forEach(([k, list]) => {
      const bucket = parseInt(k, 10) || 0;
      (list || []).forEach((s) => {
        if (customShown(s as { id: string; sectionNum?: string }, bucket) === shown) pushKey(s.id);
      });
    });
  }
  return keys;
}

export function buildFigureMap(
  mediaMap: MediaMap,
  fixedIds: string[],
  customByMajor: Record<number, { id: string }[]>,
  numberOverrides?: Record<string, string>
): { figureNums: Map<string, number>; priorNums: Map<string, number>; keys: string[] } {
  const keys = includeStoredFigureKeys(orderedMediaKeys(fixedIds, customByMajor, numberOverrides), mediaMap);
  return {
    figureNums: assignFigureNumbers(keys, mediaMap),
    priorNums: assignFigureNumbersByArrayOrder(keys, mediaMap),
    keys,
  };
}

/** True when any section has a figure (print numbers none otherwise). */
export function hasFigures(mediaMap: MediaMap): boolean {
  return Object.values(mediaMap || {}).some((m) => !!m?.images?.length);
}

/**
 * Figure numbers in print order: the sections in `printed` (the order print emits their figures), then any other
 * section with figures in `listed` order (they do not print, so their numbers show nowhere).
 */
export function figureMapInOrder(
  mediaMap: MediaMap,
  printed: string[],
  listed: string[]
): { figureNums: Map<string, number>; priorNums: Map<string, number>; keys: string[] } {
  const seen = new Set(printed);
  const keys = [...printed, ...listed.filter((k) => !seen.has(k))];
  return {
    figureNums: assignFigureNumbers(keys, mediaMap),
    priorNums: assignFigureNumbersByArrayOrder(keys, mediaMap),
    keys,
  };
}

/** The "Table M-N" caption of every grid table, keyed `sectionKey::tableId`, exactly as buildFigureMap sets them for print. */
export function buildPrintTableCaptionMap(
  mediaMap: MediaMap,
  fixedIds: string[],
  customByMajor: Record<number, { id: string }[]>,
  numberOverrides?: Record<string, string>
): Map<string, string> {
  return buildTableCaptionMap(
    mediaMap,
    includeStoredFigureKeys(orderedMediaKeys(fixedIds, customByMajor, numberOverrides), mediaMap),
    customByMajor,
    numberOverrides
  );
}

export type { MediaMap };
