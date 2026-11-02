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


/** Render-only: drop a leading literal "Figure – N" / "Figure - N" so numbers do not print twice. Never write back to stored captions. */
const FIGURE_PREFIX_RE = /^figure\s*[–—-]\s*\d+\b/i;

export function stripFigureNumberPrefix(caption: string): string {
  const t = (caption || '').trim();
  const m = t.match(FIGURE_PREFIX_RE);
  if (!m) return t;
  return t.slice(m[0].length).replace(/^\s*[–—:\-]\s*/, '').trim();
}

export function renderOneFigureHtml(
  sectionKey: string,
  img: { id: string; dataUrl?: string; caption?: string; widthPercent?: number },
  figureNums: Map<string, number>
): string {
  const direct = figureNums.get(`${sectionKey}::${img.id}`);
  let n = direct || 0;
  if (!n && img.id) {
    for (const [key, value] of figureNums) {
      if (key.endsWith(`::${img.id}`) && value) {
        n = value;
        break;
      }
    }
  }
  const w = clampFigureWidth(img.widthPercent);
  const src = checkImageSrc(img.dataUrl);
  const captionRest = stripFigureNumberPrefix(img.caption || '');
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
