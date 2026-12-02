// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, createElement, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { renderSafetyLegendHtml } from '@/lib/om-safety';
import type { SectionMedia } from '@/lib/om-media';
import type { SafetyLegendOverrides } from '@/lib/om-safety-legend';
import { SectionMediaControls } from '@/components/SectionMediaControls';
import { OmFieldBlock } from '@/components/OmFieldBlock';
import { SafetyLegendContext, SetSafetyLegendContext } from '@/components/om-safety-legend-context';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const asDom = (html: string) => {
  const d = document.createElement('div');
  d.innerHTML = html;
  return d.innerHTML;
};
const legendMedia = (): SectionMedia => ({ images: [], tables: [], alerts: [{ id: 'a1', type: 'NOTE', message: 'n' }], safetyLegend: true });

describe('safety legend on the canvas', () => {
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
  const mount = async (node: ReactNode, legend?: SafetyLegendOverrides, set?: (n: SafetyLegendOverrides | undefined) => void) =>
    act(async () =>
      root.render(
        createElement(SafetyLegendContext.Provider, { value: legend }, createElement(SetSafetyLegendContext.Provider, { value: set }, node))
      )
    );

  it('a section that prints the legend shows it as it prints, before its alerts', async () => {
    await mount(createElement(SectionMediaControls, { media: legendMedia(), onChange: () => {} }));
    const preview = host.querySelector('[data-testid="safety-legend-preview"]');
    expect(preview).not.toBeNull();
    expect(preview!.innerHTML).toBe(asDom(renderSafetyLegendHtml(undefined)));
    expect(preview!.querySelectorAll('.om-safety-alert')).toHaveLength(4);
    const alertRow = [...host.querySelectorAll('textarea')].find((t) => (t as HTMLTextAreaElement).value === 'n')!;
    expect(preview!.compareDocumentPosition(alertRow) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('follows the manual legend and edits it through the legend editor', async () => {
    const legend = { items: { WARNING: { label: 'HAZARD' } } } as unknown as SafetyLegendOverrides;
    const seen: (SafetyLegendOverrides | undefined)[] = [];
    await mount(createElement(SectionMediaControls, { media: legendMedia(), onChange: () => {} }), legend, (n) => seen.push(n));
    const preview = host.querySelector('[data-testid="safety-legend-preview"]')!;
    expect(preview.innerHTML).toBe(asDom(renderSafetyLegendHtml(legend)));
    expect(preview.textContent).toContain('HAZARD');
    const editor = host.querySelector('[data-testid="safety-legend-editor"]')!;
    expect(editor).not.toBeNull();
    // The editor opens with its section (nothing to click first).
    expect(editor.querySelector('button[aria-expanded]')?.getAttribute('aria-expanded')).toBe('true');
    const input = editor.querySelector('input[aria-label="CAUTION label"]') as HTMLInputElement;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    await act(async () => {
      setter.call(input, 'CARE');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(JSON.stringify(seen[seen.length - 1])).toContain('CARE');
  });

  it('shows no legend where it does not print (template 1.3 or a dropped section)', async () => {
    for (const flag of ['templateLegend', 'legendDropped']) {
      await mount(createElement(SectionMediaControls, { media: legendMedia(), onChange: () => {}, [flag]: true }), undefined, () => {});
      expect(host.querySelector('[data-testid="section-safety-legend"]')).not.toBeNull();
      expect(host.querySelector('[data-testid="safety-legend-preview"]')).toBeNull();
      expect(host.querySelector('[data-testid="safety-legend-editor"]')).toBeNull();
    }
  });

  it('a section shows the template legend under its heading, before its text', async () => {
    await mount(
      createElement(OmFieldBlock, {
        id: 's1_3', label: '1.3 Safety Information', value: 'Intro text', onChange: () => {}, mediaMap: {}, onMediaChange: () => {}, projectType: 'TRT', major: 1,
        legendSlot: createElement('div', { 'data-testid': 'slot' }, 'legend'),
      } as never)
    );
    const slot = host.querySelector('[data-testid="slot"]');
    expect(slot).not.toBeNull();
    const label = [...host.querySelectorAll('label')].find((l) => l.textContent?.includes('1.3 Safety Information'))!;
    const text = host.querySelector('[contenteditable="true"]')!;
    expect(label.compareDocumentPosition(slot!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(slot!.compareDocumentPosition(text) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
