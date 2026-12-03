// @vitest-environment jsdom
/**
 * The safety legend prints the original way for every builder and book type:
 * WARNING, CAUTION, NOTE, DANGER, with the label NOTE (not NOTICE) and the original wording.
 * The change is render-only: opening a saved book never rewrites its stored legend.
 */
import { describe, expect, it } from 'vitest';
import { SAFETY_LEGEND_DEFAULT_ORDER, SAFETY_LEGEND_DEFAULTS } from '@/lib/om-safety-legend-defaults';
import { normalizeSafetyLegend, resolveSafetyLegend } from '@/lib/om-safety-legend';
import { renderSafetyLegendHtml } from '@/lib/om-safety';
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { PRINT_CASES, printBook } from './fixtures/builder-print-cases';

const ORIGINAL = [
  ['WARNING', 'WARNING', 'An operation, procedure, practice, or condition which if not strictly observed could result in injury, death, or long-term health hazards to personnel.'],
  ['CAUTION', 'CAUTION', 'An operation, procedure, practice, or condition which if not strictly observed could result in minor or moderate injury or damage to equipment.'],
  ['NOTE', 'NOTE', 'An operation, procedure or condition which is essential to observe for proper operation of equipment.'],
  ['DANGER', 'DANGER', 'Dangerous or energized machine or equipment.'],
] as const;

const legendRows = (html: string) =>
  [...new DOMParser().parseFromString(html, 'text/html').querySelectorAll('.om-safety-legend > .om-safety-alert')].map((row) => [
    row.getAttribute('data-om-type'),
    row.querySelector('.om-safety-label')!.textContent,
    row.querySelector('.om-safety-msg')!.textContent,
  ]);

describe('original safety legend', () => {
  it('defaults are WARNING, CAUTION, NOTE, DANGER with label NOTE and the original wording', () => {
    expect([...SAFETY_LEGEND_DEFAULT_ORDER]).toEqual(ORIGINAL.map((r) => r[0]));
    expect(SAFETY_LEGEND_DEFAULTS.map((d) => [d.type, d.label, d.definition])).toEqual(ORIGINAL.map((r) => [...r]));
    expect(legendRows(renderSafetyLegendHtml())).toEqual(ORIGINAL.map((r) => [...r]));
    expect(renderSafetyLegendHtml()).not.toContain('NOTICE');
  });

  it('every builder and book type prints that legend, and never the ANSI wording', async () => {
    let printed = 0;
    for (const key of Object.keys(PRINT_CASES)) {
      const html = buildOmDocumentHtml(await printBook(PRINT_CASES[key]));
      if (!html.includes('class="om-safety-legend"')) continue;
      printed++;
      expect(legendRows(html), key).toEqual(ORIGINAL.map((r) => [...r]));
      expect(html, key).not.toContain('Indicates a hazardous situation');
      expect(html, key).not.toContain('Is the preferred signal word');
    }
    expect(printed).toBeGreaterThanOrEqual(13);
  }, 300_000);

  it('opening a saved book does not rewrite its stored legend (render-only)', () => {
    const ansiBook = {
      items: {
        NOTE: { label: 'NOTICE', definition: 'Is the preferred signal word to address practices not related to personal injury.' },
        DANGER: { definition: 'Indicates a hazardous situation that, if not avoided, will result in death or serious injury.' },
      },
      order: ['DANGER', 'WARNING', 'CAUTION', 'NOTE'],
    };
    const before = JSON.stringify(ansiBook);
    expect(normalizeSafetyLegend(ansiBook)).toEqual(ansiBook);
    expect(JSON.stringify(ansiBook)).toBe(before);
    // A stored custom label and wording still print; the stored order is kept but print order is locked.
    const rows = resolveSafetyLegend(ansiBook);
    expect(rows.map((r) => r.type)).toEqual(['WARNING', 'CAUTION', 'NOTE', 'DANGER']);
    expect(rows.find((r) => r.type === 'NOTE')?.label).toBe('NOTICE');
    // A book with no stored legend stores nothing new.
    expect(normalizeSafetyLegend(undefined)).toBeUndefined();
    expect(normalizeSafetyLegend({})).toBeUndefined();
  });
});
