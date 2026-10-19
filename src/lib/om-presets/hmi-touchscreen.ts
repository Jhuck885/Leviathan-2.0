

import { FTX_BRAND_BLUE } from '@/lib/brand-logos';
import type { HmiPlate } from '@/lib/om-media';
import { renderSafetyAlertsHtml } from '@/lib/om-safety';
import { escHtml } from '@/lib/om-rich-text';
import { checkImageSrc, imageSrcAttr, imageUnavailableHtml } from '@/lib/om-image-src';

export const HMI_PRESET_VERSION = '2.1.0-plate-alerts';
export const HMI_SECTION_ID = 's3_5';
export const HMI_SECTION_NUM = '3.5';
export const HMI_SECTION_TITLE = 'HMI Touch Screen Interface';
export const FLOWTRONEX_HMI_BLUE = FTX_BRAND_BLUE; 

export function isFlowtronexFamily(projectType: string): boolean {
  return (projectType || '').toUpperCase() === 'PS';
}

function esc(s: string): string {
  return escHtml(s);
}


export function renderHmiScreenBlock(title: string, description: string, imageSrc: string): string {
  const blue = FLOWTRONEX_HMI_BLUE;
  let html = `<div class="hmi-plate" style="margin:0 0 14px;page-break-inside:avoid;break-inside:avoid;font-family:'Century Gothic',CenturyGothic,sans-serif;">`;

  html += `<div style="background:${blue};color:#fff;font-size:12px;font-weight:700;text-align:center;padding:7px 10px;">${esc(title || 'Untitled')}</div>`;

  html += `<table style="width:100%;border-collapse:collapse;table-layout:fixed;border:1px solid ${blue};border-top:none;">`;
  html += `<colgroup><col style="width:72%;" /><col style="width:28%;" /></colgroup>`;
  html += `<tbody><tr>`;
  html += `<td style="vertical-align:top;padding:0;border-right:1px solid #ddd;background:#111;">`;
  const src = checkImageSrc(imageSrc);
  if (src.ok) {
    html += `<img src="${imageSrcAttr(src.src)}" alt="${esc(title)}" crossorigin="anonymous" style="width:100%;max-width:100%;height:auto;display:block;" onerror="this.style.display='none'" />`;
  } else if (imageSrc) {
    html += imageUnavailableHtml('min-height:80px;');
  } else {
    html += `<div style="min-height:80px;color:#999;font-size:11px;text-align:center;padding:24px 8px;background:#f5f5f5;">No screenshot</div>`;
  }
  html += `</td>`;
  html += `<td style="vertical-align:top;padding:12px 10px;background:#fff;font-size:11px;line-height:1.5;color:#111;">${esc(description).replace(/\n/g, '<br>')}</td>`;
  html += `</tr></tbody></table>`;
  html += `</div>`;
  return html;
}


export function renderHmiPlatesHtml(plates: HmiPlate[] | undefined, safetyLegend?: unknown): string {
  if (!plates || !plates.length) return '';
  let html = '';
  plates.forEach((p) => {
    html += renderHmiScreenBlock(p.title || '', p.description || '', p.dataUrl || '');
    if (p.alerts && p.alerts.length) {
      html += renderSafetyAlertsHtml(p.alerts, undefined, safetyLegend);
    }
  });
  return html;
}
