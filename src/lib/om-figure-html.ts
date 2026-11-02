import {
  type MediaMap,
  getMedia,
  clampFigureWidth,
  OM_FONT_STACK,
  orderedImageIds,
} from './om-media';
import { escHtml, formatScriptMarks, stripScriptMarks } from './om-rich-text';
import { checkImageSrc, imageSrcAttr, imageUnavailableHtml } from './om-image-src';
import { figuresOn, type FigurePlacement } from './om-figure-placement';

export function renderFiguresHtml(
  sectionKey: string,
  mediaMap: MediaMap,
  figureNums: Map<string, number>,
  side: FigurePlacement
): string {
  const media = getMedia(mediaMap, sectionKey);
  let images = figuresOn(media.images, side);
  // After-body figures that joined blockOrder print from renderMediaHtml instead.
  if (side === 'after') {
    const ordered = orderedImageIds(media);
    if (ordered.size) images = images.filter((img) => !ordered.has(img.id));
  }
  if (!images.length) return '';
  let html = '';
  images.forEach((img) => {
    html += renderOneFigureHtml(sectionKey, img, figureNums);
  });
  return html;
}


/**
 * Render-only: drop a leading literal "Figure – N" / "Figure - N" so numbers do not
 * print twice. Never write back to stored captions.
 *
 * Strip only when N equals the assigned print-order number or the item's prior
 * images[]-order figure number (stale literal). Never use a numeric range alone.
 * Refuse when the remainder after "Figure – N" is a measurement/unit continuation
 * so "Figure – 12 inch valve" stays intact even if N === assigned.
 */
const FIGURE_PREFIX_RE = /^figure\s*[–—-]\s*(\d+)\b/i;
const UNIT_CONT =
  /^\s*(?:\d|"|%|°|(?:inch|inches|in|mm|cm|m|ft|feet|volt|volts|amp|amps|psi|bar|kg|lb|lbs|gpm|hp|v|a)s?\b)/i;

/** Prior (images[] array-order) figure numbers for the active document render. */
let activePriorFigureNums: Map<string, number> | undefined;

export function setActivePriorFigureNums(m?: Map<string, number>): void {
  activePriorFigureNums = m;
}

export function stripFigureNumberPrefix(
  caption: string,
  assignedNum?: number,
  priorIndex?: number,
): string {
  const t = (caption || '').trim();
  const m = t.match(FIGURE_PREFIX_RE);
  if (!m) return t;
  const num = Number(m[1]);
  if (!Number.isFinite(num)) return t;
  const ok =
    (assignedNum != null && assignedNum > 0 && num === assignedNum) ||
    (priorIndex != null && priorIndex > 0 && num === priorIndex);
  if (!ok) return t;
  const rest = t.slice(m[0].length);
  if (UNIT_CONT.test(rest)) return t;
  return rest.replace(/^\s*[–—:\-]\s*/, '').trim();
}

function lookupFigureNum(map: Map<string, number> | undefined, sectionKey: string, imgId: string): number {
  if (!map || !imgId) return 0;
  const direct = map.get(`${sectionKey}::${imgId}`);
  if (direct) return direct;
  for (const [key, value] of map) {
    if (key.endsWith(`::${imgId}`) && value) return value;
  }
  return 0;
}

export function renderOneFigureHtml(
  sectionKey: string,
  img: { id: string; dataUrl?: string; caption?: string; widthPercent?: number },
  figureNums: Map<string, number>,
  priorNums?: Map<string, number>,
): string {
  const n = lookupFigureNum(figureNums, sectionKey, img.id);
  const priorIndex = lookupFigureNum(priorNums ?? activePriorFigureNums, sectionKey, img.id) || undefined;
  const w = clampFigureWidth(img.widthPercent);
  const src = checkImageSrc(img.dataUrl);
  const captionRest = stripFigureNumberPrefix(img.caption || '', n || undefined, priorIndex);
  const picture = src.ok
    ? `<img src="${imageSrcAttr(src.src)}" alt="${escHtml(stripScriptMarks(captionRest))}" style="width:${w}%;max-width:${w}%;height:auto;display:block;margin:0 auto 6px;" />`
    : imageUnavailableHtml(`width:${w}%;max-width:${w}%;margin:0 auto 6px;font-family:${OM_FONT_STACK};`);
  return (
    `<div class="om-figure" style="margin:12px 0 16px;text-align:center;page-break-inside:avoid;break-inside:avoid;">` +
    picture +
    `<p class="om-figure-caption" style="display:block;width:100%;text-align:center;font-size:11px;font-weight:700;font-style:normal;margin:2px auto 6px;font-family:${OM_FONT_STACK};">Figure – ${n} ${formatScriptMarks(escHtml(captionRest))}</p>` +
    `</div>`
  );
}

export function mediaMapAfterFiguresOnly(mediaMap: MediaMap, sectionKey: string): MediaMap {
  const media = getMedia(mediaMap, sectionKey);
  return {
    ...mediaMap,
    [sectionKey]: {
      ...media,
      images: figuresOn(media.images, 'after'),
    },
  };
}
