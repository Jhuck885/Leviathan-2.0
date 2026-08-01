/** Safety legend + per-section alert callout HTML for O&M documents */

import {
  type SafetyAlertType,
  type SectionSafetyAlert,
  SAFETY_ALERT_DEFS,
  SAFETY_ALERT_TYPES,
  OM_FONT_STACK,
} from './om-media';

function esc(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Simple icon glyphs (no external assets — reliable in html2pdf) */
function iconHtml(type: SafetyAlertType): string {
  const d = SAFETY_ALERT_DEFS[type];
  const common =
    'display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;border-radius:50%;font-weight:700;font-size:14px;line-height:1;';
  if (type === 'WARNING') {
    return `<span style="${common}border-radius:4px;background:${d.iconBg};color:${d.iconColor};clip-path:polygon(50% 0%,100% 100%,0% 100%);width:30px;height:26px;padding-top:6px;font-size:12px;">!</span>`;
  }
  if (type === 'CAUTION') {
    return `<span style="${common}background:${d.iconBg};color:${d.iconColor};">!</span>`;
  }
  if (type === 'NOTE') {
    return `<span style="${common}background:${d.iconBg};color:${d.iconColor};font-style:italic;">i</span>`;
  }
  // DANGER — gear-like mark
  return `<span style="${common}background:${d.iconBg};color:${d.iconColor};font-size:13px;">⚙</span>`;
}

/**
 * Master legend — always rendered under Section 1.3 Safety Information.
 * Matches the official 4-row callout definition table.
 */
export function renderSafetyLegendHtml(): string {
  let html = `<div class="om-safety-legend" style="margin:14px 0 18px;font-family:${OM_FONT_STACK};">`;
  html += `<table style="width:100%;border-collapse:collapse;table-layout:fixed;border:1px solid #222;font-size:11px;">`;
  html += `<colgroup><col style="width:48px;" /><col style="width:88px;" /><col /></colgroup>`;
  html += `<tbody>`;
  SAFETY_ALERT_TYPES.forEach((type) => {
    const d = SAFETY_ALERT_DEFS[type];
    html += `<tr>`;
    html += `<td style="border:1px solid #222;text-align:center;vertical-align:middle;padding:8px 4px;background:#fff;">${iconHtml(type)}</td>`;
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
  const msg = (alert.message || '').trim() || '—';
  let html = `<div class="om-safety-alert" style="margin:12px 0 14px;font-family:${OM_FONT_STACK};">`;
  html += `<table style="width:100%;border-collapse:collapse;table-layout:fixed;border:1px solid #222;font-size:11px;">`;
  html += `<colgroup><col style="width:48px;" /><col style="width:88px;" /><col /></colgroup>`;
  html += `<tbody><tr>`;
  html += `<td style="border:1px solid #222;text-align:center;vertical-align:middle;padding:8px 4px;background:#fff;">${iconHtml(alert.type)}</td>`;
  html += `<td style="border:1px solid #222;text-align:left;vertical-align:middle;padding:8px 10px;font-weight:700;letter-spacing:0.03em;background:#fff;">${d.label}</td>`;
  html += `<td style="border:1px solid #222;text-align:left;vertical-align:middle;padding:8px 10px;background:#fff;">${esc(msg).replace(/\n/g, '<br>')}</td>`;
  html += `</tr></tbody></table></div>`;
  return html;
}

export function renderSafetyAlertsHtml(alerts: SectionSafetyAlert[] | undefined): string {
  if (!alerts || !alerts.length) return '';
  return alerts.map(renderSafetyAlertHtml).join('');
}
