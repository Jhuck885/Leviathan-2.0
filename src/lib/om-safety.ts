

import {
  type SafetyAlertType,
  type SectionSafetyAlert,
  SAFETY_ALERT_DEFS,
  OM_FONT_STACK,
} from './om-media';
import { SAFETY_ICON_DATA, SAFETY_ICON_SIZE_PX } from './om-safety-icons';
import { escHtml, formatRichText } from './om-rich-text';
import { legendOverrideFor, resolveSafetyLegend } from './om-safety-legend';

const LINE = '#111';


export function normalizeSafetyAlertMessage(raw: string): string {
  let s = String(raw || '').replace(/\r\n|\r/g, '\n');
  s = s.replace(
    /[ \t]*([\u2022\u25cf\u25e6\u25cb\u25aa\u25a0])[ \t]*/gi,
    (_match, mark: string, offset: number, full: string) => {
      const lead = mark + ' ';
      if (offset === 0 || full[offset - 1] === '\n') return lead;
      return '\n' + lead;
    }
  );
  s = s.replace(/\n{3,}/g, '\n\n').replace(/[ \t]+$/gm, '').replace(/^\n+/, '').replace(/\n+$/, '');
  return s;
}

function iconHtml(type: SafetyAlertType): string {
  const src = SAFETY_ICON_DATA[type];
  const s = SAFETY_ICON_SIZE_PX;
  return (
    `<img src="${src}" alt="${type}" width="${s}" height="${s}" ` +
    `style="width:${s}px;height:${s}px;max-width:${s}px;max-height:${s}px;display:block;margin:0 auto;" />`
  );
}

function alertBoxHtml(icon: string, label: string, bodyHtml: string): string {
  return (
    `<div class="om-safety-alert" style="` +
    `display:grid;grid-template-columns:48px 158px 1fr;` +
    `width:calc(100% - 2px);max-width:calc(100% - 2px);box-sizing:border-box;` +
    `border:1px solid ${LINE};margin:12px 0 14px;` +
    `font-family:${OM_FONT_STACK};font-size:11px;background:#fff;` +
    `page-break-inside:avoid;break-inside:avoid;` +
    `">` +
    `<div class="om-safety-icon" style="` +
    `border-right:1px solid ${LINE};padding:6px 4px;` +
    `display:flex;align-items:center;justify-content:center;` +
    `">${icon}</div>` +
    `<div class="om-safety-label" style="` +
    `border-right:1px solid ${LINE};padding:8px 10px;` +
    `font-weight:700;letter-spacing:0.03em;` +
    `display:flex;align-items:center;` +
    `">${label}</div>` +
    `<div class="om-safety-msg" style="` +
    `padding:8px 10px;display:block;` +
    `">${bodyHtml}</div>` +
    `</div>`
  );
}


/**
 * Section 1.3 legend. `legend` is the manual's stored overrides (sectionOverrides.safetyLegend);
 * without overrides the output is the stock legend. Icons always come from the alert type.
 */
export function renderSafetyLegendHtml(legend?: unknown): string {
  let html =
    `<div class="om-safety-legend" style="` +
    `margin:14px 0 18px;font-family:${OM_FONT_STACK};` +
    `page-break-inside:avoid;break-inside:avoid;` +
    `">`;
  resolveSafetyLegend(legend).forEach((row) => {
    const definition = escHtml(row.definition).replace(/\r\n|\r|\n/g, '<br>');
    html += alertBoxHtml(iconHtml(row.type), escHtml(row.label), definition);
  });
  html += `</div>`;
  return html;
}

/**
 * One inline alert box. With the manual's legend overrides, the box uses the legend's label for its
 * type, and a message that is still the stock definition prints the legend's definition instead.
 * Messages the writer typed are kept. Without overrides the output is unchanged.
 */
export function renderSafetyAlertHtml(
  alert: SectionSafetyAlert,
  linkColor = '#00468B',
  legend?: unknown
): string {
  const d = SAFETY_ALERT_DEFS[alert.type] || SAFETY_ALERT_DEFS.NOTE;
  let msg = normalizeSafetyAlertMessage(alert.message || '') || '\u2014';
  const over = legendOverrideFor(legend, alert.type);
  if (over?.definition !== undefined && msg === normalizeSafetyAlertMessage(d.definition)) {
    msg = over.definition;
  }
  return alertBoxHtml(
    iconHtml(alert.type),
    over?.label !== undefined ? escHtml(over.label) : d.label,
    formatRichText(msg, { linkColor })
  );
}

export function renderSafetyAlertsHtml(
  alerts: SectionSafetyAlert[] | undefined,
  linkColor = '#00468B',
  legend?: unknown
): string {
  if (!alerts || !alerts.length) return '';
  return alerts.map((a) => renderSafetyAlertHtml(a, linkColor, legend)).join('');
}
