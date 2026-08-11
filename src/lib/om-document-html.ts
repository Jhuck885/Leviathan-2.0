/** Pure HTML builder for full O&M document (cover → revision → TOC → body) */

import { type MediaMap, getMedia } from './om-media';
import { renderMediaHtml, buildFigureMap } from './om-preview-media';
import {
  type OmCoverData,
  type RevisionRow,
  renderCoverPageHtml,
  renderRevisionPageHtml,
  renderTocPageStart,
  renderTocPageEnd,
  pageHeaderHtml,
} from './om-front-matter';
import {
  getOmTemplate,
  majorBodyFieldId,
  type FixedSection,
  type TocEntry,
} from './om-template';
import { renderSafetyLegendHtml } from './om-safety';
import { isFlowtronexFamily, renderHmiPlatesHtml, HMI_SECTION_ID } from './om-presets/hmi-touchscreen';
import { FTX_STANDARD_VERBIAGE } from './om-presets/ftx-standard-verbiage';
import { WET_STANDARD_VERBIAGE } from './om-presets/wet-standard-verbiage';
import { brandTableBlue } from './brand-logos';

export interface OmDocContext {
  documentNumber: string;
  projectType: string;
  projectNumber: string;
  client: string;
  description: string;
  docType: string;
  docTypeName: string;
  revision: string;
  revisionLabel: string;
}

export interface CustomSec {
  id: string;
  sectionNum: string;
  title: string;
  content: string;
  level: 2 | 3;
}

function esc(s: string): string {
  return s
    .replace(/&/g, '&')
    .replace(/</g, '<')
    .replace(/>/g, '>')
    .replace(/"/g, '"');
}

function sectionHasMedia(mediaMap: MediaMap, key: string): boolean {
  const m = getMedia(mediaMap, key);
  return !!(
    m.images.length ||
    m.tables.length ||
    m.alerts.length ||
    (m.pdfs && m.pdfs.length) ||
    (m.hmiPlates && m.hmiPlates.length)
  );
}

function renderPdfPackNote(sectionKey: string, mediaMap: MediaMap, accent: string): string {
  const pdfs = getMedia(mediaMap, sectionKey).pdfs || [];
  if (!pdfs.length) return '';
  let html =
    `<div class="om-pdf-pack-note" style="margin:12px 0;padding:10px 12px;border:1px solid ${accent};background:#f0f6fb;font-size:11px;font-family:Century Gothic,CenturyGothic,sans-serif;">`;
  html +=
    `<p style="margin:0 0 6px;font-weight:700;color:${accent};">Attached PDF pack — appended in full after this section in the final O&M:</p>`;
  html += '<ul style="margin:0;padding-left:18px;">';
  pdfs.forEach((p) => {
    const pages =
      typeof p.pageCount === 'number' ? ` (${p.pageCount} page${p.pageCount === 1 ? '' : 's'})` : '';
    html += `<li style="margin:2px 0;">${esc(p.fileName)}${pages}</li>`;
  });
  html += '</ul></div>';
  return html;
}

function boldSectionLabel(num: string, title: string, level: number, majorColor: string): string {
  const color = level === 1 ? majorColor : '#111111';
  return `<strong style="color:${color};">Section ${esc(num)} ${esc(title)}</strong>`;
}

function tocLine(
  level: 1 | 2 | 3,
  num: string,
  title: string,
  page: number | string | undefined,
  isPack: boolean
): string {
  const padLeft = level === 1 ? '0' : level === 2 ? '18px' : '36px';
  const weight = level === 1 ? '700' : '400';
  const pageStr = isPack
    ? 'X'
    : page !== undefined && page !== ''
      ? String(page)
      : 'X';
  const numW = level === 1 ? '28px' : level === 2 ? '40px' : '48px';

  return (
    `<div class="toc-line l${level}" style="` +
    `display:table;width:100%;table-layout:fixed;` +
    `font-size:12px;line-height:1.55;` +
    `padding:1px 0 1px ${padLeft};font-weight:${weight};color:#111;` +
    `">` +
    `<span class="toc-num" style="display:table-cell;width:${numW};white-space:nowrap;vertical-align:bottom;">${esc(num)}</span>` +
    `<span class="toc-title" style="display:table-cell;width:auto;white-space:nowrap;vertical-align:bottom;padding-right:4px;">${esc(title)}</span>` +
    `<span class="toc-dots" style="display:table-cell;width:99%;border-bottom:1px dotted #555;vertical-align:bottom;line-height:1em;">&nbsp;</span>` +
    `<span class="toc-page" style="display:table-cell;width:2em;text-align:right;white-space:nowrap;vertical-align:bottom;padding-left:4px;">${esc(pageStr)}</span>` +
    `</div>`
  );
}

function renderOfficialToc(
  officialToc: readonly TocEntry[],
  customSections: Record<number, CustomSec[]>,
  isPackMajor: (m: number) => boolean
): string {
  let html = '';
  let lastMajor = 0;

  for (const entry of officialToc) {
    const major = parseInt(entry.num.split('.')[0], 10);

    if (major !== lastMajor && lastMajor > 0) {
      (customSections[lastMajor] || []).forEach((s) => {
        const lvl: 2 | 3 = s.level === 3 ? 3 : 2;
        html += tocLine(lvl, s.sectionNum, s.title, 'X', false);
      });
    }

    html += tocLine(entry.level, entry.num, entry.title, entry.page, isPackMajor(major));
    lastMajor = major;
  }

  if (lastMajor > 0) {
    (customSections[lastMajor] || []).forEach((s) => {
      const lvl: 2 | 3 = s.level === 3 ? 3 : 2;
      html += tocLine(lvl, s.sectionNum, s.title, 'X', false);
    });
  }

  return html;
}

/** Emit parent heading once when first child of that prefix is about to print. */
function maybeParentHeading(
  num: string,
  parentHeadings: Record<string, string>,
  emitted: Set<string>,
  addHeading: (level: number, num: string, title: string) => void
) {
  const parts = num.split('.');
  if (parts.length < 2) return;
  for (let len = parts.length - 1; len >= 2; len--) {
    const parentNum = parts.slice(0, len).join('.');
    const title = parentHeadings[parentNum];
    if (title && !emitted.has(parentNum)) {
      emitted.add(parentNum);
      addHeading(2, parentNum, title);
    }
  }
}

export function buildOmDocumentHtml(opts: {
  ctx: OmDocContext;
  cover: OmCoverData;
  revisionRows: RevisionRow[];
  fields: Record<string, string>;
  fixed: FixedSection[];
  customSections: Record<number, CustomSec[]>;
  mediaMap: MediaMap;
}): string {
  const { ctx, cover, revisionRows, fields, customSections, mediaMap } = opts;
  const tpl = getOmTemplate(ctx.projectType);
  const fixed = opts.fixed?.length ? opts.fixed : tpl.fixed;
  const fixedIds = fixed.map(([id]) => id);
  const type = (ctx.projectType || '').toUpperCase();
  const isPs = type === 'PS';
  const isTrt = type === 'TRT';
  const majorColor = brandTableBlue(ctx.projectType);

  const getVal = (id: string) => {
    const raw = (fields[id] || '').trim();
    if (raw) return raw;
    if (isPs) return (FTX_STANDARD_VERBIAGE[id] || '').trim();
    if (isTrt) return (WET_STANDARD_VERBIAGE[id] || '').trim();
    return '';
  };

  const figureNums = buildFigureMap(mediaMap, fixedIds, customSections);

  let html = renderCoverPageHtml(ctx, cover);
  html += renderRevisionPageHtml(ctx, revisionRows);

  html += renderTocPageStart(ctx.projectType, ctx.description, ctx.documentNumber);
  html += renderOfficialToc(tpl.officialToc, customSections, tpl.isPackMajor);
  html += renderTocPageEnd();

  html += `<div class="om-body" style="font-family:'Century Gothic',CenturyGothic,AppleGothic,sans-serif;">`;

  /**
   * Tight Word-like spacing:
   * major title → body ~4px; sub title → body ~3px; space before next sub ~12–14px.
   */
  const addHeading = (level: number, num: string, title: string) => {
    const label = boldSectionLabel(num, title, level, majorColor);
    if (level === 1) {
      html +=
        `<h2 class="om-major-heading" style="` +
        `color:${majorColor};font-weight:700;font-size:15px;line-height:1.25;` +
        `margin:0 0 4px 0;padding:0;` +
        `">${label}</h2>`;
    } else if (level === 2) {
      html +=
        `<h3 class="om-sub-heading" style="` +
        `color:#111111;font-weight:700;font-size:13px;line-height:1.25;` +
        `margin:14px 0 3px 0;padding:0;` +
        `">${label}</h3>`;
    } else {
      html +=
        `<h4 class="om-sub-heading" style="` +
        `color:#111111;font-weight:700;font-size:12px;line-height:1.25;` +
        `margin:10px 0 2px 0;padding:0;` +
        `">${label}</h4>`;
    }
  };

  const bodyPara = (text: string) =>
    `<p class="om-body-p" style="margin:0 0 8px 0;padding:0;font-size:12px;line-height:1.5;">${esc(text).replace(/\n/g, '<br>')}</p>`;

  const renderFieldBlock = (id: string, lvl: number, num: string, title: string, useHmi: boolean) => {
    const val = getVal(id);
    const hasMedia = sectionHasMedia(mediaMap, id);
    const isHmi = useHmi && id === HMI_SECTION_ID;
    const trtHmi = isTrt && id === 's4_1_2' && (getMedia(mediaMap, id).hmiPlates || []).length > 0;
    if (!val && !hasMedia && !isHmi && !trtHmi) return;

    addHeading(lvl, num, title);
    if (val) html += bodyPara(val);
    if (isHmi || trtHmi) {
      const plates = getMedia(mediaMap, id).hmiPlates || [];
      html += renderHmiPlatesHtml(plates);
    }
    html += renderMediaHtml(id, mediaMap, figureNums, ctx.projectType);
    html += renderPdfPackNote(id, mediaMap, majorColor);
  };

  for (let n = 1; n <= tpl.majorSectionCount; n++) {
    const useHmi = n === 3 && isFlowtronexFamily(ctx.projectType);
    const majorFields = fixed.filter(
      ([id, lvl]) => lvl === 1 ? id === 's' + n : id.startsWith('s' + n + '_') || id === 's' + n
    );
    const hasContent = majorFields.some(
      ([id]) =>
        getVal(id) ||
        sectionHasMedia(mediaMap, id) ||
        (useHmi && id === HMI_SECTION_ID)
    );
    const customs = customSections[n] || [];
    const alwaysShow = n === 1 || useHmi || tpl.isPackMajor(n) || isTrt;
    if (!hasContent && !customs.length && !alwaysShow) continue;

    html += `<div class="om-major-section" style="page-break-before:always;break-before:page;">`;
    html += pageHeaderHtml(ctx.projectType, ctx.documentNumber);
    addHeading(1, String(n), tpl.majorTitles[n] || `Section ${n}`);

    const majorId = majorBodyFieldId(n);
    const majorVal = getVal(majorId);
    if (majorVal || sectionHasMedia(mediaMap, majorId)) {
      if (majorVal) html += bodyPara(majorVal);
      html += renderMediaHtml(majorId, mediaMap, figureNums, ctx.projectType);
      html += renderPdfPackNote(majorId, mediaMap, majorColor);
    }

    const emittedParents = new Set<string>();

    fixed
      .filter(([id, lvl]) => lvl !== 1 && (id.startsWith('s' + n + '_') || id === 's' + n))
      .forEach(([id, lvl, num, title]) => {
        const parts = num.split('.');
        if (parts.length >= 3) {
          const parentNum = parts.slice(0, 2).join('.');
          const parentTitle = tpl.parentHeadings[parentNum];
          if (parentTitle && !emittedParents.has(parentNum)) {
            emittedParents.add(parentNum);
            addHeading(2, parentNum, parentTitle);
            if (parentNum === '1.3') {
              html += renderSafetyLegendHtml();
            }
          }
        } else if (parts.length === 2 && tpl.parentHeadings[num] && !emittedParents.has(num)) {
          emittedParents.add(num);
        }

        renderFieldBlock(id, lvl, num, title, useHmi);
      });

    if (isPs && n === 1) {
      const warrantyKids = ['s1_7_1', 's1_7_2'];
      if (warrantyKids.some((k) => getVal(k) || sectionHasMedia(mediaMap, k))) {
        if (!emittedParents.has('1.7')) {
          addHeading(2, '1.7', tpl.parentHeadings['1.7'] || 'Warranty and Limitations');
        }
      }
    }

    customs.forEach((s) => {
      addHeading(s.level, s.sectionNum, s.title);
      if (s.content.trim()) html += bodyPara(s.content);
      html += renderMediaHtml(s.id, mediaMap, figureNums, ctx.projectType);
      html += renderPdfPackNote(s.id, mediaMap, majorColor);
    });

    html += `</div>`;
  }

  html += `</div>`;
  return html;
}
