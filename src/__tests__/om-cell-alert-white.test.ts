// @vitest-environment jsdom
/**
 * In-cell callouts for WARNING, CAUTION, NOTE and DANGER print as white
 * three-column boxes (icon, label, text) with a black border, matching the
 * legend. No coloured panel fills. CHECK, DONT and ATTENTION stay hanging.
 */
import { describe, expect, it } from 'vitest';
import { SAFETY_ALERT_DEFS, type SafetyAlertType, serializeCellAlert } from '@/lib/om-media';
import { SAFETY_ICON_DATA } from '@/lib/om-safety-icons';
import { SAFETY_LEGEND_DEFAULT_ORDER } from '@/lib/om-safety-legend-defaults';
import { renderSafetyAlertHtml } from '@/lib/om-safety';
import { renderSectionTableHtml } from '@/lib/om-preview-media';
import type { SectionTable } from '@/lib/om-media';

const PANEL = ['#C8102E', '#FF8200', '#FFD100', '#0072CE'] as const;

const parse = (html: string) => {
  const d = document.createElement('div');
  d.innerHTML = html;
  return d;
};

function expectWhiteCallout(box: Element, type: SafetyAlertType, label: string, text: string) {
  expect(box.classList.contains('om-safety-alert--bare')).toBe(true);
  expect(box.getAttribute('data-om-type')).toBe(type);
  const style = box.getAttribute('style') || '';
  expect(style).toContain('background:#fff');
  expect(style).toMatch(/border:\s*1px solid #111/);
  expect(style).toContain(`grid-template-columns:48px`);
  expect(box.querySelector('.om-safety-chip')).toBeNull();
  const img = box.querySelector('.om-safety-icon img');
  expect(img?.getAttribute('src')).toBe(SAFETY_ICON_DATA[type]);
  expect(img?.getAttribute('alt')).toBe(type);
  expect(box.querySelector('.om-safety-label')!.textContent).toBe(label);
  expect(box.querySelector('.om-safety-msg')!.textContent).toContain(text);
  const html = (box as HTMLElement).outerHTML;
  for (const color of PANEL) expect(html).not.toContain(color);
}

describe('in-cell callouts are white three-column boxes', () => {
  it.each([...SAFETY_LEGEND_DEFAULT_ORDER])(
    '%s: icon, stock label, then text, on white with a black border',
    (type) => {
      const message = 'Stay clear of moving parts.';
      const html = renderSafetyAlertHtml({ id: 'c', type, message }, '#00468B', undefined, { bare: true });
      const box = parse(html).querySelector('.om-safety-alert')!;
      expectWhiteCallout(box, type, SAFETY_ALERT_DEFS[type].label, message);
    }
  );

  it('a table cell prints each of the four callouts that way, with the label NOTE (not NOTICE)', () => {
    const row = SAFETY_LEGEND_DEFAULT_ORDER.map((type) =>
      serializeCellAlert(type, `${type} in the cell.`)
    );
    const tbl: SectionTable = {
      id: 't1',
      title: '',
      headers: ['W', 'C', 'N', 'D'],
      rows: [row],
      variant: 'info',
    };
    const html = renderSectionTableHtml(tbl, '#00468B');
    expect(html).not.toContain('NOTICE');
    expect(html).not.toContain('om-safety-chip');
    for (const color of PANEL) expect(html).not.toContain(color);
    const boxes = [...parse(html).querySelectorAll('td .om-safety-alert')];
    expect(boxes).toHaveLength(4);
    boxes.forEach((box, i) => {
      const type = SAFETY_LEGEND_DEFAULT_ORDER[i];
      expectWhiteCallout(box, type, SAFETY_ALERT_DEFS[type].label, `${type} in the cell.`);
    });
    expect(boxes.map((b) => b.querySelector('.om-safety-label')!.textContent)).toEqual([
      'WARNING',
      'CAUTION',
      'NOTE',
      'DANGER',
    ]);
  });

  it('CHECK, DONT and ATTENTION in a cell stay hanging, with no panel fill', () => {
    for (const type of ['CHECK', 'DONT', 'ATTENTION'] as const) {
      const html = renderSafetyAlertHtml({ id: 'c', type, message: 'Mark this.' }, '#00468B', undefined, {
        bare: true,
      });
      const box = parse(html).querySelector('.om-safety-alert')!;
      expect(box.classList.contains('om-safety-alert--bare')).toBe(true);
      expect(box.getAttribute('style')).toMatch(/border:\s*none\s*!important/);
      expect(box.querySelector('.om-safety-chip')).toBeNull();
      expect(box.querySelector('.om-safety-label')!.textContent).toBe(`${SAFETY_ALERT_DEFS[type].label}:`);
      for (const color of PANEL) expect(html).not.toContain(color);
    }
  });
});
