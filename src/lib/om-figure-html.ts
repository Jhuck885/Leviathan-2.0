import {
  type MediaMap,
  getMedia,
  clampFigureWidth,
  OM_FONT_STACK,
} from './om-media';
import { escHtml } from './om-rich-text';
import { figuresOn, type FigurePlacement } from './om-figure-placement';

export function renderFiguresHtml(
  sectionKey: string,
  mediaMap: MediaMap,
  figureNums: Map<string, number>,
  side: FigurePlacement
): string {
  const images = figuresOn(getMedia(mediaMap, sectionKey).images, side);
  if (!images.length) return '';
  let html = '';
  images.forEach((img) => {
    html += renderOneFigureHtml(sectionKey, img, figureNums);
  });
  return html;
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
  return (
    `<div class="om-figure" style="margin:12px 0 16px;text-align:center;page-break-inside:avoid;break-inside:avoid;">` +
    `<img src="${img.dataUrl || ''}" alt="${escHtml(img.caption || '')}" style="width:${w}%;max-width:${w}%;height:auto;display:block;margin:0 auto 6px;" />` +
    `<p class="om-figure-caption" style="display:block;width:100%;text-align:center;font-size:11px;font-weight:700;font-style:normal;margin:2px auto 6px;font-family:${OM_FONT_STACK};">Figure – ${n} ${escHtml(img.caption || '')}</p>` +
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
