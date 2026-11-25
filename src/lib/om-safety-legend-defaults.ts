/**
 * Default safety-legend labels, definitions and order.
 *
 * Definitions are copied byte-for-byte from evidence/z535-6-definitions.md
 * (sha256 924966434dec59d4b0ca7ab4d0beeece03c032415c70c9002a1c23d5ab136cf1).
 * Canvas, print HTML and the text PDF all read these defaults through
 * resolveSafetyLegend / SAFETY_ALERT_DEFS, which are derived from here.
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
    definition:
      'Indicates a hazardous situation that, if not avoided, will result in death or serious injury. (This signal word is to be limited to the most extreme situations.)',
  },
  {
    type: 'WARNING',
    label: 'WARNING',
    definition: 'Indicates a hazardous situation that, if not avoided, could result in death or serious injury.',
  },
  {
    type: 'CAUTION',
    label: 'CAUTION',
    definition: 'Indicates a hazardous situation that, if not avoided, could result in minor or moderate injury.',
  },
  {
    type: 'NOTE',
    label: 'NOTICE',
    definition: 'Is the preferred signal word to address practices not related to personal injury.',
  },
] as const;

/**
 * Stock definitions from main 08de0f1 (om-media.ts SAFETY_ALERT_DEFS).
 * A stored message or legend definition equal to one of these is treated as
 * stock, the same as the current default, so the new wording prints and the
 * value is not kept as a custom edit. Nothing stored is rewritten on open.
 */
export const LEGACY_STOCK_DEFINITIONS: Record<SafetyLegendType, string> = {
  WARNING:
    'An operation, procedure, practice, or condition which if not strictly observed could result in injury, death, or long-term health hazards to personnel.',
  CAUTION:
    'An operation, procedure, practice, or condition which if not strictly observed could result in minor or moderate injury or damage to equipment.',
  NOTE: 'An operation, procedure or condition which is essential to observe for proper operation of equipment.',
  DANGER: 'Dangerous or energized machine or equipment.',
};

/** Pre-rename default label for type NOTE. Treated as stock, same as NOTICE. */
export const LEGACY_STOCK_LABELS: Partial<Record<SafetyLegendType, string>> = {
  NOTE: 'NOTE',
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

/** True when `value` is the current default or a frozen legacy default for that field. */
export function isStockLegendDefinition(type: SafetyLegendType, value: string): boolean {
  const n = norm(value);
  if (!n) return false;
  if (n === norm(BY_TYPE[type].definition)) return true;
  return n === norm(LEGACY_STOCK_DEFINITIONS[type]);
}

export function isStockLegendLabel(type: SafetyLegendType, value: string): boolean {
  const n = norm(value);
  if (!n) return false;
  if (n === norm(BY_TYPE[type].label)) return true;
  const legacy = LEGACY_STOCK_LABELS[type];
  return legacy !== undefined && n === norm(legacy);
}
