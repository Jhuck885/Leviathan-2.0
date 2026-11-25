

import {
  type SafetyAlertType,
  type SectionSafetyAlert,
  SAFETY_ALERT_DEFS,
  SAFETY_ALERT_TYPES,
  OM_FONT_STACK,
} from './om-media';
import { bodyFontSizeCss } from './om-body-typo';
import { SAFETY_ICON_DATA, SAFETY_ICON_SIZE_PX } from './om-safety-icons';
import { escHtml, formatInlineMarks, formatRichText } from './om-rich-text';
import { legendOverrideFor, resolveSafetyLegend } from './om-safety-legend';
import { isSafetyLegendType, isStockLegendDefinition, LEGACY_STOCK_DEFINITIONS } from './om-safety-legend-defaults';
import {
  SAFETY_ALERT_SYMBOL_PX,
  isZ535Level,
  z535Panel,
  z535PanelCellCss,
} from './om-safety-style';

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

/**
 * A stored alert type as one of the known types. Anything else (a made-up value, or a key such as
 * `__proto__` or `constructor` that an object lookup would resolve) is treated as NOTE.
 */
export function safeAlertType(raw: unknown): SafetyAlertType {
  return (SAFETY_ALERT_TYPES as readonly unknown[]).includes(raw) ? (raw as SafetyAlertType) : 'NOTE';
}

function iconHtml(type: SafetyAlertType): string {
  const src = SAFETY_ICON_DATA[type];
  if (!src) return '';
  const z535 = isZ535Level(type);
  const w = z535 ? SAFETY_ALERT_SYMBOL_PX.width : SAFETY_ICON_SIZE_PX;
  const h = z535 ? SAFETY_ALERT_SYMBOL_PX.height : SAFETY_ICON_SIZE_PX;
  const alt = z535 ? 'Safety alert symbol' : type;
  return (
    `<img src="${escHtml(src)}" alt="${escHtml(alt)}" width="${w}" height="${h}" ` +
    `style="width:${w}px;height:${h}px;max-width:${w}px;max-height:${h}px;display:block;margin:0 auto;" />`
  );
}

/**
 * Width of the alert label column (WARNING, CAUTION, NOTICE, DANGER), the same for every type: the longest
 * stock label (WARNING, about 55-63 px in bold 11 px Century Gothic or its fallbacks) plus its 10 px side padding,
 * with room for the type picker's arrow on the canvas. The icon column stays 48 px; the definition takes the rest.
 * A longer custom legend label (up to 60 characters) wraps inside this column (overflow-wrap:anywhere on the label cell).
 */
export const SAFETY_LABEL_COL_PX = 96;

/**
 * Bare (in-cell) alert icon height as a multiple of the alert's font-size.
 * ~one text line: sits beside line 1 only, not spanning a 2-line body.
 * Section alerts keep SAFETY_ICON_SIZE_PX / SAFETY_ALERT_SYMBOL_PX.
 */
export const BARE_ALERT_ICON_EM = 1.2;

export type AlertBoxOptions = {
  /**
   * In-cell alerts only: compact chip (Z535) or hanging icon (CHECK / DONT / ATTENTION).
   * Section alerts and the legend omit this.
   */
  bare?: boolean;
  type?: SafetyAlertType;
};

function panelAttrs(type: SafetyAlertType | undefined): string {
  if (!type) return '';
  const p = z535Panel(type);
  if (!p) return '';
  return (
    ` data-om-panel="${p.bg}" data-om-ink="${p.fg}"` +
    (p.italic ? ' data-om-italic="1"' : '')
  );
}

function alertBoxHtml(icon: string, label: string, bodyHtml: string, opts?: AlertBoxOptions): string {
  const type = opts?.type ? safeAlertType(opts.type) : undefined;
  const panel = type ? z535Panel(type) : null;

  if (opts?.bare) {
    if (panel && type) {
      const chipCss = z535PanelCellCss(
        type,
        'display:inline-flex;align-items:center;gap:4px;padding:1px 4px;height:1.2em;line-height:1.2em;flex-shrink:0;box-sizing:border-box;border:none !important;'
      );
      const em = BARE_ALERT_ICON_EM;
      const chipIcon = icon
        ? icon
            .replace(/\s*width="\d+"/, '')
            .replace(/\s*height="\d+"/, '')
            .replace(
              /style="[^"]*"/,
              `style="height:${em}em;width:auto;max-height:${em}em;display:block;flex-shrink:0;"`
            )
        : '';
      return (
        `<div class="om-safety-alert om-safety-alert--bare" data-om-type="${type}" style="` +
        `display:flex;align-items:flex-start !important;gap:6px;` +
        `width:auto;max-width:100%;box-sizing:border-box;` +
        `border:none !important;margin:6px 0 8px;padding:0;` +
        `font-family:${OM_FONT_STACK};font-size:${bodyFontSizeCss()};background:transparent;` +
        `page-break-inside:auto !important;break-inside:auto !important;` +
        `">` +
        `<span class="om-safety-chip om-safety-label"${panelAttrs(type)} style="${chipCss}">` +
        (chipIcon ? `<span class="om-safety-icon" style="display:flex;align-items:center;padding:0;border:none !important;line-height:0;">${chipIcon}</span>` : '') +
        `<strong style="font-weight:700;letter-spacing:0.03em;${panel.italic ? 'font-style:italic;' : ''}">${label}</strong>` +
        `</span>` +
        `<span class="om-safety-msg" style="flex:1;min-width:0;padding:0;border:none !important;margin:0;line-height:1.35;">${bodyHtml}</span>` +
        `</div>`
      );
    }
    const em = BARE_ALERT_ICON_EM;
    const bareIcon = icon
      .replace(/\s*width="\d+"/, '')
      .replace(/\s*height="\d+"/, '')
      .replace(
        /style="[^"]*"/,
        `style="height:${em}em;width:auto;max-height:${em}em;display:block;flex-shrink:0;"`
      );
    return (
      `<div class="om-safety-alert om-safety-alert--bare" style="` +
      `display:flex;align-items:flex-start !important;gap:6px;` +
      `width:auto;max-width:100%;box-sizing:border-box;` +
      `border:none !important;margin:6px 0 8px;padding:0;` +
      `font-family:${OM_FONT_STACK};font-size:${bodyFontSizeCss()};background:transparent;` +
      `page-break-inside:auto !important;break-inside:auto !important;` +
      `">` +
      `<div class="om-safety-icon" style="padding:0;border:none !important;flex-shrink:0;align-self:flex-start;line-height:0;">${bareIcon}</div>` +
      `<div class="om-safety-text" style="` +
      `flex:1;min-width:0;padding:0;border:none !important;margin:0;line-height:1.35;` +
      `">` +
      `<strong class="om-safety-label" style="font-weight:700;letter-spacing:0.03em;">${label}:</strong>` +
      ` <span class="om-safety-msg">${bodyHtml}</span>` +
      `</div>` +
      `</div>`
    );
  }

  if (panel && type) {
    const cell = z535PanelCellCss(type, '');
    return (
      `<div class="om-safety-alert" data-om-type="${type}" style="` +
      `display:grid;grid-template-columns:48px ${SAFETY_LABEL_COL_PX}px 1fr;` +
      `width:calc(100% - 2px);max-width:calc(100% - 2px);box-sizing:border-box;` +
      `border:1px solid ${LINE};margin:12px 0 14px;` +
      `font-family:${OM_FONT_STACK};font-size:${bodyFontSizeCss()};background:#fff;` +
      `page-break-inside:avoid;break-inside:avoid;` +
      `">` +
      `<div class="om-safety-icon"${panelAttrs(type)} style="` +
      `${cell}padding:6px 4px;display:flex;align-items:center;justify-content:center;border:none;` +
      `">${icon}</div>` +
      `<div class="om-safety-label"${panelAttrs(type)} style="` +
      `${cell}padding:8px 10px 8px 2px;border-right:1px solid ${LINE};` +
      `overflow-wrap:anywhere;display:flex;align-items:center;` +
      `">${label}</div>` +
      `<div class="om-safety-msg" style="` +
      `padding:8px 10px;display:block;` +
      `">${bodyHtml}</div>` +
      `</div>`
    );
  }

  // CHECK / DONT / ATTENTION keep the pre-Z535 boxed markup (no data-om-type).
  return (
    `<div class="om-safety-alert" style="` +
    `display:grid;grid-template-columns:48px ${SAFETY_LABEL_COL_PX}px 1fr;` +
    `width:calc(100% - 2px);max-width:calc(100% - 2px);box-sizing:border-box;` +
    `border:1px solid ${LINE};margin:12px 0 14px;` +
    `font-family:${OM_FONT_STACK};font-size:${bodyFontSizeCss()};background:#fff;` +
    `page-break-inside:avoid;break-inside:avoid;` +
    `">` +
    `<div class="om-safety-icon" style="` +
    `border-right:1px solid ${LINE};padding:6px 4px;` +
    `display:flex;align-items:center;justify-content:center;` +
    `">${icon}</div>` +
    `<div class="om-safety-label" style="` +
    `border-right:1px solid ${LINE};padding:8px 10px;` +
    `font-weight:700;letter-spacing:0.03em;overflow-wrap:anywhere;` +
    `display:flex;align-items:center;` +
    `">${label}</div>` +
    `<div class="om-safety-msg" style="` +
    `padding:8px 10px;display:block;` +
    `">${bodyHtml}</div>` +
    `</div>`
  );
}


/** A legend-supplied definition prints as plain text: escaped, line breaks kept. */
export function legendDefinitionHtml(definition: string): string {
  return escHtml(normalizeSafetyAlertMessage(definition)).replace(/\r\n|\r|\n/g, '<br>');
}

/**
 * True when the template already prints the safety legend for this section: templates with a
 * 1.3 parent heading print it under 1.3 (om-document-html.ts), so a section legend at 1.3 or
 * below would print it twice. `sectionNum` is the template number for stock sections and the
 * shown number for custom ones.
 */
export function templatePrintsLegendAt(
  sectionNum: string | undefined,
  parentHeadings: Record<string, string> | undefined
): boolean {
  if (!parentHeadings || !parentHeadings['1.3']) return false;
  const num = String(sectionNum || '').trim();
  return num === '1.3' || num.startsWith('1.3.');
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
    html += alertBoxHtml(iconHtml(row.type), escHtml(row.label), legendDefinitionHtml(row.definition), {
      type: row.type,
    });
  });
  html += `</div>`;
  return html;
}

export type EffectiveAlertText = {
  /** Label the box prints (plain text). */
  label: string;
  /** Message the box prints. */
  message: string;
  /** True when the label comes from the manual's legend rather than the stock label. */
  labelFromLegend: boolean;
  /** True when the message is the legend's definition (the stored message is the stock definition). */
  definitionFromLegend: boolean;
};

export function isStockAlertMessage(type: SafetyAlertType, stored: string): boolean {
  // Only the four Z535 legend types follow the legend. An empty message is not stock.
  if (!isSafetyLegendType(type)) return false;
  const n = normalizeSafetyAlertMessage(stored || '');
  if (!n) return false;
  if (n === normalizeSafetyAlertMessage(SAFETY_ALERT_DEFS[type].definition)) return true;
  if (isStockLegendDefinition(type, n)) return true;
  return n === normalizeSafetyAlertMessage(LEGACY_STOCK_DEFINITIONS[type]);
}

/**
 * What an alert box shows for the manual's legend. The label follows the legend for its type; a stored
 * message on a Z535 type that is still the stock definition (current or a frozen legacy default) follows
 * the legend's definition. An empty message stays blank (prints "—"). CHECK, DONT and ATTENTION never
 * follow the legend. A typed message is kept. Nothing stored is changed.
 */
export function effectiveAlertText(
  alert: Pick<SectionSafetyAlert, 'type' | 'message'>,
  legend?: unknown
): EffectiveAlertText {
  const typ = safeAlertType(alert.type);
  const d = SAFETY_ALERT_DEFS[typ];
  const stored = normalizeSafetyAlertMessage(alert.message || '');
  const over = legendOverrideFor(legend, typ);
  const stock = isStockAlertMessage(typ, stored);
  const label = over?.label !== undefined ? over.label : d.label;
  const message = stock
    ? normalizeSafetyAlertMessage(over?.definition !== undefined ? over.definition : d.definition)
    : stored;
  return {
    label,
    message,
    labelFromLegend: over?.label !== undefined,
    definitionFromLegend: stock,
  };
}

/** Note under an alert editor whose text comes from the legend; `labelOnly` when only the label does. */
export function followsLegendHintText(labelOnly: boolean): string {
  return labelOnly ? 'Label follows the safety legend' : 'Follows the safety legend';
}

/** Label shown for an alert type in pickers and the print (legend label when the manual changed it). */
export function effectiveAlertLabel(type: SafetyAlertType, legend?: unknown): string {
  return effectiveAlertText({ type, message: '' }, legend).label;
}

/**
 * One inline alert box. With the manual's legend overrides, the box uses the legend's label for its
 * type, and a message that is still the stock definition prints the legend's definition as plain text
 * (the same rendering as the 1.3 legend). Messages the writer typed keep the rich-text rendering.
 * Without overrides the output is the current stock text.
 */
export function renderSafetyAlertHtml(
  alert: SectionSafetyAlert,
  linkColor = '#00468B',
  legend?: unknown,
  opts?: AlertBoxOptions
): string {
  const typ = safeAlertType(alert.type);
  const eff = effectiveAlertText(alert, legend);
  const body = eff.definitionFromLegend
    ? legendDefinitionHtml(eff.message)
    : opts?.bare && !/\r|\n/.test(eff.message || '')
      ? formatInlineMarks(eff.message || '\u2014')
      : formatRichText(eff.message || '\u2014', { linkColor });
  return alertBoxHtml(iconHtml(typ), escHtml(eff.label), body, { ...opts, type: typ });
}

export function renderSafetyAlertsHtml(
  alerts: SectionSafetyAlert[] | undefined,
  linkColor = '#00468B',
  legend?: unknown
): string {
  if (!alerts || !alerts.length) return '';
  return alerts.map((a) => renderSafetyAlertHtml(a, linkColor, legend)).join('');
}
