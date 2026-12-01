// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { renderSafetyAlertHtml, renderSafetyLegendHtml } from '@/lib/om-safety';
import { SAFETY_ALERT_DEFS, SAFETY_ALERT_TYPES, type SafetyAlertType } from '@/lib/om-media';
import { OmSafetyAlertRow } from '@/components/OmSafetyAlertRow';
import { HmiPlateEditor } from '@/components/HmiPlateEditor';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const LABEL_COL = '48px 96px 1fr';
const parse = (html: string) => {
  const d = document.createElement('div');
  d.innerHTML = html;
  return d;
};

describe('alert label column in print and preview', () => {
  it('every inline alert type uses the same narrow label column; label and text are unchanged', () => {
    for (const type of SAFETY_ALERT_TYPES as readonly SafetyAlertType[]) {
      const html = renderSafetyAlertHtml({ id: 'a', type, message: 'Typed text' });
      expect(html).toContain(`grid-template-columns:${LABEL_COL};`);
      const box = parse(html).querySelector('.om-safety-alert')!;
      expect(box.querySelector('.om-safety-label')!.textContent).toBe(SAFETY_ALERT_DEFS[type].label);
      expect(box.querySelector('.om-safety-msg')!.textContent).toBe('Typed text');
    }
  });

  it('the legend rows use the same label column, with the stock labels and definitions', () => {
    const d = parse(renderSafetyLegendHtml(undefined));
    const rows = [...d.querySelectorAll('.om-safety-alert')];
    expect(rows).toHaveLength(4);
    rows.forEach((r) => expect(r.getAttribute('style')).toContain(`grid-template-columns:${LABEL_COL};`));
    expect(rows.map((r) => r.querySelector('.om-safety-label')!.textContent)).toEqual(['DANGER', 'WARNING', 'CAUTION', 'NOTICE']);
    const types: SafetyAlertType[] = ['DANGER', 'WARNING', 'CAUTION', 'NOTE'];
    rows.forEach((r, i) => {
      expect(r.querySelector('.om-safety-msg')!.textContent).toBe(SAFETY_ALERT_DEFS[types[i]].definition);
    });
  });
});

describe('long custom legend labels', () => {
  const LONG = { WARNING: 'AVERTISSEMENT', CAUTION: 'PRECAUCIÓN', NOTE: 'ADVERTENCIA', DANGER: 'X'.repeat(60) } as const;
  const legend = { items: Object.fromEntries(Object.entries(LONG).map(([t, label]) => [t, { label }])) };

  it('a long custom label prints whole in the label cell, which wraps inside the label column', () => {
    const rows = [...parse(renderSafetyLegendHtml(legend)).querySelectorAll('.om-safety-alert')];
    expect(rows.map((r) => r.querySelector('.om-safety-label')!.textContent)).toEqual([LONG.DANGER, LONG.WARNING, LONG.CAUTION, LONG.NOTE]);
    rows.forEach((r) => {
      expect(r.getAttribute('style')).toContain(`grid-template-columns:${LABEL_COL};`);
      expect((r.querySelector('.om-safety-label') as HTMLElement).style.overflowWrap).toBe('anywhere');
    });
  });

  it('an inline alert that follows a long legend label wraps the same way', () => {
    const cell = parse(renderSafetyAlertHtml({ id: 'a', type: 'WARNING', message: 'Typed text' }, undefined, legend)).querySelector(
      '.om-safety-label'
    ) as HTMLElement;
    expect(cell.textContent).toBe('AVERTISSEMENT');
    expect(cell.style.overflowWrap).toBe('anywhere');
  });
});

describe('alert label column on the canvas', () => {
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

  it('a section alert row uses the same label column for every type', async () => {
    for (const type of SAFETY_ALERT_TYPES as readonly SafetyAlertType[]) {
      await act(async () => root.render(createElement(OmSafetyAlertRow, { alert: { id: 'a', type, message: 'm' }, onRemove: () => {} })));
      const grid = host.querySelector('select[aria-label="Safety alert type"]')!.closest('.grid') as HTMLElement;
      expect(grid.style.gridTemplateColumns).toBe(`auto ${LABEL_COL} auto`);
    }
  });

  it('an HMI plate alert uses the same label column width', async () => {
    await act(async () =>
      root.render(
        createElement(HmiPlateEditor, {
          plates: [{ id: 'p1', title: 'Plate', description: '', dataUrl: '', alerts: [{ id: 'a1', type: 'NOTE', message: 'Plate note' }] }],
          onChange: () => {},
        })
      )
    );
    const cell = [...host.querySelectorAll('select')].find((s) => (s as HTMLSelectElement).value === 'NOTE')!.parentElement as HTMLElement;
    expect(cell.style.width).toBe('96px');
  });
});
