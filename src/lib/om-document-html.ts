

import { type MediaMap, type SectionTextBox, type SectionTable, getMedia, sectionTextBoxes, pageFlowOf, orderedTextBoxIds } from './om-media';
import { renderMediaHtml, buildFigureMap, figureMapInOrder, DeferredTableCaptions, renderStandaloneTableHtml, buildPrintTableCaptionMap } from './om-preview-media';
import { buildTableCaptionMap } from './om-table-numbering';
import { DeferredFigureNums, renderFiguresHtml, renderOneFigureHtml, mediaMapAfterFiguresOnly } from './om-figure-html';
import { PAGE_BREAK_CLASS } from './om-page-break';
import {
  type OmCoverData,
  type RevisionRow,
  renderCoverPageHtml,
  renderRevisionPageHtml,
  renderTocPageStart,
  renderTocPageEnd,
  pageHeaderHtml,
  emptyCover,
} from './om-front-matter';
import { OM_BODY_TYPO, bodyFontSizeCss, resolveBodyPx } from './om-body-typo';
import {
  getOmTemplate,
  majorBodyFieldId,
  PARENT_HEADINGS,
  type FixedSection,
  type SectionLevel,
  type TocEntry,
} from './om-template';
import { renderSafetyLegendHtml, templatePrintsLegendAt } from './om-safety';
import { isFlowtronexFamily, renderHmiPlatesHtml, HMI_SECTION_ID } from './om-presets/hmi-touchscreen';
import { FTX_STANDARD_VERBIAGE } from './om-presets/ftx-standard-verbiage';
import { WET_STANDARD_VERBIAGE } from './om-presets/wet-standard-verbiage';
import { brandAccentColor, brandHeadingColor, brandTableBlue } from './brand-logos';
import { brandProjectType } from './om-brand-resolve';
import { escHtml, formatRichText, formatRichTitle, keepFieldText } from './om-rich-text';
import {
  type SectionOverrides,
  emptySectionOverrides,
  applyFixedOverrides,
  buildEffectiveToc,
  resolveSectionTitle,
  resolveTocPage,
  isHidden,
  isLandscape,
  isSubsectionNum,
} from './om-section-overrides';
import { compareSectionNums, displaySectionNum, isParentBodyDuplicate, parentNumForTitle, parentSlotId, reflowSectionNumbers, shownParentByTemplate } from './om-section-numbering';
import { majorEmitStepsFromState } from './om-major-headings';
import { absorbOutlineGapMedia } from './om-outline-gap-media';
import { headingMark, resolveXrefPlaceholders, templateParentForDisplay, xrefPlaceholder } from './om-xref';
import { pdfPageCountsBySection, pdfPagesInsertedBefore } from './om-toc-paginate';
import { resolvedTableWidth } from './om-table-col-widths';
import {
  customsForCustomOnlyStep,
  isStandaloneMajorCustom,
  isSoloPage,
  majorOfSectionNum,
  majorUnnumbered,
  rebucketCustomSections,
  refileCustomBuckets,
} from './om-custom-buckets';
import { fieldIdFromSectionNum } from './om-parent-body';
import { pageAnchorNum, pageIsAt } from './om-page-anchors';
import { isWspDocType } from './om-template-wsp';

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
  wetTemplateId?: string;
  psTemplateId?: string;
  wspTemplateId?: string;
  blankDocument?: boolean;
  /** Master this Working copy was made from (server-owned link key; read for brand only). */
  workingOf?: string;
  /** Per-book body text size (px). Omitted when default (OM_BODY_TYPO.bodyPx). */
  bodyFontSize?: number;
}

export interface CustomSec {
  id: string;
  sectionNum: string;
  title: string;
  content: string;
  level: SectionLevel;
  insertAfter?: string;
  insertBefore?: string;
  box?: boolean;
  page?: boolean;
  align?: 'left' | 'center' | 'right' | 'justify';
  border?: boolean;
  titleRich?: string;
  titleBoldMarks?: boolean;
}

function esc(s: string): string {
  return escHtml(s);
}

function sessionIsWsp(ctx: OmDocContext): boolean {
  if (isWspDocType(ctx.docType)) return true;
  return /(?:-|\u2013|\u2014)WSP(?:-|\u2013|\u2014)/i.test(String(ctx.documentNumber || ''));
}

function sessionIsCp(ctx: OmDocContext): boolean {
  if (String(ctx.projectType || '').toUpperCase() === 'CP') return true;
  return /MCI[-\u2013\u2014]CP[-\u2013\u2014]/i.test(String(ctx.documentNumber || ''));
}

const LEGACY_PACK_NOTE_MARKER =
  'Manufacturer and component documentation for this section is provided as an attached PDF pack';

function isPackBodyField(id: string): boolean {
  return /^s(6|7|8|9|10|11)$/.test(id);
}

function stripLegacyPackNote(text: string): string {
  const t = (text || '').trim();
  if (!t) return '';
  if (t.includes(LEGACY_PACK_NOTE_MARKER)) return '';
  return t;
}

function normBody(text: string): string {
  return String(text || '')
    .replace(/\{[^}]*\}/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}


function dropRepeatedCustoms(
  customs: Record<number, CustomSec[]>,
  fields: Record<string, string>,
  fixed: FixedSection[],
  mediaMap: MediaMap
): Record<number, CustomSec[]> {
  const fixedText = fixed
    .map(([id]) => normBody(fields[id] || ''))
    .filter((t) => t.length >= 40);
  const out: Record<number, CustomSec[]> = {};
  Object.entries(customs || {}).forEach(([k, list]) => {
    const kept = (list || []).filter((s) => {
      if (isSoloPage(s)) return true;
      if (sectionHasMedia(mediaMap, s.id)) return true;
      const mine = normBody(s.content || '');
      if (mine.length < 40) return true;
      return !fixedText.some((t) => t === mine);
    });
    if (kept.length) out[Number(k)] = kept;
  });
  return out;
}

function sectionHasMedia(mediaMap: MediaMap, key: string, ignoreLegend = false): boolean {
  const m = getMedia(mediaMap, key);
  return !!(
    m.images.length ||
    m.tables.length ||
    m.alerts.length ||
    (m.pdfs && m.pdfs.length) ||
    (m.hmiPlates && m.hmiPlates.length) ||
    (!ignoreLegend && m.safetyLegend === true) ||
    sectionTextBoxes(m).some((box) => (box.content || '').trim())
  );
}

function stripLeadingNum(num: string, title: string): string {
  const t = (title || '').trim();
  if (!t) return t;
  const re = new RegExp('^' + String(num).replace(/\./g, '\\.') + '[.\\s:\\-]+');
  const next = t.replace(re, '').trim();
  return next || t;
}

function renderPdfPackNote(sectionKey: string, mediaMap: MediaMap, ink: string, accent: string): string {
  const pdfs = getMedia(mediaMap, sectionKey).pdfs || [];
  if (!pdfs.length) return '';
  let html =
    `<div class="om-pdf-pack-note" style="margin:12px 0;padding:10px 12px;border:1px solid ${accent};background:#f0f6fb;font-size:${bodyFontSizeCss()};font-family:Century Gothic,CenturyGothic,sans-serif;">`;
  html +=
    `<p style="margin:0 0 6px;font-weight:700;color:${ink};">Attached PDF pack — included in the published PDF after this section:</p>`;
  html += '<ul style="margin:0;padding-left:18px;">';
  pdfs.forEach((p) => {
    const pages =
      typeof p.pageCount === 'number' ? ` (${p.pageCount} page${p.pageCount === 1 ? '' : 's'})` : '';
    html += `<li style="margin:2px 0;">${esc(p.fileName)}${pages}</li>`;
  });
  html += '</ul></div>';
  // Placement: section with attachments ends its page; packs splice after; next section is fresh.
  const key = String(sectionKey || '').replace(/[^a-zA-Z0-9_.-]/g, '');
  html +=
    `<div class="om-pack-section-end" data-pack-section="${key}" ` +
    `style="page-break-after:always;break-after:page;height:0;margin:0;padding:0;border:0;line-height:0;font-size:0;" ` +
    `aria-hidden="true"></div>`;
  return html;
}

function sectionAnchor(num: string): string {
  return 'om-sec-' + String(num || '').replace(/\./g, '-');
}

function boldSectionLabel(num: string, title: string, color: string): string {
  return `<strong style="color:${color};">Section ${esc(num)} ${esc(title)}</strong>`;
}

function tocLine(
  level: SectionLevel,
  num: string,
  title: string,
  level1Color: string,
  override: string,
  pdfBefore: number
): string {
  const padLeft = level === 1 ? '0' : level === 2 ? '18px' : level === 3 ? '36px' : '54px';
  const weight = level === 1 ? '700' : '400';
  const color = level === 1 ? level1Color : '#111';
  const shown = displaySectionNum(num);
  const manual = /^\d+$/.test(override) ? override : '';

  return (
    `<div class="toc-line l${level}" data-toc-sec="${esc(num)}" data-toc-override="${esc(manual)}" data-pdf-before="${pdfBefore}" style="` +
    `display:flex;align-items:flex-end;width:100%;box-sizing:border-box;` +
    `font-size:12px;line-height:1.55;` +
    `padding:1px 0 1px ${padLeft};font-weight:${weight};color:${color};` +
    `">` +
    `<span class="toc-num" style="flex:0 0 auto;white-space:nowrap;margin-right:8px;color:${color};">${esc(shown)}</span>` +
    `<span class="toc-title" style="flex:0 1 auto;white-space:nowrap;color:${color};">${esc(title)}</span>` +
    `<span class="toc-dots" style="flex:1 1 auto;border-bottom:1px dotted #555;margin:0 6px 3px;min-width:12px;"></span>` +
    `<span class="toc-page" style="flex:0 0 auto;min-width:2em;text-align:right;white-space:nowrap;padding-left:4px;color:${color};"></span>` +
    `</div>`
  );
}

function renderEffectiveToc(
  entries: TocEntry[],
  level1Color: string,
  pages: Record<string, string> | undefined,
  pdfBySec: Record<string, number>
): string {
  let html = '';
  for (const entry of entries) {
    const override = resolveTocPage(pages, entry);
    const pdfBefore = pdfPagesInsertedBefore(entry.num, pdfBySec);
    html += tocLine(entry.level, entry.num, entry.title, level1Color, override, pdfBefore);
  }
  return html;
}

type OmDocumentOpts = {
  ctx: OmDocContext;
  cover: OmCoverData;
  revisionRows: RevisionRow[];
  fields: Record<string, string>;
  fixed: FixedSection[];
  customSections: Record<number, CustomSec[]>;
  mediaMap: MediaMap;
  sectionOverrides?: SectionOverrides;
  /** Filled with the keys of sections the template's 1.3 legend already covers (no section legend there). */
  legendCoverage?: Set<string>;
  /** Filled with the keys of sections that never print, so a legend flag there never prints (for example a parent intro whose number another section takes, or whose sections are all hidden). */
  legendDropped?: Set<string>;
  /** Filled with each printed heading's number and the section ids it stands for (Check maps printed text back to its section). */
  headingIds?: Map<string, string[]>;
  /** Filled with the keys of sections whose text prints (Check reads their cross-references). */
  printedIds?: Set<string>;
  /** Given the "Table M-N" caption of every grid table, keyed `sectionKey::tableId`, as this print numbers them. */
  tableCaptionsOut?: (captions: Map<string, string>) => void;
};


/** Template, stored numbering, overrides and customs exactly as print/canvas show them (no open densify). */
function printModel(opts: Pick<OmDocumentOpts, 'ctx' | 'fields' | 'fixed' | 'customSections' | 'mediaMap' | 'sectionOverrides'>) {
  const { ctx, fields, mediaMap } = opts;
  const wsp = sessionIsWsp(ctx);
  const isCp = sessionIsCp(ctx);
  const tpl = getOmTemplate(ctx.projectType, {
    wetTemplateId: ctx.wetTemplateId,
    docType: wsp ? 'WSP' : ctx.docType,
    documentNumber: ctx.documentNumber,
    psTemplateId: ctx.psTemplateId,
    blankDocument: ctx.blankDocument,
    wspTemplateId: ctx.wspTemplateId,
  });
  const baseFixed = isCp ? tpl.fixed : opts.fixed?.length ? opts.fixed : tpl.fixed;
  // Display densify (same reflow as om-major-headings). Stored maps stay untouched on load.
  const overridesIn = opts.sectionOverrides || emptySectionOverrides();
  const healedNumbers = reflowSectionNumbers(
    baseFixed,
    Object.values(opts.customSections || {}).flat() as CustomSec[],
    overridesIn.numbers || {},
    overridesIn.hidden || [],
    tpl.parentHeadings
  );
  const overrides = { ...overridesIn, numbers: healedNumbers.numberOverrides };
  // Position for parent-body customs: stored shown num or post-reflow shown num.
  const parentShown = shownParentByTemplate(tpl.parentHeadings, {
    ...(overridesIn.numbers || {}),
    ...(overrides.numbers || {}),
  });
  const safetyLegend = overrides.safetyLegend;
  const home = new Map<string, number>();
  Object.entries(opts.customSections || {}).forEach(([k, list]) => {
    const bucket = parseInt(k, 10) || 0;
    (list || []).forEach((s) => home.set(s.id, bucket));
  });
  const keptCustoms: Record<number, CustomSec[]> = {};
  healedNumbers.customs.forEach((s) => {
    if (isParentBodyDuplicate(s, tpl.parentHeadings, parentShown)) return;
    const major = home.has(s.id)
      ? (home.get(s.id) as number)
      : parseInt(String(s.sectionNum).split('.')[0], 10) || 0;
    if (!keptCustoms[major]) keptCustoms[major] = [];
    keptCustoms[major].push(s as CustomSec);
  });
  const fixed = applyFixedOverrides(baseFixed, overrides);
  const fixedIds = fixed.map(([id]) => id);
  const type = (ctx.projectType || '').toUpperCase();
  const isPs = type === 'PS';
  // Brand (logo, colours, rules) follows the same resolver as the logos; outline follows ctx.projectType.
  const brandType = brandProjectType(ctx);
  const majorColor = brandTableBlue(brandType);
  const accentColor = brandAccentColor(brandType);

  // Saved buckets can hold a custom under its shown major or a since-hidden major.
  const filedCustoms = refileCustomBuckets(keptCustoms, {
    fixed: baseFixed,
    numberOverrides: overrides.numbers,
    hiddenIds: overrides.hidden,
  }) as Record<number, CustomSec[]>;
  const customSections = dropRepeatedCustoms(
    rebucketCustomSections(filedCustoms) as Record<number, CustomSec[]>,
    fields,
    fixed,
    mediaMap
  );
  return { wsp, isCp, tpl, baseFixed, overrides, safetyLegend, fixed, fixedIds, isPs, brandType, majorColor, accentColor, customSections, parentShown };
}

/** The "Table M-N" caption of each grid table, keyed `sectionKey::tableId`, as the printed manual numbers them. */
export function buildDocumentTableCaptions(
  opts: Pick<OmDocumentOpts, 'ctx' | 'fields' | 'fixed' | 'customSections' | 'mediaMap' | 'sectionOverrides'>
): Map<string, string> {
  // The captions print gives: numbered in print's own walk (the canvas shows exactly these).
  let out = new Map<string, string>();
  buildOmDocumentHtml({ ...opts, cover: emptyCover(), revisionRows: [], tableCaptionsOut: (c) => (out = c) });
  return out;
}

/** Tests only: each figure's number by the stored lists' order (what print gave before figures followed print order). */
export function listOrderFigureNumbersForTests(
  opts: Pick<OmDocumentOpts, 'ctx' | 'fields' | 'fixed' | 'customSections' | 'mediaMap' | 'sectionOverrides'>
): Map<string, number> {
  const m = printModel(opts);
  const mediaMap = absorbOutlineGapMedia(opts.mediaMap, m.tpl, m.overrides.numbers);
  return buildFigureMap(mediaMap, m.fixedIds, m.customSections, m.overrides.numbers).figureNums;
}

/** Tests only: the table captions list order gives (the numbers tables printed with before print order). */
export function listOrderTableCaptionsForTests(
  opts: Pick<OmDocumentOpts, 'ctx' | 'fields' | 'fixed' | 'customSections' | 'mediaMap' | 'sectionOverrides'>
): Map<string, string> {
  const m = printModel(opts);
  const mediaMap = absorbOutlineGapMedia(opts.mediaMap, m.tpl, m.overrides.numbers);
  return buildPrintTableCaptionMap(mediaMap, m.fixedIds, m.customSections, m.overrides.numbers);
}

const NEXT_TABLE_PROBE = '__next_table__';

/** The caption print gives a new grid table appended to `sectionKey`: buildDocumentTableCaptions with that table in place. */
export function nextDocumentTableCaption(
  opts: Parameters<typeof buildDocumentTableCaptions>[0],
  sectionKey: string
): string {
  const cur = getMedia(opts.mediaMap || {}, sectionKey);
  const probe: SectionTable = { id: NEXT_TABLE_PROBE, title: '', headers: [], rows: [], variant: 'grid' };
  const mediaMap = { ...(opts.mediaMap || {}), [sectionKey]: { ...cur, tables: [...cur.tables, probe] } };
  return buildDocumentTableCaptions({ ...opts, mediaMap }).get(`${sectionKey}::${NEXT_TABLE_PROBE}`) || '';
}

export function buildOmDocumentHtml(opts: OmDocumentOpts): string {
  const { ctx, cover, revisionRows, fields } = opts;
  const { wsp, isCp, tpl, baseFixed, overrides, safetyLegend, fixed, fixedIds, isPs, brandType, majorColor, accentColor, customSections, parentShown } = printModel(opts);
  const bodyPx = resolveBodyPx(ctx.bodyFontSize);
  // Local only for standard verbiage / HMI plate — not alwaysShow / printModel.
  const isTrt = (ctx.projectType || '').toUpperCase() === 'TRT';
  // Display-only: gap-key media (WSP s7) under densified owner (Hardware). Never persist.
  const mediaMap = absorbOutlineGapMedia(opts.mediaMap, tpl, overrides.numbers);

  const getVal = (id: string) => {
    if (isHidden(id, overrides)) return '';
    const hasKey = Object.prototype.hasOwnProperty.call(fields, id);
    const raw = keepFieldText(fields[id] || '');
    if (isPackBodyField(id) && !isCp) {
      if (!raw) return '';
      return stripLegacyPackNote(raw);
    }
    if (raw) return raw;
    if (hasKey || wsp || isCp) return '';
    if (isPs) return keepFieldText(FTX_STANDARD_VERBIAGE[id] || '');
    if (isTrt) return keepFieldText(WET_STANDARD_VERBIAGE[id] || '');
    return '';
  };

  // Figures and table captions are numbered in the order print emits them: this one walk leaves a marker for each
  // and records its section (figures and tables each in their own list); the end of the walk numbers them in that
  // order and writes them in. No second walk.
  const listed = buildFigureMap(mediaMap, fixedIds, customSections, overrides.numbers);
  const listedCaptions = buildPrintTableCaptionMap(mediaMap, fixedIds, customSections, overrides.numbers);
  const figureOrder: string[] = [];
  const tableOrder: string[] = [];
  const figureNums = new DeferredFigureNums(figureOrder);
  const tableCaptions = new DeferredTableCaptions(listedCaptions, tableOrder);
  // Stale typed "Figure – N" prefixes are matched when the markers resolve (print-order and list-order numbers).
  const priorNums: Map<string, number> | undefined = undefined;

  const effectiveToc = buildEffectiveToc(
    tpl.officialToc,
    baseFixed,
    overrides,
    customSections,
    tpl.parentHeadings
  );
  const pdfBySec = pdfPageCountsBySection(
    mediaMap,
    baseFixed,
    Object.values(customSections).flat().map((s) => ({ id: s.id, sectionNum: s.sectionNum })),
    overrides
  );

  let html = renderCoverPageHtml({ ...ctx }, cover);
  html += renderRevisionPageHtml(ctx, revisionRows, cover);

  if (!overrides.omitToc) {
    html += renderTocPageStart(ctx.projectType, ctx.description, ctx.documentNumber, ctx.wetTemplateId, ctx.workingOf, cover);
    html += renderEffectiveToc(effectiveToc, majorColor, overrides.pages, pdfBySec);
    html += renderTocPageEnd();
  }

  html += `<div class="om-body" data-om-body-px="${bodyPx}" style="font-family:'Century Gothic',CenturyGothic,AppleGothic,sans-serif;font-size:${bodyPx}px;line-height:${OM_BODY_TYPO.lineHeight};">`;

  const emittedNums = new Set<string>();
  const xrefHeadings: { ids: string[]; num: string }[] = [];
  // A landscape section is wrapped with its subsections (headings numbered under it), so print and
  // the text PDF can put it on landscape pages. Nothing is added when no section is landscape.
  let landscapeAt: string | null = null;
  const LANDSCAPE_OPEN = `<div class="om-landscape" data-om-orient="landscape">`;
  const openLandscape = (num: string) => {
    html += LANDSCAPE_OPEN;
    landscapeAt = num;
  };
  const closeLandscape = () => {
    if (landscapeAt === null) return;
    // A wrapper reopened after a full page with nothing in it yet is dropped, not left empty.
    if (html.endsWith(LANDSCAPE_OPEN)) html = html.slice(0, -LANDSCAPE_OPEN.length);
    else html += `</div>`;
    landscapeAt = null;
  };
  // A full page inside a landscape section prints on its own portrait page; the section's
  // landscape pages resume after it.
  const soloPage = (s: CustomSec) => {
    const resume = landscapeAt;
    closeLandscape();
    html += soloPageHtml(s);
    if (resume !== null) openLandscape(resume);
  };
  const addHeading = (level: number, num: string, title: string, ids: string[] = []) => {
    if (landscapeAt !== null && !isSubsectionNum(num, landscapeAt)) closeLandscape();
    if (landscapeAt === null && ids.some((id) => isLandscape(id, overrides))) openLandscape(num);
    emittedNums.add(num);
    opts.headingIds?.set(num, [...(opts.headingIds.get(num) || []), ...ids]);
    // Level 1 headings take the brand heading color (WET teal); links and the TOC keep majorColor.
    const color = level === 1 ? brandHeadingColor(brandType) : '#111111';
    const shown = displaySectionNum(num);
    let label = boldSectionLabel(shown, stripLeadingNum(num, title), color);
    if (ids.length) {
      label = headingMark(xrefHeadings.length) + label;
      xrefHeadings.push({ ids, num });
    }
    // A page break set on the section (level 1 always starts a page): the print shell breaks before it.
    const brk = level > 1 && ids.some((id) => getMedia(mediaMap, id).startOnNewPage === true) ? ` ${PAGE_BREAK_CLASS}` : '';
    if (level === 1) {
      html +=
        `<h2 id="${sectionAnchor(num)}" data-sec="${esc(num)}" class="om-major-heading" style="` +
        `color:${color};font-weight:700;font-size:15px;line-height:1.25;` +
        `margin:8px 0 2px 0;padding:0;` +
        `">${label}</h2>`;
    } else if (level === 2) {
      html +=
        `<h3 id="${sectionAnchor(num)}" data-sec="${esc(num)}" class="om-sub-heading${brk}" style="` +
        `color:#111111;font-weight:700;font-size:13px;line-height:1.25;` +
        `margin:8px 0 2px 0;padding:0;` +
        `">${label}</h3>`;
    } else if (level === 4) {
      // One step below level 3; an h4 like level 3, so heading and keep-with-next rules apply.
      html +=
        `<h4 id="${sectionAnchor(num)}" data-sec="${esc(num)}" class="om-sub-heading om-sub-heading-4${brk}" style="` +
        `color:#111111;font-weight:700;font-size:11px;line-height:1.25;` +
        `margin:6px 0 2px 0;padding:0;` +
        `">${label}</h4>`;
    } else {
      html +=
        `<h4 id="${sectionAnchor(num)}" data-sec="${esc(num)}" class="om-sub-heading${brk}" style="` +
        `color:#111111;font-weight:700;font-size:12px;line-height:1.25;` +
        `margin:6px 0 2px 0;padding:0;` +
        `">${label}</h4>`;
    }
  };

  const bodyAlignOf = (id: string): 'left' | 'center' | 'right' | 'justify' | undefined => {
    const align = getMedia(mediaMap, id).bodyAlign;
    return align === 'center' || align === 'right' || align === 'justify' ? align : undefined;
  };

  const bodyPara = (text: string, align?: 'left' | 'center' | 'right' | 'justify', fallback?: 'left' | 'center' | 'right' | 'justify') =>
    formatRichText(keepFieldText(text), {
      linkColor: majorColor,
      ...(align ? { align } : {}),
      fallbackAlign: fallback,
      xref: xrefPlaceholder,
      keepBlankRuns: true,
    });

  const oneTextBoxHtml = (box: SectionTextBox) => {
    if (!(box.content || '').trim()) return '';
    const border = box.border === false ? 'border:none;' : 'border:1px solid #111;';
    const width = resolvedTableWidth(box.widthPct);
    return (
      `<div class="om-text-box${box.border === false ? ' om-text-box-plain' : ''}" style="width:${width}%;margin:8px auto;padding:${box.border === false ? '8px 0' : '8px 10px'};box-sizing:border-box;${border}">` +
      bodyPara(box.content) +
      `</div>`
    );
  };

  // Text boxes placed in the section's block order print there (renderMediaHtml), not here.
  const textBoxHtml = (id: string) => {
    const media = getMedia(mediaMap, id);
    const ordered = orderedTextBoxIds(media);
    let out = '';
    sectionTextBoxes(media).forEach((box) => {
      if (ordered.has(box.id)) return;
      out += oneTextBoxHtml(box);
    });
    return out;
  };

  const emitTextBox = (id: string) => {
    html += textBoxHtml(id);
  };

  // Set while rendering sections under a template 1.3 that has already printed the legend.
  let templateLegendPrinted = false;
  let legendDisplayParent = '';
  let skipSectionLegend = false;
  const coveredByTemplateLegend = (templateNum: string, shownNum: string) =>
    templateLegendPrinted &&
    (templatePrintsLegendAt(templateNum, tpl.parentHeadings) ||
      shownNum === legendDisplayParent ||
      shownNum.startsWith(legendDisplayParent + '.'));
  const noteCovered = (key: string) => {
    if (skipSectionLegend) opts.legendCoverage?.add(key);
  };
  const afterMedia = (key: string) => {
    const out = mediaMapAfterFiguresOnly(mediaMap, key);
    if (skipSectionLegend && out[key].safetyLegend) {
      const rest = { ...out[key] };
      delete rest.safetyLegend;
      out[key] = rest;
    }
    return out;
  };

  // Keys whose section reaches the point where its media prints, so a legend flag there prints
  // (or is covered by the template legend). legendDropped is every other section key.
  const printsHere = new Set<string>();

  const emitParentBody = (parentNum: string) => {
    const pid = fieldIdFromSectionNum(parentNum);
    noteCovered(pid);
    if (isHidden(pid, overrides)) return;
    printsHere.add(pid);
    html += renderFiguresHtml(pid, mediaMap, figureNums, 'before', priorNums);
    const pval = getVal(pid);
    if (pval) html += bodyPara(pval, undefined, bodyAlignOf(pid));
    emitTextBox(pid);
    const extra = (opts.customSections
      ? Object.values(opts.customSections).flat()
      : []) as CustomSec[];
    extra.forEach((s) => {
      if (!isParentBodyDuplicate(s, tpl.parentHeadings, parentShown)) return;
      if (parentNumForTitle(s.title, tpl.parentHeadings) !== parentNum) return;
      noteCovered(s.id);
      printsHere.add(s.id);
      html += renderFiguresHtml(s.id, mediaMap, figureNums, 'before', priorNums);
      if ((s.content || '').trim()) html += bodyPara(s.content, undefined, bodyAlignOf(s.id));
      html += renderFiguresHtml(s.id, mediaMap, figureNums, 'after', priorNums);
      html += renderMediaHtml(s.id, afterMedia(s.id), figureNums, brandType, tableCaptions, safetyLegend, oneTextBoxHtml, priorNums);
    });
    html += renderFiguresHtml(pid, mediaMap, figureNums, 'after', priorNums);
    html += renderMediaHtml(pid, afterMedia(pid), figureNums, brandType, tableCaptions, safetyLegend, oneTextBoxHtml, priorNums);
    html += renderPdfPackNote(pid, mediaMap, majorColor, accentColor);
  };

  const renderFieldBlock = (id: string, lvl: number, num: string, title: string, useHmi: boolean) => {
    noteCovered(id);
    if (isHidden(id, overrides)) return;
    // Always emit the heading (empty fixed sections still print). Hidden already returned.
    printsHere.add(id);
    const val = getVal(id);
    const isHmi = useHmi && id === HMI_SECTION_ID;
    const trtHmi = isTrt && id === 's4_1_2' && (getMedia(mediaMap, id).hmiPlates || []).length > 0;

    addHeading(lvl, num, title, [id]);
    html += renderFiguresHtml(id, mediaMap, figureNums, 'before', priorNums);
    if (val) html += bodyPara(val, undefined, bodyAlignOf(id));
    emitTextBox(id);
    html += renderFiguresHtml(id, mediaMap, figureNums, 'after', priorNums);
    if (isHmi || trtHmi) {
      const plates = getMedia(mediaMap, id).hmiPlates || [];
      html += renderHmiPlatesHtml(plates, safetyLegend);
    }
    html += renderMediaHtml(id, afterMedia(id), figureNums, brandType, tableCaptions, safetyLegend, oneTextBoxHtml, priorNums);
    html += renderPdfPackNote(id, mediaMap, majorColor, accentColor);
  };

  const renderCustom = (s: CustomSec, skipHeading = false) => {
    if (s.box || isSoloPage(s)) return;
    noteCovered(s.id);
    printsHere.add(s.id);
    if (!skipHeading) addHeading(s.level, s.sectionNum, s.title, [s.id]);
    html += renderFiguresHtml(s.id, mediaMap, figureNums, 'before', priorNums);
    if (s.content.trim()) html += bodyPara(s.content, undefined, bodyAlignOf(s.id));
    emitTextBox(s.id);
    html += renderFiguresHtml(s.id, mediaMap, figureNums, 'after', priorNums);
    html += renderMediaHtml(s.id, afterMedia(s.id), figureNums, brandType, tableCaptions, safetyLegend, oneTextBoxHtml, priorNums);
    html += renderPdfPackNote(s.id, mediaMap, majorColor, accentColor);
  };

  const allCustoms = Object.values(customSections || {}).flat() as CustomSec[];
  const soloPages: CustomSec[] = [];
  Object.values(customSections || {}).forEach((list) => {
    (list || []).forEach((s) => {
      if (isSoloPage(s)) soloPages.push(s);
    });
  });
  const usedPages = new Set<string>();
  const soloPageHtml = (s: CustomSec) => {
    printsHere.add(s.id);
    const mid = pageAnchorNum(String(s.insertAfter || s.insertBefore || ''), allCustoms).includes('.');
    const title = (s.title || '').trim();
    let inner = '';
    if (!(s.insertAfter && s.insertAfter !== 'front')) {
      // Page before the sections: bold like the other titles (the print reset sets <p> to 400), rich text once edited.
      const shown =
        typeof s.titleRich === 'string' ? formatRichTitle(s.titleRich, { linkColor: majorColor, xref: xrefPlaceholder }) : title ? esc(title) : '';
      // With part of it set regular, only the bold marks are bold.
      const marks = typeof s.titleRich === 'string' && s.titleBoldMarks === true;
      if (shown) {
        inner += marks
          ? `<p class="om-solo-title om-solo-marks" style="text-align:center;font-weight:400 !important;font-size:14px;margin:0 0 12px;color:#111;">${shown}</p>`
          : `<p class="om-solo-title" style="text-align:center;font-weight:700 !important;font-size:14px;margin:0 0 12px;color:#111;">${shown}</p>`;
      }
    } else if (title) {
      inner += `<p style="text-align:center;font-weight:700;font-size:14px;margin:0 0 12px;color:#111;">${esc(title)}</p>`;
    }
    const flow = pageFlowOf(getMedia(mediaMap, s.id));
    const flowImageIds = new Set(flow.filter((item) => item.kind === 'image').map((item) => item.id));
    flow.forEach((item) => {
      if (item.kind === 'body') {
        if ((s.content || '').trim()) inner += bodyPara(s.content);
        return;
      }
      if (item.kind === 'box') {
        const box = sectionTextBoxes(getMedia(mediaMap, s.id)).find((row) => row.id === item.id);
        if (!box || !(box.content || '').trim()) return;
        const border = box.border === false ? 'border:none;' : 'border:1px solid #111;';
        const width = resolvedTableWidth(box.widthPct);
        inner +=
          `<div class="om-text-box${box.border === false ? ' om-text-box-plain' : ''}" style="width:${width}%;margin:8px auto;padding:${box.border === false ? '8px 0' : '8px 10px'};box-sizing:border-box;${border}">` +
          bodyPara(box.content) +
          `</div>`;
        return;
      }
      const table = (getMedia(mediaMap, s.id).tables || []).find((row) => row.id === item.id);
      if (item.kind === 'table' && table) inner += renderStandaloneTableHtml(table, brandType);
      if (item.kind === 'image') {
        const img = (getMedia(mediaMap, s.id).images || []).find((row) => row.id === item.id);
        if (img) inner += renderOneFigureHtml(s.id, img, figureNums, priorNums);
      }
    });
    if (!flowImageIds.size) inner += renderFiguresHtml(s.id, mediaMap, figureNums, 'after', priorNums);
    const alertsOnly: MediaMap = {
      ...mediaMap,
      [s.id]: { ...getMedia(mediaMap, s.id), tables: [] },
    };
    inner += renderMediaHtml(s.id, alertsOnly, figureNums, brandType, tableCaptions, safetyLegend, undefined, priorNums);
    return (
      `<div class="om-solo-page${mid ? ' om-solo-page-mid' : ''}" style="page-break-before:always;break-before:page;` +
      `${mid ? 'page-break-after:always;break-after:page;' : ''}">${inner || '<p>&nbsp;</p>'}</div>`
    );
  };
  // id: a custom section, whose pages store its id once its number changed.
  const emitPagesBefore = (anchor: string, id?: string) => {
    soloPages.forEach((s) => {
      if (usedPages.has(s.id)) return;
      if (!pageIsAt(s.insertBefore, anchor, id)) return;
      soloPage(s);
      usedPages.add(s.id);
    });
  };
  const emitPagesAt = (anchor: string, id?: string) => {
    soloPages.forEach((s) => {
      if (usedPages.has(s.id)) return;
      if (s.insertBefore) return;
      if (!pageIsAt(s.insertAfter || 'front', anchor, id)) return;
      soloPage(s);
      usedPages.add(s.id);
    });
  };

  emitPagesAt('front');
  /**
   * A parent-only heading (5.10, 1.3): pages placed before it print before it. When the heading
   * prints with nothing under it before its first subsection, pages placed before that
   * subsection go before the heading too, so the heading is not left alone ahead of the page.
   */
  // childId: the first child is a custom section, whose pages may store its id.
  const emitParentHeading = (displayParent: string, childNum: string, heading: () => void, under: () => void, childId?: string) => {
    emitPagesBefore(displayParent);
    const start = html.length;
    const land = landscapeAt;
    heading();
    const headEnd = html.length;
    under();
    if (html.length !== headEnd || land !== null || landscapeAt !== null) return;
    if (!soloPages.some((p) => !usedPages.has(p.id) && pageIsAt(p.insertBefore, childNum, childId))) return;
    const head = html.slice(start);
    html = html.slice(0, start);
    emitPagesBefore(childNum, childId);
    html += head;
  };

  const renderedMajors = new Set<number>();

  /** Emits template major n; false when it has nothing to show (same skip rules as before). */
  const emitTemplateMajor = (n: number): boolean => {
    const hasFixedL1 = fixed.some(([id, lvl]) => lvl === 1 && id === majorBodyFieldId(n));
    // A custom major filed under a number the template has no major for (WSP Endurance has no 7)
    // prints through emitExtraMajor, with its own heading and text.
    if (
      !hasFixedL1 &&
      (customSections[n] || []).some((s) => s.level === 1 && !isSoloPage(s) && !s.box)
    ) {
      return false;
    }
    const useHmi = n === 3 && isFlowtronexFamily(ctx.projectType);
    const majorFields = fixed.filter(
      ([id, lvl]) => (lvl === 1 ? id === 's' + n : id.startsWith('s' + n + '_') || id === 's' + n)
    );
    const majorIdEarly = majorBodyFieldId(n);
    const templateShownNum = majorOfSectionNum(
      (overrides.numbers?.[majorIdEarly] || '').trim() || String(n),
      n
    );
    const customs = (customSections[n] || []).filter(
      (s) =>
        !isSoloPage(s) &&
        !s.box &&
        (!isStandaloneMajorCustom(s, tpl.majorSectionCount) || majorOfSectionNum(s.sectionNum, n) === templateShownNum)
    );
    // L1 title replacement for this template major — not an intercalated peer.
    // Match when the custom's number equals this major's shown number, or when it still
    // claims the home index while the template was compressed down (stored draft S1:
    // Section 1 hidden, custom '5' replaces template major 5 which prints as 4.0).
    // An intercalate shifts the template UP (shown > n), so those stay peers.
    const majorCustom = (customSections[n] || []).find(
      (s) =>
        !isSoloPage(s) &&
        s.level === 1 &&
        (() => {
          const customMaj = majorOfSectionNum(s.sectionNum, 0);
          return (
            customMaj === templateShownNum ||
            (customMaj === n && templateShownNum <= n && majorUnnumbered(opts.sectionOverrides?.numbers, n))
          );
        })()
    );
    const underThisMajor = customs.filter(
      (s) => s.level !== 1 && majorOfSectionNum(s.sectionNum, templateShownNum) === templateShownNum
    );
    const hasContent = majorFields.some(
      ([id]) =>
        getVal(id) ||
        sectionHasMedia(mediaMap, id) ||
        (useHmi && id === HMI_SECTION_ID)
    );
    const customMajorHasMedia = !!(majorCustom && sectionHasMedia(mediaMap, majorCustom.id));
    const alwaysShow = isCp ? false : n === 1 || useHmi || tpl.isPackMajor(n);
    // Outline-gap majors (not in sectionGroups): never print a phantom heading.
    // Gap media is absorbed into the densified owner (absorbOutlineGapMedia). This
    // replaces the old isTrt-only alwaysShow exception for WSP gap 7 — one shared path.
    const isOutlineGap = !tpl.sectionGroups.some((g) => g.major === n);
    if (isOutlineGap && !hasFixedL1) {
      majorFields.forEach(([id]) => {
        if (!isHidden(id, overrides)) printsHere.add(id);
      });
      return false;
    }
    // Non-gap without a fixed L1 (e.g. forceFixed mismatch): keep content/alwaysShow
    // gate (n===1 / HMI / pack). Real hasFixedL1 majors always print when empty
    // (#160 TOC/body parity).
    if (
      !hasFixedL1 &&
      !hasContent &&
      !underThisMajor.length &&
      !alwaysShow &&
      !majorCustom &&
      !customMajorHasMedia
    ) {
      majorFields.forEach(([id]) => {
        if (!isHidden(id, overrides)) printsHere.add(id);
      });
      return false;
    }

    const majorId = majorBodyFieldId(n);
    const rawMajorTitle = majorCustom
      ? majorCustom.title
      : resolveSectionTitle(majorId, tpl.majorTitles[n] || `Section ${n}`, overrides);
    const majorTitle = stripLeadingNum(String(n), rawMajorTitle);

    const shownMajor = (overrides.numbers?.[majorId] || '').trim() || String(n);
    emitPagesBefore(String(n), majorCustom?.id);
    html += `<div class="om-major-section" style="page-break-before:always;break-before:page;">`;
    html += pageHeaderHtml(ctx.projectType, ctx.documentNumber, ctx.wetTemplateId, ctx.workingOf, cover);
    addHeading(1, shownMajor, majorTitle, majorCustom ? [majorId, majorCustom.id] : [majorId]);
    renderedMajors.add(n);
    printsHere.add(majorId);

    const majorVal = getVal(majorId);
    if (majorVal || sectionHasMedia(mediaMap, majorId)) {
      html += renderFiguresHtml(majorId, mediaMap, figureNums, 'before', priorNums);
      if (majorVal) html += bodyPara(majorVal, undefined, bodyAlignOf(majorId));
      emitTextBox(majorId);
      html += renderFiguresHtml(majorId, mediaMap, figureNums, 'after', priorNums);
      html += renderMediaHtml(majorId, afterMedia(majorId), figureNums, brandType, tableCaptions, safetyLegend, oneTextBoxHtml, priorNums);
      html += renderPdfPackNote(majorId, mediaMap, majorColor, accentColor);
    }

    if (majorCustom) {
      printsHere.add(majorCustom.id);
      const sameText =
        normBody(majorCustom.content || '') === normBody(majorVal || '') &&
        normBody(majorVal || '').length > 0;
      if (!sameText) {
        renderCustom(majorCustom, true);
      } else if (sectionHasMedia(mediaMap, majorCustom.id)) {
        html += renderFiguresHtml(majorCustom.id, mediaMap, figureNums, 'before', priorNums);
        html += renderFiguresHtml(majorCustom.id, mediaMap, figureNums, 'after', priorNums);
        html += renderMediaHtml(majorCustom.id, afterMedia(majorCustom.id), figureNums, brandType, tableCaptions, safetyLegend, oneTextBoxHtml, priorNums);
      }
    }

    type BodyItem =
      | { kind: 'fixed'; id: string; lvl: number; num: string; title: string }
      | { kind: 'custom'; section: CustomSec };

    const bodyItems: BodyItem[] = [];

    fixed
      .filter(([id, lvl]) => lvl !== 1 && (id.startsWith('s' + n + '_') || id === 's' + n))
      .forEach(([id, lvl, num, title]) => {
        bodyItems.push({ kind: 'fixed', id, lvl, num, title });
      });

    underThisMajor.forEach((s) => {
      if (isParentBodyDuplicate(s, tpl.parentHeadings, parentShown)) return;
      bodyItems.push({ kind: 'custom', section: s });
    });

    bodyItems.sort((a, b) => {
      const na = a.kind === 'fixed' ? a.num : a.section.sectionNum;
      const nb = b.kind === 'fixed' ? b.num : b.section.sectionNum;
      return compareSectionNums(na, nb);
    });

    const seenNums = new Set<string>();
    const dedupedItems: BodyItem[] = [];
    for (const item of bodyItems) {
      const num = item.kind === 'fixed' ? item.num : item.section.sectionNum;
      if (seenNums.has(num)) continue;
      const customTwin = bodyItems.find(
        (x) => x.kind === 'custom' && x.section.sectionNum === num
      );
      if (item.kind === 'fixed' && customTwin) continue;
      seenNums.add(num);
      dedupedItems.push(item);
    }

    const fixedByNum = new Map<string, string>();
    bodyItems.forEach((item) => {
      if (item.kind === 'fixed') fixedByNum.set(item.num, item.id);
    });

    const renderMediaLeftOnFixed = (fixedId: string, customId: string) => {
      const fixed = getMedia(mediaMap, fixedId);
      const custom = getMedia(mediaMap, customId);
      const tableIds = new Set((custom.tables || []).map((t) => t.id));
      const imageIds = new Set((custom.images || []).map((img) => img.id));
      const alertIds = new Set((custom.alerts || []).map((a) => a.id));
      // #175: when the custom twin already has an Attachment Index, do not also
      // print the fixed Index (pdfs:[] would orphan linked labels into a second block).
      const customHasToc = (custom.tables || []).some((t) => t.variant === 'toc');
      const tables = (fixed.tables || []).filter((t) => {
        if (tableIds.has(t.id)) return false;
        if (customHasToc && t.variant === 'toc') return false;
        return true;
      });
      const images = (fixed.images || []).filter((img) => !imageIds.has(img.id));
      const alerts = (fixed.alerts || []).filter((a) => !alertIds.has(a.id));
      if (!tables.length && !images.length && !alerts.length) return;
      const overlay: MediaMap = {
        ...mediaMap,
        [fixedId]: { images, tables, alerts, pdfs: [], hmiPlates: [] },
      };
      html += renderFiguresHtml(fixedId, overlay, figureNums, 'before', priorNums);
      html += renderFiguresHtml(fixedId, overlay, figureNums, 'after', priorNums);
      html += renderMediaHtml(fixedId, mediaMapAfterFiguresOnly(overlay, fixedId), figureNums, brandType, tableCaptions, safetyLegend, oneTextBoxHtml, priorNums);
    };

    const emittedParents = new Set<string>();

    dedupedItems.forEach((item) => {
      if (item.kind === 'fixed') {
        const { id, lvl, num, title } = item;
        const templateNum = baseFixed.find(([fid]) => fid === id)?.[2] || num;
        skipSectionLegend = coveredByTemplateLegend(templateNum, num);
        const templateParts = templateNum.split('.');
        if (templateParts.length >= 3) {
          const templateParent = templateParts.slice(0, 2).join('.');
          const displayParent = num.split('.').slice(0, 2).join('.');
          // Same title source as buildEffectiveToc (TOC section list) — not parentHeadings alone.
          const tocParent = effectiveToc.find((e) => e.num === displayParent);
          const parentTitle =
            (tpl.parentHeadings[templateParent] || '').trim() ||
            (tocParent?.title || '').trim() ||
            (PARENT_HEADINGS[templateParent] || '').trim();
          if (!emittedParents.has(templateParent) && (parentTitle || tocParent)) {
            const prefix = templateParent + '.';
            const kids = baseFixed.filter(([, , n2]) => n2.startsWith(prefix));
            const allHidden =
              kids.length > 0 && kids.every(([kidId]) => isHidden(kidId, overrides));
            const resolvedTitle = parentTitle || displayParent;
            if (!allHidden && !emittedNums.has(displayParent)) {
              emittedParents.add(templateParent);
              emitParentHeading(
                displayParent,
                num,
                () =>
                  addHeading(
                    2,
                    displayParent,
                    resolveSectionTitle(fieldIdFromSectionNum(templateParent), resolvedTitle, overrides),
                    [parentSlotId(templateParent)]
                  ),
                () => {
                  if (templateParent === '1.3') {
                    html += renderSafetyLegendHtml(safetyLegend);
                    templateLegendPrinted = true;
                    legendDisplayParent = displayParent;
                    skipSectionLegend = true;
                  }
                  emitParentBody(templateParent);
                }
              );
            } else if (!allHidden) {
              // Another section already took this number: the parent body is skipped (not marked as printing).
              emittedParents.add(templateParent);
            }
          }
        }
        emitPagesBefore(num);
        renderFieldBlock(id, lvl, num, title, useHmi);
        emitPagesAt(num);
      } else {
        const s = item.section;
        skipSectionLegend = coveredByTemplateLegend(s.sectionNum, s.sectionNum);
        const parts = s.sectionNum.split('.');
        if (s.level !== 1 && parts.length >= 3) {
          const parentNum = parts.slice(0, 2).join('.');
          const templateParent = templateParentForDisplay(parentNum, baseFixed, overrides, tpl.parentHeadings);
          // The display number names a parent only through its template number, which carries
          // the title, the legend and the parent body. Unrenumbered, the two are the same.
          // Title from the same TOC section list when parentHeadings lacks the key (mismatched outline).
          if (templateParent && templateParent.split('.')[0] === String(n) && !emittedParents.has(templateParent)) {
            emittedParents.add(templateParent);
            const tocParent = effectiveToc.find((e) => e.num === parentNum);
            const customParentTitle =
              (tpl.parentHeadings[templateParent] || '').trim() ||
              (tocParent?.title || '').trim() ||
              (PARENT_HEADINGS[templateParent] || '').trim() ||
              parentNum;
            // When another section already took this number, the parent body is skipped and is
            // not marked as printing, so legendPlacement reports its legend flag as dropped.
            if (!emittedNums.has(parentNum)) {
              emitParentHeading(
                parentNum,
                s.sectionNum,
                () =>
                  addHeading(
                    2,
                    parentNum,
                    resolveSectionTitle(fieldIdFromSectionNum(templateParent), customParentTitle, overrides),
                    [parentSlotId(templateParent)]
                  ),
                () => {
                  if (templateParent === '1.3') {
                    html += renderSafetyLegendHtml(safetyLegend);
                    templateLegendPrinted = true;
                    legendDisplayParent = parentNum;
                    skipSectionLegend = true;
                  }
                  emitParentBody(templateParent);
                },
                s.id
              );
            }
          }
        }
        emitPagesBefore(s.sectionNum, s.id);
        renderCustom(s);
        emitPagesAt(s.sectionNum, s.id);
        const twinId = fixedByNum.get(s.sectionNum);
        if (twinId) renderMediaLeftOnFixed(twinId, s.id);
      }
    });
    skipSectionLegend = false;

    if (isPs && n === 1 && !wsp) {
      const warrantyKids = ['s1_7_1', 's1_7_2'];
      const warrantyParentHidden =
        isHidden(parentSlotId('1.7'), overrides) || isHidden('s1_7', overrides);
      if (
        !warrantyParentHidden &&
        warrantyKids.some(
          (k) => !isHidden(k, overrides) && (getVal(k) || sectionHasMedia(mediaMap, k))
        )
      ) {
        if (!emittedParents.has('1.7')) {
          emitPagesBefore('1.7');
          addHeading(2, '1.7', tpl.parentHeadings['1.7'] || 'Warranty and Limitations', [parentSlotId('1.7')]);
          emitParentBody('1.7');
        }
      }
    }

    closeLandscape();
    html += `</div>`;
    emitPagesAt(String(n), majorCustom?.id);
    return true;
  };

  /**
   * Emits a custom-only major (canvas customOnly step). When `shown` is set, keep only
   * that shown major so an intercalated L1 in a shared template bucket still prints
   * (SECTION 4.0) even after the template bucket was already rendered.
   */
  const emitExtraMajor = (n: number, shown?: number, also: number[] = []) => {
    const list = customsForCustomOnlyStep(
      [n, ...also].flatMap((b) => customSections[b] || []).filter((s) => !isSoloPage(s)),
      shown
    )
      .slice()
      .sort((a, b) => compareSectionNums(a.sectionNum, b.sectionNum));
    if (!list.length) return;
    renderedMajors.add(n);
    const heading =
      list.find((s) => s.level === 1) ||
      list.find((s) => String(s.sectionNum) === String(shown ?? n));
    const rest = list.filter((s) => !heading || s.id !== heading.id);

    const anchorNum = heading?.sectionNum || String(shown ?? n);
    emitPagesBefore(anchorNum, heading?.id);
    html += `<div class="om-major-section" style="page-break-before:always;break-before:page;">`;
    html += pageHeaderHtml(ctx.projectType, ctx.documentNumber, ctx.wetTemplateId, ctx.workingOf, cover);
    if (heading) {
      emitPagesBefore(heading.sectionNum);
      renderCustom(heading);
    } else {
      addHeading(1, String(shown ?? n), `Section ${shown ?? n}`);
    }
    rest.forEach((s) => {
      emitPagesBefore(s.sectionNum, s.id);
      renderCustom(s);
      emitPagesAt(s.sectionNum, s.id);
    });
    closeLandscape();
    html += `</div>`;
    emitPagesAt(anchorNum, heading?.id);
  };

  // Emit steps from om-major-headings (display densify + WSP dual-shown + SECTION 4.0).
  const emitSteps = majorEmitStepsFromState({
    tpl,
    customSections: (opts.customSections || {}) as Record<number, CustomSec[]>,
    sectionOverrides: opts.sectionOverrides || emptySectionOverrides(),
  });
  const emittedCustomL1 = new Set<string>();
  emitSteps.forEach((step) => {
    if (step.kind === 'template') {
      if (emitTemplateMajor(step.templateMajor)) return;
      if (!renderedMajors.has(step.templateMajor)) emitExtraMajor(step.templateMajor);
      return;
    }
    const list = customsForCustomOnlyStep(customSections[step.bucket] || [], step.shown);
    const l1 = list.find((s) => s.level === 1 && !s.box && !s.page);
    if (l1 && emittedCustomL1.has(l1.id)) return;
    if (l1) emittedCustomL1.add(l1.id);
    if (l1 || !renderedMajors.has(step.bucket)) emitExtraMajor(step.bucket, step.shown, step.also);
  });

  closeLandscape();
  // A page whose section did not print (or that is placed after a parent-only heading) prints at the end, as before.
  soloPages.forEach((s) => {
    if (!usedPages.has(s.id)) html += soloPageHtml(s);
  });

  if (opts.legendDropped) {
    const keys = [
      ...baseFixed.map(([id]) => id),
      ...Object.keys(tpl.parentHeadings).map((num) => fieldIdFromSectionNum(num)),
      ...(Object.values(opts.customSections || {}).flat() as CustomSec[]).map((s) => s.id),
    ];
    keys.forEach((key) => {
      if (!printsHere.has(key)) opts.legendDropped?.add(key);
    });
  }

  printsHere.forEach((key) => opts.printedIds?.add(key));
  html += `</div>`;
  const inOrder = figureMapInOrder(mediaMap, [...new Set(figureOrder)], listed.keys);
  html = figureNums.resolve(html, inOrder.figureNums, inOrder.priorNums, [listed.figureNums, listed.priorNums]);
  const tablesFirst = [...new Set(tableOrder)];
  const tableKeys = [...tablesFirst, ...listed.keys.filter((k) => !tablesFirst.includes(k))];
  const captions = buildTableCaptionMap(mediaMap, tableKeys, customSections, overrides.numbers, listedCaptions);
  html = tableCaptions.resolve(html, captions);
  opts.tableCaptionsOut?.(captions);
  return resolveXrefPlaceholders(html, xrefHeadings, majorColor);
}

type LegendCoverageInput = Omit<Parameters<typeof buildOmDocumentHtml>[0], 'cover' | 'revisionRows' | 'legendCoverage' | 'legendDropped'>;

/** Stand-in that keeps what decides which headings print (empty or not, repeated text) and drops the rest. */
function textToken(text: string): string {
  const kept = keepFieldText(text || '');
  if (!kept) return '';
  if (kept.includes(LEGACY_PACK_NOTE_MARKER)) return LEGACY_PACK_NOTE_MARKER;
  const norm = normBody(kept);
  let h = 2166136261;
  for (let i = 0; i < norm.length; i++) h = Math.imul(h ^ norm.charCodeAt(i), 16777619) >>> 0;
  return (norm.length >= 40 ? 'x'.repeat(40) : 'x') + h.toString(16);
}

/**
 * The manual reduced to its structure for templateLegendCoverage: section text becomes a short
 * token and media keeps only its blocks, so the result changes only when the structure does.
 */
export function legendCoverageInput(opts: LegendCoverageInput): LegendCoverageInput {
  const fields: Record<string, string> = {};
  Object.entries(opts.fields || {}).forEach(([k, v]) => (fields[k] = textToken(v)));
  const customSections: Record<number, CustomSec[]> = {};
  Object.entries(opts.customSections || {}).forEach(([k, list]) => {
    customSections[Number(k)] = (list || []).map((s) => ({ ...s, content: textToken(s.content) }));
  });
  const mediaMap: MediaMap = {};
  Object.entries(opts.mediaMap || {}).forEach(([k, m]) => {
    if (!m) return;
    mediaMap[k] = {
      // safetyLegend stays: it counts as media, and dropRepeatedCustoms keeps a repeated-text custom only with media.
      ...m,
      images: (m.images || []).map((img) => ({ ...img, dataUrl: '', caption: '' })),
      tables: (m.tables || []).map((t) => ({ ...t, title: '', headers: [], rows: [], colWidths: [] })),
      alerts: (m.alerts || []).map((a) => ({ ...a, message: '' })),
      ...(m.textBoxes ? { textBoxes: m.textBoxes.map((b) => ({ ...b, content: textToken(b.content) })) } : {}),
      ...(m.textBox ? { textBox: { ...m.textBox, content: textToken(m.textBox.content) } } : {}),
      hmiPlates: (m.hmiPlates || []).map((p) => ({ id: p.id, title: '', description: '', dataUrl: '' })),
    };
  });
  const sectionOverrides = { ...(opts.sectionOverrides || emptySectionOverrides()) };
  delete sectionOverrides.safetyLegend;
  return { ...opts, fields, customSections, mediaMap, sectionOverrides };
}

/**
 * Keys of the sections whose section legend print skips because the template's 1.3 legend already
 * prints there. Runs the same walk as buildOmDocumentHtml, so the builder and print agree.
 */
export function templateLegendCoverage(opts: LegendCoverageInput): Set<string> {
  return legendPlacement(opts).covered;
}

/**
 * Both sets from one print walk: `covered` as templateLegendCoverage, and `dropped`, the sections
 * whose media never prints, so a flag there never prints. The walk records the sections that do
 * print and `dropped` is every other one: for example a stock 1.3 intro when a custom section
 * numbered 1.3 takes its number, or a parent intro whose stock sections are all hidden.
 */
export function legendPlacement(opts: LegendCoverageInput): { covered: Set<string>; dropped: Set<string> } {
  const covered = new Set<string>();
  const dropped = new Set<string>();
  buildOmDocumentHtml({ ...opts, cover: emptyCover(), revisionRows: [], legendCoverage: covered, legendDropped: dropped });
  return { covered, dropped };
}
