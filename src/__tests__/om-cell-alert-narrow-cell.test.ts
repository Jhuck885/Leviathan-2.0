// @vitest-environment jsdom
/**
 * A safety alert in a narrow table cell (Problem / Cause / Remedy) must keep a text field the writer
 * can type in. The chip, the field and "Remove" share one flex row; with the field allowed to shrink to
 * nothing (min-w-0, no wrap) a ~420px cell left it about 8px wide and the alert looked textless.
 * jsdom has no layout, so the wrap rules are asserted here; the measured width is checked in Chrome.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { OmCellSafetyAlert } from '@/components/OmCellSafetyAlert';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | undefined;
afterEach(() => {
  act(() => root?.unmount());
  document.body.innerHTML = '';
});

function mount(onChange: (p: { type?: string; message?: string }) => void) {
  const host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => {
    root!.render(createElement(OmCellSafetyAlert, { type: 'CAUTION', message: '', onChange, onRemove: () => {} }));
  });
  return host;
}

describe('in-cell safety alert text field', () => {
  it('passes typed text up as the alert message', () => {
    const seen: string[] = [];
    const host = mount((p) => p.message !== undefined && seen.push(p.message));
    const area = host.querySelector('textarea[aria-label="Safety alert text"]') as HTMLTextAreaElement;
    const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!;
    act(() => {
      set.call(area, 'Release pressure first.');
      area.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(seen).toContain('Release pressure first.');
  });

  it('wraps the field under the type picker instead of squeezing it away in a narrow cell', () => {
    const host = mount(() => {});
    const box = host.querySelector('[data-om-cell-alert]') as HTMLElement;
    const area = host.querySelector('textarea') as HTMLTextAreaElement;
    expect(box.className).toContain('flex-wrap');
    expect(area.className).toMatch(/min-w-\[\d+(\.\d+)?rem\]/);
    expect(area.className).not.toMatch(/\bmin-w-0\b/);
  });
});
