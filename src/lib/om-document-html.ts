/** Pure HTML builder for full O&M document (cover → revision → TOC → body) */

import { type MediaMap } from './om-media';
import { renderMediaHtml, buildFigureMap } from './om-preview-media';
import {
  type OmCoverData,
  type RevisionRow,
  renderCoverPageHtml,
  renderRevisionPageHtml,
  renderTocPageStart,
  renderTocPageEnd,
} from './om-front-matter';
import {
  MAJOR_TITLES,
  MAJOR_SECTION_COUNT,
  type FixedSection,
} from './om-template';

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
  const m = mediaMap[key];
  return !!(m && (m.images.length || m.tables.length));
}

/** Bold section number + title for headings and TOC */
function boldSectionLabel(num: string, title: string): string {
  return `<strong>Section ${esc(num)} ${esc(title)}</strong>`;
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

  const majorHasContent = (n: number) =>
    fixed.some(
      ([id]) =>
        (id.startsWith('s' + n + '_') || id === 's' + n) &&
        (getVal(id) || sectionHasMedia(mediaMap, id))
    ) ||
    (customSections[n] || []).some((s) => s.content.trim() || sectionHasMedia(mediaMap, s.id));

  const figureNums = buildFigureMap(mediaMap, fixedIds, customSections);

  let html = renderCoverPageHtml(ctx, cover);
  html += renderRevisionPageHtml(ctx, revisionRows);

  // TOC — always lists full Flowtronex structure (not only filled sections)
  html += renderTocPageStart(ctx.projectType, ctx.description, ctx.documentNumber);

  // Intermediate parent headings that have no body field of their own
  const PARENT_HEADINGS: Record<string, string> = {
    '1.3': 'Safety Information',
    '1.7': 'Warranty and Limitations',
  };

  for (let n = 1; n <= MAJOR_SECTION_COUNT; n++) {
    html += `<div class="toc-line l1"><span><strong>Section ${n} ${esc(MAJOR_TITLES[n])}</strong></span><span class="dots"></span></div>`;

    // Parent lines (1.3, 1.7) before their children
    if (n === 1) {
      html += `<div class="toc-line l2"><span><strong>Section 1.3 ${esc(PARENT_HEADINGS['1.3'])}</strong></span><span class="dots"></span></div>`;
    }

    fixed
      .filter(([id]) => id.startsWith('s' + n + '_') || id === 's' + n)
      .forEach(([, lvl, num, title]) => {
        if (lvl === 1) return; // major already listed
        // Insert 1.7 parent before 1.7.1
        if (num === '1.7.1') {
          html += `<div class="toc-line l2"><span><strong>Section 1.7 ${esc(PARENT_HEADINGS['1.7'])}</strong></span><span class="dots"></span></div>`;
        }
        const tocLevel = Math.min(lvl + 1, 3);
        html += `<div class="toc-line l${tocLevel}"><span><strong>Section ${esc(num)} ${esc(title)}</strong></span><span class="dots"></span></div>`;
      });

    (customSections[n] || []).forEach((s) => {
      const tocLevel = s.level === 3 ? 3 : 2;
      html += `<div class="toc-line l${tocLevel}"><span><strong>Section ${esc(s.sectionNum)} ${esc(s.title)}</strong></span><span class="dots"></span></div>`;
    });
  }
  html += renderTocPageEnd();

  // Body
  html += `<div class="om-body" style="font-family:'Century Gothic',CenturyGothic,AppleGothic,sans-serif;">`;

  const addHeading = (level: number, num: string, title: string) => {
    const label = boldSectionLabel(num, title);
    if (level === 1) html += `<h2 class="om-major-heading">${label}</h2>`;
    else if (level === 2) html += `<h3>${label}</h3>`;
    else html += `<h4>${label}</h4>`;
  };

  for (let n = 1; n <= MAJOR_SECTION_COUNT; n++) {
    const hasFixed = fixed.some(
      ([id]) =>
        (id.startsWith('s' + n + '_') || id === 's' + n) &&
        (getVal(id) || sectionHasMedia(mediaMap, id))
    );
    const customs = (customSections[n] || []).filter(
      (s) => s.content.trim() || sectionHasMedia(mediaMap, s.id)
    );
    if (!hasFixed && !customs.length) continue;

    html += `<div class="om-major-section" style="page-break-before:always;break-before:page;">`;
    addHeading(1, String(n), MAJOR_TITLES[n]);

    // Parent intermediate headings when any child has content
    const safetyKids = ['s1_3_1', 's1_3_2', 's1_3_3', 's1_3_4', 's1_3_5', 's1_3_6'];
    const warrantyKids = ['s1_7_1', 's1_7_2'];
    if (
      n === 1 &&
      safetyKids.some((id) => getVal(id) || sectionHasMedia(mediaMap, id))
    ) {
      addHeading(2, '1.3', 'Safety Information');
    }

    let warrantyParentDone = false;

    fixed
      .filter(([id]) => id.startsWith('s' + n + '_') || id === 's' + n)
      .forEach(([id, lvl, num, title]) => {
        const val = getVal(id);
        const hasMedia = sectionHasMedia(mediaMap, id);
        if (!val && !hasMedia) return;

        if (lvl === 1) {
          if (val) html += `<p>${esc(val).replace(/\n/g, '<br>')}</p>`;
          html += renderMediaHtml(id, mediaMap, figureNums, ctx.projectType);
          return;
        }

        if (num.startsWith('1.7') && !warrantyParentDone) {
          if (warrantyKids.some((k) => getVal(k) || sectionHasMedia(mediaMap, k))) {
            addHeading(2, '1.7', 'Warranty and Limitations');
            warrantyParentDone = true;
          }
        }

        addHeading(lvl, num, title);
        if (val) html += `<p>${esc(val).replace(/\n/g, '<br>')}</p>`;
        html += renderMediaHtml(id, mediaMap, figureNums, ctx.projectType);
      });

    customs.forEach((s) => {
      addHeading(s.level, s.sectionNum, s.title);
      if (s.content.trim()) html += `<p>${esc(s.content).replace(/\n/g, '<br>')}</p>`;
      html += renderMediaHtml(s.id, mediaMap, figureNums, ctx.projectType);
    });

    html += `</div>`;
  }

  html += `</div>`;
  return html;
}
