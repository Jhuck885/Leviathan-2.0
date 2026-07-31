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

const MAJOR_TITLES: Record<number, string> = {
  1: 'Introduction',
  2: 'System Description',
  3: 'Installation',
  4: 'Operation',
  5: 'General Maintenance',
  6: 'Troubleshooting Guide',
  7: 'Mechanical Components',
  8: 'Electrical Components',
  9: 'Instrumentation',
  10: 'Mechanical and Electrical Drawings',
};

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

export function buildOmDocumentHtml(opts: {
  ctx: OmDocContext;
  cover: OmCoverData;
  revisionRows: RevisionRow[];
  fields: Record<string, string>;
  fixed: [string, number, string, string][];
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

  // —— Page 1: Cover ——
  let html = renderCoverPageHtml(ctx, cover);

  // —— Page 2: Revision History + Issue Legend ——
  html += renderRevisionPageHtml(ctx, revisionRows);

  // —— Page 3: TOC (own page) ——
  html += renderTocPageStart(ctx.projectType, ctx.description, ctx.documentNumber);
  for (let n = 1; n <= 10; n++) {
    if (majorHasContent(n) || (customSections[n] && customSections[n].length)) {
      html += `<div class="toc-line l1"><span>Section ${n} ${MAJOR_TITLES[n]}</span><span class="dots"></span></div>`;
    }
    fixed
      .filter(([id]) => id.startsWith('s' + n + '_') || id === 's' + n)
      .forEach(([id, lvl, num, title]) => {
        if (getVal(id) || sectionHasMedia(mediaMap, id))
          html += `<div class="toc-line l${Math.min(lvl + 1, 3)}"><span>Section ${num} ${esc(title)}</span><span class="dots"></span></div>`;
      });
    (customSections[n] || []).forEach((s) => {
      if (s.content.trim() || sectionHasMedia(mediaMap, s.id)) {
        const tocLevel = s.level === 3 ? 3 : 2;
        html += `<div class="toc-line l${tocLevel}"><span>Section ${s.sectionNum} ${esc(s.title)}</span><span class="dots"></span></div>`;
      }
    });
  }
  html += renderTocPageEnd();

  // —— Body sections ——
  // Major sections 1–10 each start on a new page.
  // Dotted subsections (1.2, 1.2.1, etc.) flow on the same page.
  html += `<div class="om-body" style="font-family:'Century Gothic',CenturyGothic,AppleGothic,sans-serif;">`;

  const addHeading = (level: number, text: string) => {
    if (level === 1) {
      // Major section title — always starts a new page
      html += `<h2 class="om-major-heading" style="page-break-before:always;break-before:page;">${text}</h2>`;
    } else if (level === 2) {
      html += `<h3>${text}</h3>`;
    } else {
      html += `<h4>${text}</h4>`;
    }
  };

  for (let n = 1; n <= 10; n++) {
    const hasFixed = fixed.some(
      ([id]) =>
        (id.startsWith('s' + n + '_') || id === 's' + n) &&
        (getVal(id) || sectionHasMedia(mediaMap, id))
    );
    const customs = (customSections[n] || []).filter(
      (s) => s.content.trim() || sectionHasMedia(mediaMap, s.id)
    );
    if (!hasFixed && !customs.length) continue;

    // Wrap major section so page-break is reliable in html2pdf
    html += `<div class="om-major-section" style="page-break-before:always;break-before:page;">`;
    html += `<h2 class="om-major-heading">Section ${n} ${MAJOR_TITLES[n]}</h2>`;

    fixed
      .filter(([id]) => id.startsWith('s' + n + '_') || id === 's' + n)
      .forEach(([id, lvl, num, title]) => {
        const val = getVal(id);
        const hasMedia = sectionHasMedia(mediaMap, id);
        if (!val && !hasMedia) return;
        // level 1 fixed entries (7–10) are the major itself — skip duplicate heading
        if (lvl === 1) {
          if (val) html += `<p>${esc(val).replace(/\n/g, '<br>')}</p>`;
          html += renderMediaHtml(id, mediaMap, figureNums, ctx.projectType);
          return;
        }
        addHeading(lvl, `Section ${num} ${title}`);
        if (val) html += `<p>${esc(val).replace(/\n/g, '<br>')}</p>`;
        html += renderMediaHtml(id, mediaMap, figureNums, ctx.projectType);
      });

    customs.forEach((s) => {
      addHeading(s.level, `Section ${s.sectionNum} ${s.title}`);
      if (s.content.trim()) html += `<p>${esc(s.content).replace(/\n/g, '<br>')}</p>`;
      html += renderMediaHtml(s.id, mediaMap, figureNums, ctx.projectType);
    });

    html += `</div>`;
  }

  html += `</div>`;
  return html;
}
