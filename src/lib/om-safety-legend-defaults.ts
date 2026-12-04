/**
 * Default safety-legend labels, definitions and order: the original legend.
 * Printed order is DANGER, WARNING, CAUTION, NOTE (VERT 2026-12-04: DANGER at the top), and the NOTE
 * row is labelled NOTE. Every book prints this order, including books saved before it changed: the
 * order is applied when the legend renders, and no stored legend text or definition is rewritten.
 * Definitions are VERT's table of 2026-12-04 (his NOTICE row is the NOTE row; label and type key stay
 * NOTE). Colors, icons and labels are unchanged. The previous default definitions are
 * LEGACY_STOCK_DEFINITIONS below: an alert message still holding one of them is stock and prints these
 * new definitions; anything a writer typed prints exactly as saved.
 * Canvas, print HTML and the text PDF all read these defaults through
 * resolveSafetyLegend / SAFETY_ALERT_DEFS, which are derived from here.
 * Nothing stored in a book depends on these values: only text a writer typed is stored.
 */

/** The four legend levels, in locked print order. Type keys stay as stored (NOTE is not renamed). */
export const SAFETY_LEGEND_DEFAULT_ORDER = ['DANGER', 'WARNING', 'CAUTION', 'NOTE'] as const;
export type SafetyLegendType = (typeof SAFETY_LEGEND_DEFAULT_ORDER)[number];

export type SafetyLegendDefault = {
  type: SafetyLegendType;
  label: string;
  definition: string;
};

export const SAFETY_LEGEND_DEFAULTS: readonly SafetyLegendDefault[] = [
  {
    type: 'DANGER',
    label: 'DANGER',
    definition: 'Hazardous situation that will result in death or serious injury if not avoided.',
  },
  {
    type: 'WARNING',
    label: 'WARNING',
    definition:
      'Hazardous situation that could result in death or serious injury if not avoided.',
  },
  {
    type: 'CAUTION',
    label: 'CAUTION',
    definition:
      'Hazardous situation that could result in minor or moderate injury if not avoided.',
  },
  {
    type: 'NOTE',
    label: 'NOTE',
    definition: 'Addresses practices not related to physical injury (e.g., property or equipment damage).',
  },
] as const;

/**
 * Stock definitions from main 08de0f1 (om-media.ts SAFETY_ALERT_DEFS). These are the original
 * wording and equal the current defaults.
 * Used only when matching stored *alert messages* (isStockAlertMessage).
 * A message equal to one of these is treated as stock, so it follows the legend. Legend label and definition overrides are never matched against
 * these; a writer can type them back and they persist. Nothing stored is
 * rewritten on open.
 */
export const LEGACY_STOCK_DEFINITIONS: Record<SafetyLegendType, string> = {
  WARNING:
    'An operation, procedure, practice, or condition which if not strictly observed could result in injury, death, or long-term health hazards to personnel.',
  CAUTION:
    'An operation, procedure, practice, or condition which if not strictly observed could result in minor or moderate injury or damage to equipment.',
  NOTE: 'An operation, procedure or condition which is essential to observe for proper operation of equipment.',
  DANGER: 'Dangerous or energized machine or equipment.',
};

/**
 * ANSI Z535.6 wording #241 stored on alerts added while that wording was the default.
 * Used only when matching stored *alert messages* (isStockAlertMessage), so those
 * alerts print the original wording and the NOTE label. Nothing stored is rewritten.
 */
export const ANSI_STOCK_DEFINITIONS: Record<SafetyLegendType, string> = {
  DANGER:
    'Indicates a hazardous situation that, if not avoided, will result in death or serious injury. (This signal word is to be limited to the most extreme situations.)',
  WARNING: 'Indicates a hazardous situation that, if not avoided, could result in death or serious injury.',
  CAUTION: 'Indicates a hazardous situation that, if not avoided, could result in minor or moderate injury.',
  NOTE: 'Is the preferred signal word to address practices not related to personal injury.',
};
const BY_TYPE: Record<SafetyLegendType, SafetyLegendDefault> = Object.fromEntries(
  SAFETY_LEGEND_DEFAULTS.map((d) => [d.type, d])
) as Record<SafetyLegendType, SafetyLegendDefault>;

export function isSafetyLegendType(t: unknown): t is SafetyLegendType {
  return (SAFETY_LEGEND_DEFAULT_ORDER as readonly unknown[]).includes(t);
}

export function safetyLegendDefault(type: SafetyLegendType): SafetyLegendDefault {
  return BY_TYPE[type];
}

export function safetyLegendDefaultLabel(type: SafetyLegendType): string {
  return BY_TYPE[type].label;
}

function norm(s: string): string {
  return String(s || '').replace(/\r\n|\r/g, '\n').trim();
}

/** True when `value` is the current default definition (legacy text is not stock here). */
export function isStockLegendDefinition(type: SafetyLegendType, value: string): boolean {
  const n = norm(value);
  if (!n) return false;
  return n === norm(BY_TYPE[type].definition);
}

/** True when `value` is the current default label (legacy 'NOTE' is not stock here). */
export function isStockLegendLabel(type: SafetyLegendType, value: string): boolean {
  const n = norm(value);
  if (!n) return false;
  return n === norm(BY_TYPE[type].label);
}
