// @vitest-environment jsdom
/**
 * Alerts stored with #241's ANSI wording print the original wording and the
 * NOTE label. Stored data is not rewritten.
 */
import { describe, expect, it } from 'vitest';
import { ANSI_STOCK_DEFINITIONS, SAFETY_LEGEND_DEFAULT_ORDER, safetyLegendDefault } from '@/lib/om-safety-legend-defaults';
import { effectiveAlertText, isStockAlertMessage, renderSafetyAlertHtml } from '@/lib/om-safety';
import { normalizeSafetyLegend } from '@/lib/om-safety-legend';

describe('alerts stored with the #241 ANSI wording print as stock', () => {
  it.each([...SAFETY_LEGEND_DEFAULT_ORDER])(
    '%s: the ANSI definition is treated as stock, prints the original wording and stock label, and is not rewritten',
    (type) => {
      const stored = ANSI_STOCK_DEFINITIONS[type];
      const original = safetyLegendDefault(type);
      expect(isStockAlertMessage(type, stored)).toBe(true);
      const snapshot = stored;
      const eff = effectiveAlertText({ type, message: stored });
      expect(stored).toBe(snapshot);
      expect(eff.message).toBe(original.definition);
      expect(eff.label).toBe(original.label);
      expect(eff.definitionFromLegend).toBe(true);
      const html = renderSafetyAlertHtml({ id: 'a', type, message: stored });
      expect(html).toContain(original.definition);
      expect(html).toContain(`>${original.label}<`);
      expect(html).not.toContain(stored);
      if (type === 'NOTE') {
        expect(eff.label).toBe('NOTE');
        expect(html).not.toContain('NOTICE');
      }
    }
  );

  it('typing the ANSI wording back onto the legend is still a custom edit, and opening does not rewrite it', () => {
    const raw = {
      items: {
        WARNING: { definition: ANSI_STOCK_DEFINITIONS.WARNING },
        NOTE: { label: 'NOTICE', definition: ANSI_STOCK_DEFINITIONS.NOTE },
      },
    };
    const before = JSON.stringify(raw);
    expect(normalizeSafetyLegend(raw)).toEqual(raw);
    expect(JSON.stringify(raw)).toBe(before);
  });
});
