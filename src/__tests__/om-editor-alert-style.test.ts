// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { SAFETY_ALERT_DEFS, SAFETY_ALERT_TYPES, type SafetyAlertType } from '@/lib/om-media';
import { SAFETY_ICON_DATA } from '@/lib/om-safety-icons';
import { OmSafetyAlertRow } from '@/components/OmSafetyAlertRow';
import { OmCellSafetyAlert } from '@/components/OmCellSafetyAlert';
import { SafetyLegendEditor } from '@/components/SafetyLegendEditor';
import { EDITOR_ALERT_FOCUS_CLASS, SafetyPanelChip, safetySelectPanelStyle } from '@/components/SafetyPanelChip';
import { HmiPlateEditor } from '@/components/HmiPlateEditor';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** Former ANSI panel fills, and the editor's old amber chip wash. None may appear on editor chrome. */
const FORBIDDEN_FILLS = ['#C8102E', '#FF8200', '#FFD100', '#0072CE', '#c8102e', '#ff8200', '#ffd100', '#0072ce', 'bg-amber', 'amber-50', 'bg-yellow', 'yellow-50', 'hover:bg-red-50', 'bg-red-50'];

function cssText(el: Element): string {
  const style = (el as HTMLElement).getAttribute('style') || '';
  const cls = (el as HTMLElement).className || '';
  return `${style} ${cls}`;
}

function treeText(root: ParentNode): string {
  return [root, ...root.querySelectorAll('*')].map((el) => cssText(el as Element)).join('\n');
}

function expectNoFill(root: ParentNode, where: string) {
  const blob = treeText(root).toLowerCase();
  for (const fill of FORBIDDEN_FILLS) {
    expect(blob, `${where} still has ${fill}`).not.toContain(fill.toLowerCase());
  }
}

function expectWhiteBlack(el: HTMLElement, where: string) {
  const style = el.getAttribute('style') || '';
  const cls = el.className || '';
  const blob = `${style} ${cls}`;
  const white =
    /background:\s*(#fff(fff)?|rgb\(\s*255\s*,\s*255\s*,\s*255\s*\))/i.test(style) ||
    /\bbg-white\b/.test(cls);
  const border =
    /border:\s*1px solid\s*(#111|#111111|rgb\(\s*17\s*,\s*17\s*,\s*17\s*\))/i.test(style) ||
    /border-\[#111\]/.test(cls);
  expect(white, `${where} missing white background: ${blob}`).toBe(true);
  expect(border, `${where} missing black border: ${blob}`).toBe(true);
}

describe('editor safety alerts: white box, black border, original icons, no coloured fill', () => {
  let host: HTMLDivElement;
  let root: Root;
  beforeEach(() => {
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  it('SafetyPanelChip uses the original icon and a white box with a black border for every type', async () => {
    for (const type of SAFETY_ALERT_TYPES) {
      await act(async () => {
        root.render(createElement(SafetyPanelChip, { type, label: SAFETY_ALERT_DEFS[type].label }));
      });
      const chip = host.firstElementChild as HTMLElement;
      expectWhiteBlack(chip, `chip ${type}`);
      expectNoFill(host, `chip ${type}`);
      const img = chip.querySelector('img')!;
      expect(img.getAttribute('src'), type).toBe(SAFETY_ICON_DATA[type]);
      expect(img.getAttribute('alt'), type).toBe(type);
      expect(chip.textContent, type).toContain(SAFETY_ALERT_DEFS[type].label);
    }
  });

  it('in-cell, in-section and legend-editor chrome stays white with a black border for every type', async () => {
    for (const type of SAFETY_ALERT_TYPES as SafetyAlertType[]) {
      await act(async () => {
        root.render(
          createElement(
            'div',
            null,
            createElement(OmCellSafetyAlert, {
              type,
              message: 'Typed in a cell',
              onChange: () => {},
              onRemove: () => {},
            }),
            createElement(OmSafetyAlertRow, {
              alert: { id: 'row', type, message: 'Typed in a section' },
              onRemove: () => {},
            })
          )
        );
      });
      expectNoFill(host, `cell+row ${type}`);
      const cell = host.querySelector('[data-om-cell-alert]') as HTMLElement;
      expectWhiteBlack(cell, `in-cell ${type}`);
      const cellImg = cell.querySelector('img')!;
      expect(cellImg.getAttribute('src'), `in-cell icon ${type}`).toBe(SAFETY_ICON_DATA[type]);
      const row = host.querySelector('select[aria-label="Safety alert type"]')!.closest('.border') as HTMLElement;
      expect(row.className).toContain('bg-white');
      expect(row.className).toContain('border-[#111]');
      const rowImg = row.querySelector('img')!;
      expect(rowImg.getAttribute('src'), `row icon ${type}`).toBe(SAFETY_ICON_DATA[type]);
      const selectStyle = safetySelectPanelStyle(type);
      expect(selectStyle.background === 'transparent' || selectStyle.background === '#fff').toBe(true);
      expect(String(selectStyle.color || '')).toMatch(/#111|#000|black/i);
      const areas = [...host.querySelectorAll('textarea')];
      expect(areas.length, type).toBeGreaterThanOrEqual(2);
      for (const area of areas) {
        expect(area.className, `textarea focus ${type}`).toContain(EDITOR_ALERT_FOCUS_CLASS);
        expect(area.className, `textarea fill ${type}`).not.toMatch(/focus:bg-|bg-yellow|bg-amber|outline-none/);
      }
    }

    await act(async () => {
      root.render(createElement(SafetyLegendEditor, { value: undefined, onChange: () => {} }));
    });
    const toggle = host.querySelector('[data-testid="safety-legend-editor"] button') as HTMLButtonElement;
    await act(async () => {
      toggle.click();
    });
    expectNoFill(host, 'legend editor');
    const chips = [...host.querySelectorAll('[data-testid="safety-legend-editor"] img')];
    expect(chips).toHaveLength(4);
    for (const img of chips) {
      const type = img.getAttribute('alt') as SafetyAlertType;
      expect(SAFETY_ICON_DATA[type], type).toBeTruthy();
      expect(img.getAttribute('src')).toBe(SAFETY_ICON_DATA[type]);
      expectWhiteBlack(img.parentElement as HTMLElement, `legend chip ${type}`);
    }
  });

  it('stored alert definitions no longer carry panel fill colours', () => {
    for (const type of SAFETY_ALERT_TYPES) {
      const def = SAFETY_ALERT_DEFS[type];
      expect(def.iconBg, type).toMatch(/^#fff(fff)?$/i);
      expect(def.iconColor, type).toMatch(/^#111111$/i);
      expect(def.border, type).toMatch(/^#111111$/i);
    }
  });

  it('HMI plate alerts have no yellow focus fill or red hover fill, and use the shared focus outline', async () => {
    const plate = {
      id: 'plate-1',
      title: 'Screen',
      description: '',
      dataUrl: '',
      alerts: [{ id: 'al-1', type: 'CAUTION' as const, message: 'Typed on a plate' }],
    };
    await act(async () => {
      root.render(createElement(HmiPlateEditor, { plates: [plate], onChange: () => {} }));
    });
    expectNoFill(host, 'hmi plate alert');
    const area = host.querySelector('textarea[placeholder="Custom safety message…"]') as HTMLTextAreaElement;
    expect(area).toBeTruthy();
    expect(area.className).toContain(EDITOR_ALERT_FOCUS_CLASS);
    expect(area.className).not.toMatch(/focus:bg-|bg-yellow|yellow-50|outline-none/);
    const remove = [...host.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Remove') as HTMLButtonElement;
    expect(remove).toBeTruthy();
    expect(remove.className).not.toMatch(/hover:bg-red-50|bg-red-50/);
    expect(remove.className).toContain('hover:underline');
    expect(remove.className).toContain('text-red-700');
  });
});
