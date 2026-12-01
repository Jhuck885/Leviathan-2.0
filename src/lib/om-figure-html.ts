import {
  type MediaMap,
  getMedia,
  clampFigureWidth,
  OM_FONT_STACK,
  orderedImageIds,
} from './om-media';
import { bodyFontSizeCss } from './om-body-typo';
import { escHtml, formatScriptMarks, stripScriptMarks } from './om-rich-text';
import { checkImageSrc, imageSrcAttr, imageUnavailableHtml } from './om-image-src';
import { figuresOn, type FigurePlacement } from './om-figure-placement';
import { pageBreakClass } from './om-page-break';

type FigureImg = Parameters<typeof renderOneFigureHtml>[1];
let deferNonce = 0;

/** A marker tag unique to one print build (letters and digits only, so escaping leaves it as it is). */
export function printMarkerTag(kind: string): string {
  deferNonce = (deferNonce + 1) % 1e9;
  return `om${kind}${deferNonce}x${Math.floor(Math.random() * 1e9)}`;
}

/**
 * Figure numbers decided after print's walk: each figure prints as a marker and `order` records its section, in the
 * order print emits it (the table captions do the same in the same walk). `resolve` numbers the figures in that order
 * and writes each one in its marker's place. One walk, so numbers follow print order whatever order the stored
 * lists are in.
 */
export class DeferredFigureNums extends Map<string, number> {
  private readonly items: { key: string; img: FigureImg }[] = [];
  private readonly tag = printMarkerTag('fig');

  constructor(private readonly order: string[]) {
    super();
  }

  defer(sectionKey: string, img: FigureImg): string {
    this.order.push(sectionKey);
    this.items.push({ key: sectionKey, img });
    return `<!--${this.tag}:${this.items.length - 1}-->`;
  }

  /**
   * `html` with every marker replaced by its figure, numbered by `figureNums`. A typed "Figure – N" at the start of
   * a caption is taken off when N is the number print gives it or one it had before: `priorNums` and `alsoNums`
   * (the list-order numbers it printed with before figures followed print order).
   */
  resolve(html: string, figureNums: Map<string, number>, priorNums?: Map<string, number>, alsoNums: Map<string, number>[] = []): string {
    if (!this.items.length) return html;
    const re = new RegExp(`<!--${this.tag}:(\\d+)-->`, 'g');
    return html.replace(re, (_m, i: string) => {
      const it = this.items[Number(i)];
      return it ? renderOneFigureHtml(it.key, it.img, figureNums, priorNums, alsoNums) : '';
    });
  }
}

export function renderFiguresHtml(
  sectionKey: string,
  mediaMap: MediaMap,
  figureNums: Map<string, number>,
  side: FigurePlacement,
  priorNums?: Map<string, number>,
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
    html += renderOneFigureHtml(sectionKey, img, figureNums, priorNums);
  });
  return html;
}


/**
 * Render-only: drop a leading literal "Figure – N" / "Figure - N" so numbers do not
 * print twice. Never write back to stored captions.
 *
 * Strip only when N equals the assigned print-order number, the item's prior
 * images[]-order figure number (stale literal), or one of `alsoNums` (the list-order
 * number it printed with before figures followed print order). Never use a numeric range alone.
 * Refuse when the remainder after "Figure – N" is a measurement/unit continuation
 * so "Figure – 12 inch valve" stays intact even if N === assigned.
 */
const FIGURE_PREFIX_RE = /^figure\s*[–—-]\s*(\d+)\b/i;
const UNIT_CONT =
  /^\s*(?:\d|"|%|°|(?:inch|inches|in|mm|cm|m|ft|feet|volt|volts|amp|amps|psi|bar|kg|lb|lbs|gpm|hp|v|a)s?\b)/i;

export function stripFigureNumberPrefix(
  caption: string,
  assignedNum?: number,
  priorIndex?: number,
  alsoNums: number[] = [],
): string {
  const t = (caption || '').trim();
  const m = t.match(FIGURE_PREFIX_RE);
  if (!m) return t;
  const num = Number(m[1]);
  if (!Number.isFinite(num)) return t;
  const ok =
    (assignedNum != null && assignedNum > 0 && num === assignedNum) ||
    (priorIndex != null && priorIndex > 0 && num === priorIndex) ||
    alsoNums.some((n) => n > 0 && num === n);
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
  img: { id: string; dataUrl?: string; caption?: string; widthPercent?: number; startOnNewPage?: boolean },
  figureNums: Map<string, number>,
  priorNums?: Map<string, number>,
  alsoNums: Map<string, number>[] = [],
): string {
  if (figureNums instanceof DeferredFigureNums) return figureNums.defer(sectionKey, img);
  const n = lookupFigureNum(figureNums, sectionKey, img.id);
  const priorIndex = lookupFigureNum(priorNums, sectionKey, img.id) || undefined;
  const w = clampFigureWidth(img.widthPercent);
  const src = checkImageSrc(img.dataUrl);
  const also = alsoNums.map((m) => lookupFigureNum(m, sectionKey, img.id));
  const captionRest = stripFigureNumberPrefix(img.caption || '', n || undefined, priorIndex, also);
  const picture = src.ok
    ? `<img src="${imageSrcAttr(src.src)}" alt="${escHtml(stripScriptMarks(captionRest))}" style="width:${w}%;max-width:${w}%;height:auto;display:block;margin:0 auto 6px;" />`
    : imageUnavailableHtml(`width:${w}%;max-width:${w}%;margin:0 auto 6px;font-family:${OM_FONT_STACK};`);
  return (
    `<div class="om-figure${pageBreakClass(img)}" style="margin:12px 0 16px;text-align:center;page-break-inside:avoid;break-inside:avoid;">` +
    picture +
    `<p class="om-figure-caption" style="display:block;width:100%;text-align:center;font-size:${bodyFontSizeCss()};font-weight:700;font-style:normal;margin:2px auto 6px;font-family:${OM_FONT_STACK};">Figure – ${n} ${formatScriptMarks(escHtml(captionRest))}</p>` +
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
