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
    `style="width:${s}px;height:${s}px;max-width:${s}px;max-height:${s}px;display:block;margin:0 auto;" />`
  );
}

/**
 * Div-based 3-column callout (NOT a nested <table>).
 * Chrome print ignores break-inside on tables nested inside the running-header shell;
 * flex/grid divs respect it.
 */
function alertBoxHtml(icon: string, label: string, body: string): string {
  return (
    `<div class="om-safety-alert" style="` +
    `display:grid;grid-template-columns:48px 88px 1fr;` +
    `width:100%;border:1px solid #222;margin:12px 0 14px;` +
    `font-family:${OM_FONT_STACK};font-size:11px;background:#fff;` +
    `page-break-inside:avoid;break-inside:avoid;` +
    `">` +
    `<div class="om-safety-icon" style="` +
    `border-right:1px solid #222;padding:6px 4px;` +
    `display:flex;align-items:center;justify-content:center;` +
    `">${icon}</div>` +
    `<div class="om-safety-label" style="` +
    `border-right:1px solid #222;padding:8px 10px;` +
    `font-weight:700;letter-spacing:0.03em;` +
    `display:flex;align-items:center;` +
    `">${label}</div>` +
    `<div class="om-safety-msg" style="` +
    `padding:8px 10px;display:flex;align-items:center;` +
    `">${body}</div>` +
    `</div>`
  );
}

/**
 * Master legend — always rendered under Section 1.3 Safety Information.
 */
export function renderSafetyLegendHtml(): string {
  let html =
    `<div class="om-safety-legend" style="` +
    `margin:14px 0 18px;font-family:${OM_FONT_STACK};` +
    `page-break-inside:avoid;break-inside:avoid;` +
    `">`;
  SAFETY_ALERT_TYPES.forEach((type) => {
    const d = SAFETY_ALERT_DEFS[type];
    html += alertBoxHtml(iconHtml(type), d.label, esc(d.definition));
  });
  html += `</div>`;
  return html;
}

/** Inline callout used throughout the body when a writer inserts an alert */
export function renderSafetyAlertHtml(alert: SectionSafetyAlert): string {
  const d = SAFETY_ALERT_DEFS[alert.type] || SAFETY_ALERT_DEFS.NOTE;
  const msg = (alert.message || '').trim() || '\u2014';
  return alertBoxHtml(
    iconHtml(alert.type),
    d.label,
    esc(msg).replace(/\n/g, '<br>')
  );
}

export function renderSafetyAlertsHtml(alerts: SectionSafetyAlert[] | undefined): string {
  if (!alerts || !alerts.length) return '';
  return alerts.map(renderSafetyAlertHtml).join('');
}
