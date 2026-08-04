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
  type FixedSection,
} from './om-template';
import { renderSafetyLegendHtml } from './om-safety';
import { isFlowtronexFamily, renderHmiPresetHtml, HMI_SECTION_ID } from './om-presets/hmi-touchscreen';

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
  return !!(m.images.length || m.tables.length || m.alerts.length || (m.pdfs && m.pdfs.length));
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

function boldSectionLabel(num: string, title: string): string {
  return `<strong>Section ${esc(num)} ${esc(title)}</strong>`;
}

function tocLine(level: 1 | 2 | 3, num: string, title: string): string {
  return `<div class="toc-line l${level}"><span><strong>Section ${esc(num)} ${esc(title)}</strong></span><span class="dots"></span></div>`;
}

/**
 * Official Flowtronex TOC order.
 * l1 = major, l2 = X.Y, l3 = X.Y.Z
 * Parent headings 1.3 / 1.7 are inserted in the correct place (not before 1.1).
 */
function renderOfficialToc(
  fixed: FixedSection[],
  customSections: Record<number, CustomSec[]>
): string {
  let html = '';

  for (let n = 1; n <= MAJOR_SECTION_COUNT; n++) {
    html += tocLine(1, String(n), MAJOR_TITLES[n]);

    const entries = fixed.filter(
      ([id, lvl]) => (id.startsWith('s' + n + '_') || id === 's' + n) && lvl > 1
    );

    let safetyParentDone = false;
    let warrantyParentDone = false;

    for (const [, lvl, num, title] of entries) {
      if (num.startsWith('1.3.') && !safetyParentDone) {
        html += tocLine(2, '1.3', PARENT_HEADINGS['1.3']);
        safetyParentDone = true;
      }
      if (num.startsWith('1.7.') && !warrantyParentDone) {
        html += tocLine(2, '1.7', PARENT_HEADINGS['1.7']);
        warrantyParentDone = true;
      }

      const tocLevel: 2 | 3 = lvl >= 3 ? 3 : 2;
      html += tocLine(tocLevel, num, title);
    }

    (customSections[n] || []).forEach((s) => {
      const tocLevel: 2 | 3 = s.level === 3 ? 3 : 2;
      html += tocLine(tocLevel, s.sectionNum, s.title);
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
  const getVal = (id: string) => (fields[id] || '').trim();

  const figureNums = buildFigureMap(mediaMap, fixedIds, customSections);

  let html = renderCoverPageHtml(ctx, cover);
  html += renderRevisionPageHtml(ctx, revisionRows);

  html += renderTocPageStart(ctx.projectType, ctx.description, ctx.documentNumber);
  html += renderOfficialToc(fixed, customSections);
  html += renderTocPageEnd();

  html += `<div class="om-body" style="font-family:'Century Gothic',CenturyGothic,AppleGothic,sans-serif;">`;

  const addHeading = (level: number, num: string, title: string) => {
    const label = boldSectionLabel(num, title);
    if (level === 1) html += `<h2 class="om-major-heading">${label}</h2>`;
    else if (level === 2) html += `<h3>${label}</h3>`;
    else html += `<h4>${label}</h4>`;
  };

  for (let n = 1; n <= MAJOR_SECTION_COUNT; n++) {
    const useHmiPreset = n === 3 && isFlowtronexFamily(ctx.projectType);
    const hasFixed = fixed.some(
      ([id]) =>
        (id.startsWith('s' + n + '_') || id === 's' + n) &&
        (getVal(id) || sectionHasMedia(mediaMap, id) || (useHmiPreset && id === HMI_SECTION_ID))
    );
    const customs = customSections[n] || [];

    if (!hasFixed && !customs.length && n !== 1 && !useHmiPreset) continue;

    html += `<div class="om-major-section" style="page-break-before:always;break-before:page;">`;
    html += pageHeaderHtml(ctx.projectType, ctx.description || 'O&M Manual');
    addHeading(1, String(n), MAJOR_TITLES[n]);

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
          const val = getVal(id);
          const hasMedia = sectionHasMedia(mediaMap, id);
          const isHmi = useHmiPreset && id === HMI_SECTION_ID;
          if (!val && !hasMedia && !isHmi) return;

          if (lvl === 1) {
            if (val) html += `<p>${esc(val).replace(/\n/g, '<br>')}</p>`;
            html += renderMediaHtml(id, mediaMap, figureNums, ctx.projectType);
            html += renderPdfPackNote(id, mediaMap);
            return;
          }

          addHeading(lvl, num, title);
          if (isHmi) {
            html += renderHmiPresetHtml();
          }
          if (val) html += `<p>${esc(val).replace(/\n/g, '<br>')}</p>`;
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
