import { SAFETY_ALERT_DEFS, type SafetyAlertType } from './om-media';

/** Alerts shown in the Section 1.3 legend, in their default order. */
export const SAFETY_LEGEND_DEFAULT_ORDER = ['WARNING', 'CAUTION', 'NOTE', 'DANGER'] as const;
export type SafetyLegendType = (typeof SAFETY_LEGEND_DEFAULT_ORDER)[number];

export type SafetyLegendText = { label?: string; definition?: string };

/**
 * Per-manual changes to the safety legend. Only values that differ from SAFETY_ALERT_DEFS are kept,
 * so a manual with no changes stores nothing and renders exactly as before.
 */
export type SafetyLegendOverrides = {
  items?: Partial<Record<SafetyLegendType, SafetyLegendText>>;
  order?: SafetyLegendType[];
};

export type SafetyLegendRow = { type: SafetyLegendType; label: string; definition: string };

const MAX_LABEL = 60;
const MAX_DEFINITION = 1000;

function isLegendType(t: unknown): t is SafetyLegendType {
  return (SAFETY_LEGEND_DEFAULT_ORDER as readonly unknown[]).includes(t);
}

export function defaultLegendText(type: SafetyLegendType): { label: string; definition: string } {
  const d = SAFETY_ALERT_DEFS[type as SafetyAlertType];
  return { label: d.label, definition: d.definition };
}

function sameOrder(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((x, i) => x === b[i]);
}

/** Clean stored legend overrides; returns undefined when nothing differs from the defaults. */
export function normalizeSafetyLegend(raw: unknown): SafetyLegendOverrides | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const o = raw as Record<string, unknown>;
  const out: SafetyLegendOverrides = {};

  if (o.items && typeof o.items === 'object') {
    const items: Partial<Record<SafetyLegendType, SafetyLegendText>> = {};
    Object.entries(o.items as Record<string, unknown>).forEach(([type, v]) => {
      if (!isLegendType(type) || !v || typeof v !== 'object') return;
      const def = defaultLegendText(type);
      const t = v as Record<string, unknown>;
      const next: SafetyLegendText = {};
      if (typeof t.label === 'string' && t.label !== def.label) next.label = t.label.slice(0, MAX_LABEL);
      if (typeof t.definition === 'string' && t.definition !== def.definition) {
        next.definition = t.definition.slice(0, MAX_DEFINITION);
      }
      if (next.label !== undefined || next.definition !== undefined) items[type] = next;
    });
    if (Object.keys(items).length) out.items = items;
  }

  if (Array.isArray(o.order)) {
    const seen = new Set<SafetyLegendType>();
    o.order.forEach((t) => {
      if (isLegendType(t) && !seen.has(t)) seen.add(t);
    });
    SAFETY_LEGEND_DEFAULT_ORDER.forEach((t) => seen.add(t));
    const order = [...seen];
    if (!sameOrder(order, SAFETY_LEGEND_DEFAULT_ORDER)) out.order = order;
  }

  return out.items || out.order ? out : undefined;
}

/** Legend rows as printed: overrides applied, blank text falls back to the default. */
export function resolveSafetyLegend(raw?: unknown): SafetyLegendRow[] {
  const o = normalizeSafetyLegend(raw);
  const order = o?.order || [...SAFETY_LEGEND_DEFAULT_ORDER];
  return order.map((type) => {
    const def = defaultLegendText(type);
    const t = o?.items?.[type] || {};
    const label = t.label !== undefined && t.label.trim() ? t.label : def.label;
    const definition = t.definition !== undefined && t.definition.trim() ? t.definition : def.definition;
    return { type, label, definition };
  });
}

/** Text shown in the editor for one alert (the stored value while editing, else the default). */
export function legendEditText(raw: unknown, type: SafetyLegendType): { label: string; definition: string } {
  const def = defaultLegendText(type);
  const t = normalizeSafetyLegend(raw)?.items?.[type] || {};
  return { label: t.label ?? def.label, definition: t.definition ?? def.definition };
}

export function setLegendText(
  raw: unknown,
  type: SafetyLegendType,
  field: 'label' | 'definition',
  value: string
): SafetyLegendOverrides | undefined {
  const o = normalizeSafetyLegend(raw) || {};
  const items = { ...(o.items || {}) };
  items[type] = { ...(items[type] || {}), [field]: value };
  return normalizeSafetyLegend({ ...o, items });
}

export function moveLegendItem(
  raw: unknown,
  type: SafetyLegendType,
  dir: -1 | 1
): SafetyLegendOverrides | undefined {
  const o = normalizeSafetyLegend(raw) || {};
  const order = [...(o.order || SAFETY_LEGEND_DEFAULT_ORDER)];
  const i = order.indexOf(type);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= order.length) return normalizeSafetyLegend(o);
  [order[i], order[j]] = [order[j], order[i]];
  return normalizeSafetyLegend({ ...o, order });
}

/** Reset one alert's label and definition to the defaults (its position is kept). */
export function resetLegendItem(raw: unknown, type: SafetyLegendType): SafetyLegendOverrides | undefined {
  const o = normalizeSafetyLegend(raw) || {};
  const items = { ...(o.items || {}) };
  delete items[type];
  return normalizeSafetyLegend({ ...o, items });
}

/**
 * What an inline alert of `type` should print instead of the stock text, or null when the
 * manual's legend leaves that alert as stock (blank values count as stock).
 */
export function legendOverrideFor(
  raw: unknown,
  type: string
): { label?: string; definition?: string } | null {
  if (!isLegendType(type)) return null;
  const t = normalizeSafetyLegend(raw)?.items?.[type];
  if (!t) return null;
  const out: { label?: string; definition?: string } = {};
  if (t.label !== undefined && t.label.trim()) out.label = t.label;
  if (t.definition !== undefined && t.definition.trim()) out.definition = t.definition;
  return out.label !== undefined || out.definition !== undefined ? out : null;
}
