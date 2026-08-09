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
  MAJOR_TITLES,
  MAJOR_SECTION_COUNT,
  PARENT_HEADINGS,
  OFFICIAL_TOC,
  majorBodyFieldId,
  type FixedSection,
} from './om-template';
import { renderSafetyLegendHtml } from './om-safety';
import { isFlowtronexFamily, renderHmiPlatesHtml, HMI_SECTION_ID } from './om-presets/hmi-touchscreen';
import { FTX_STANDARD_VERBIAGE } from './om-presets/ftx-standard-verbiage';
import { FTX_BRAND_BLUE } from './brand-logos';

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

function renderPdfPackNote(sectionKey: string, mediaMap: MediaMap): string {
  const pdfs = getMedia(mediaMap, sectionKey).pdfs || [];
  if (!pdfs.length) return '';
  let html =
    '<div class="om-pdf-pack-note" style="margin:12px 0;padding:10px 12px;border:1px solid #00468B;background:#f0f6fb;font-size:11px;font-family:Century Gothic,CenturyGothic,sans-serif;">';
  html +=
    '<p style="margin:0 0 6px;font-weight:700;color:#00468B;">Attached PDF pack — appended in full after this section in the final O&M:</p>';
  html += '<ul style="margin:0;padding-left:18px;">';
  pdfs.forEach((p) => {
    const pages =
      typeof p.pageCount === 'number' ? ` (${p.pageCount} page${p.pageCount === 1 ? '' : 's'})` : '';
    html += `<li style="margin:2px 0;">${esc(p.fileName)}${pages}</li>`;
  });
  html += '</ul></div>';
  return html;
}

/**
 * Section labels.
 * Major (level 1) = Flowtronex blue.
 * Subsections (level 2/3) = black, still bold.
 */
function boldSectionLabel(num: string, title: string, level: number): string {
  const color = level === 1 ? FTX_BRAND_BLUE : '#111111';
  return `<strong style="color:${color};">Section ${esc(num)} ${esc(title)}</strong>`;
}

/**
 * TOC line with print-reliable leader dots.
 * Sections 1–5: start page from standard body layout (OFFICIAL_TOC).
 * Sections 6–11: "X" — filled after PDF pack insert in Acrobat.
 */
function tocLine(level: 1 | 2 | 3, num: string, title: string, page?: number | string): string {
  const padLeft = level === 1 ? '0' : level === 2 ? '18px' : '36px';
  const weight = level === 1 ? '700' : '400';
  const major = parseInt(String(num).split('.')[0], 10);
  const isPack = major >= 6 && major <= 11;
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

function renderOfficialToc(customSections: Record<number, CustomSec[]>): string {
  let html = '';
  let lastMajor = 0;

  for (const entry of OFFICIAL_TOC) {
    const major = parseInt(entry.num.split('.')[0], 10);

    if (major !== lastMajor && lastMajor > 0) {
      (customSections[lastMajor] || []).forEach((s) => {
        const lvl: 2 | 3 = s.level === 3 ? 3 : 2;
        // Custom inserts: X until measured; packs always X
        html += tocLine(lvl, s.sectionNum, s.title, lastMajor >= 6 ? 'X' : 'X');
      });
    }

    // 1–5: official calculated start pages; 6–11: X
    html += tocLine(
      entry.level,
      entry.num,
      entry.title,
      major >= 6 ? 'X' : entry.page
    );
    lastMajor = major;
  }

  if (lastMajor > 0) {
    (customSections[lastMajor] || []).forEach((s) => {
      const lvl: 2 | 3 = s.level === 3 ? 3 : 2;
      html += tocLine(lvl, s.sectionNum, s.title, 'X');
    });
  }

  return html;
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
  const { ctx, cover, revisionRows, fields, fixed, customSections, mediaMap } = opts;
  const fixedIds = fixed.map(([id]) => id);
  const isPs = (ctx.projectType || '').toUpperCase() === 'PS';

  const getVal = (id: string) => {
    const raw = (fields[id] || '').trim();
    if (raw) return raw;
    if (isPs) return (FTX_STANDARD_VERBIAGE[id] || '').trim();
    return '';
  };

  const figureNums = buildFigureMap(mediaMap, fixedIds, customSections);

  let html = renderCoverPageHtml(ctx, cover);
  html += renderRevisionPageHtml(ctx, revisionRows);

  html += renderTocPageStart(ctx.projectType, ctx.description, ctx.documentNumber);
  html += renderOfficialToc(customSections);
  html += renderTocPageEnd();

  html += `<div class="om-body" style="font-family:'Century Gothic',CenturyGothic,AppleGothic,sans-serif;">`;

  const addHeading = (level: number, num: string, title: string) => {
    const label = boldSectionLabel(num, title, level);
    if (level === 1) {
      html += `<h2 class="om-major-heading" style="color:${FTX_BRAND_BLUE};font-weight:700;">${label}</h2>`;
    } else if (level === 2) {
      html += `<h3 class="om-sub-heading" style="color:#111111;font-weight:700;">${label}</h3>`;
    } else {
      html += `<h4 class="om-sub-heading" style="color:#111111;font-weight:700;">${label}</h4>`;
    }
  };

  /** Content that prints under the major title before any X.Y subsections */
  const renderMajorBody = (n: number) => {
    const id = majorBodyFieldId(n);
    const val = getVal(id);
    const hasMedia = sectionHasMedia(mediaMap, id);
    if (!val && !hasMedia) return;
    if (val) html += `<p>${esc(val).replace(/\n/g, '<br>')}</p>`;
    html += renderMediaHtml(id, mediaMap, figureNums, ctx.projectType);
    html += renderPdfPackNote(id, mediaMap);
  };

  for (let n = 1; n <= MAJOR_SECTION_COUNT; n++) {
    const useHmi = n === 3 && isFlowtronexFamily(ctx.projectType);
    const hasFixed = fixed.some(
      ([id]) =>
        (id.startsWith('s' + n + '_') || id === 's' + n) &&
        (getVal(id) || sectionHasMedia(mediaMap, id) || (useHmi && id === HMI_SECTION_ID))
    );
    const customs = customSections[n] || [];

    const alwaysShow = n === 1 || useHmi || n >= 6;
    if (!hasFixed && !customs.length && !alwaysShow) continue;

    html += `<div class="om-major-section" style="page-break-before:always;break-before:page;">`;
    html += pageHeaderHtml(ctx.projectType, ctx.description || 'O&M Manual');
    addHeading(1, String(n), MAJOR_TITLES[n]);

    // Major intro / alerts under SECTION N title (all majors)
    renderMajorBody(n);

    const warrantyKids = ['s1_7_1', 's1_7_2'];

    if (n === 1) {
      fixed
        .filter(([id]) => id === 's1_1' || id === 's1_2')
        .forEach(([id, lvl, num, title]) => {
          const val = getVal(id);
          const hasMedia = sectionHasMedia(mediaMap, id);
          if (!val && !hasMedia) return;
          addHeading(lvl, num, title);
          if (val) html += `<p>${esc(val).replace(/\n/g, '<br>')}</p>`;
          html += renderMediaHtml(id, mediaMap, figureNums, ctx.projectType);
        });

      addHeading(2, '1.3', PARENT_HEADINGS['1.3']);
      html += renderSafetyLegendHtml();

      fixed
        .filter(([id]) => id.startsWith('s1_3_'))
        .forEach(([id, lvl, num, title]) => {
          const val = getVal(id);
          const hasMedia = sectionHasMedia(mediaMap, id);
          if (!val && !hasMedia) return;
          addHeading(lvl, num, title);
          if (val) html += `<p>${esc(val).replace(/\n/g, '<br>')}</p>`;
          html += renderMediaHtml(id, mediaMap, figureNums, ctx.projectType);
        });

      fixed
        .filter(([id]) => id === 's1_4' || id === 's1_5' || id === 's1_6')
        .forEach(([id, lvl, num, title]) => {
          const val = getVal(id);
          const hasMedia = sectionHasMedia(mediaMap, id);
          if (!val && !hasMedia) return;
          addHeading(lvl, num, title);
          if (val) html += `<p>${esc(val).replace(/\n/g, '<br>')}</p>`;
          html += renderMediaHtml(id, mediaMap, figureNums, ctx.projectType);
        });

      if (warrantyKids.some((k) => getVal(k) || sectionHasMedia(mediaMap, k))) {
        addHeading(2, '1.7', PARENT_HEADINGS['1.7']);
        fixed
          .filter(([id]) => id.startsWith('s1_7_'))
          .forEach(([id, lvl, num, title]) => {
            const val = getVal(id);
            const hasMedia = sectionHasMedia(mediaMap, id);
            if (!val && !hasMedia) return;
            addHeading(lvl, num, title);
            if (val) html += `<p>${esc(val).replace(/\n/g, '<br>')}</p>`;
            html += renderMediaHtml(id, mediaMap, figureNums, ctx.projectType);
          });
      }
    } else {
      fixed
        .filter(([id]) => id.startsWith('s' + n + '_') || id === 's' + n)
        .forEach(([id, lvl, num, title]) => {
          // Major body already rendered via renderMajorBody(n)
          if (lvl === 1) return;

          const val = getVal(id);
          const hasMedia = sectionHasMedia(mediaMap, id);
          const isHmi = useHmi && id === HMI_SECTION_ID;
          if (!val && !hasMedia && !isHmi) return;

          addHeading(lvl, num, title);
          if (val) html += `<p>${esc(val).replace(/\n/g, '<br>')}</p>`;
          if (isHmi) {
            const plates = getMedia(mediaMap, id).hmiPlates || [];
            html += renderHmiPlatesHtml(plates);
          }
          html += renderMediaHtml(id, mediaMap, figureNums, ctx.projectType);
          html += renderPdfPackNote(id, mediaMap);
        });
    }

    customs.forEach((s) => {
      addHeading(s.level, s.sectionNum, s.title);
      if (s.content.trim()) html += `<p>${esc(s.content).replace(/\n/g, '<br>')}</p>`;
      html += renderMediaHtml(s.id, mediaMap, figureNums, ctx.projectType);
      html += renderPdfPackNote(s.id, mediaMap);
    });

    html += `</div>`;
  }

  html += `</div>`;
  return html;
}
