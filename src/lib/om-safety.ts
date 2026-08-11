/** Safety legend + per-section alert callout HTML for O&M documents */

import {
  type SafetyAlertType,
  type SectionSafetyAlert,
  SAFETY_ALERT_DEFS,
  SAFETY_ALERT_TYPES,
  OM_FONT_STACK,
} from './om-media';
import { SAFETY_ICON_DATA, SAFETY_ICON_SIZE_PX } from './om-safety-icons';

function esc(s: string): string {
  return s
    .replace(/&/g, '\u0026amp;')
    .replace(/</g, '\u0026lt;')
    .replace(/>/g, '\u0026gt;')
    .replace(/"/g, '\u0026quot;');
}

function iconHtml(type: SafetyAlertType): string {
  const src = SAFETY_ICON_DATA[type];
  const s = SAFETY_ICON_SIZE_PX;
  return (
    `<img src="${src}" alt="${type}" width="${s}" height="${s}" ` +
    `style="width:${s}px;height:${s}px;max-width:${s}px;max-height:${s}px;display:inline-block;vertical-align:middle;" />`
  );
}

/** Keep the whole alert box on one page (never split under the header). */
const AVOID_BREAK =
  'page-break-inside:avoid;break-inside:avoid;-webkit-column-break-inside:avoid;';

/**
 * Master legend — always rendered under Section 1.3 Safety Information.
 */
export function renderSafetyLegendHtml(): string {
  let html = `<div class="om-safety-legend" style="margin:14px 0 18px;font-family:${OM_FONT_STACK};${AVOID_BREAK}">`;
  html += `<table style="width:100%;border-collapse:collapse;table-layout:fixed;border:1px solid #222;font-size:11px;${AVOID_BREAK}">`;
  html += `<colgroup><col style="width:48px;" /><col style="width:88px;" /><col /></colgroup>`;
  html += `<tbody>`;
  SAFETY_ALERT_TYPES.forEach((type) => {
    const d = SAFETY_ALERT_DEFS[type];
    html += `<tr style="${AVOID_BREAK}">`;
    html += `<td style="border:1px solid #222;text-align:center;vertical-align:middle;padding:6px 4px;background:#fff;">${iconHtml(type)}</td>`;
    html += `<td style="border:1px solid #222;text-align:left;vertical-align:middle;padding:8px 10px;font-weight:700;letter-spacing:0.03em;background:#fff;">${d.label}</td>`;
    html += `<td style="border:1px solid #222;text-align:left;vertical-align:middle;padding:8px 10px;background:#fff;">${esc(d.definition)}</td>`;
    html += `</tr>`;
  });
  html += `</tbody></table></div>`;
  return html;
}

/** Inline callout used throughout the body when a writer inserts an alert */
export function renderSafetyAlertHtml(alert: SectionSafetyAlert): string {
  const d = SAFETY_ALERT_DEFS[alert.type] || SAFETY_ALERT_DEFS.NOTE;
  const msg = (alert.message || '').trim() || '\u2014';
  let html = `<div class="om-safety-alert" style="margin:12px 0 14px;font-family:${OM_FONT_STACK};${AVOID_BREAK}">`;
  html += `<table style="width:100%;border-collapse:collapse;table-layout:fixed;border:1px solid #222;font-size:11px;${AVOID_BREAK}">`;
  html += `<colgroup><col style="width:48px;" /><col style="width:88px;" /><col /></colgroup>`;
  html += `<tbody><tr style="${AVOID_BREAK}">`;
  html += `<td style="border:1px solid #222;text-align:center;vertical-align:middle;padding:6px 4px;background:#fff;">${iconHtml(alert.type)}</td>`;
  html += `<td style="border:1px solid #222;text-align:left;vertical-align:middle;padding:8px 10px;font-weight:700;letter-spacing:0.03em;background:#fff;">${d.label}</td>`;
  html += `<td style="border:1px solid #222;text-align:left;vertical-align:middle;padding:8px 10px;background:#fff;">${esc(msg).replace(/\n/g, '<br>')}</td>`;
  html += `</tr></tbody></table></div>`;
  return html;
}

export function renderSafetyAlertsHtml(alerts: SectionSafetyAlert[] | undefined): string {
  if (!alerts || !alerts.length) return '';
  return alerts.map(renderSafetyAlertHtml).join('');
}
