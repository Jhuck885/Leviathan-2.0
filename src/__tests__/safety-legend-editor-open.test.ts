// @vitest-environment jsdom
// The Safety legend editor under 1.3 (PS, TRT/WET, RO, FB O&M and every builder that prints the
// legend) opens with its section like every subsection, instead of being the one panel left shut.
import { afterEach, beforeEach, expect, it } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { SafetyLegendEditor } from '@/components/SafetyLegendEditor';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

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

it('opens with its rows showing, and still closes and reopens on click', async () => {
  await act(async () => root.render(createElement(SafetyLegendEditor, { value: undefined, onChange: () => {} })));
  const toggle = host.querySelector('button[aria-expanded]') as HTMLButtonElement;
  expect(toggle.getAttribute('aria-expanded')).toBe('true');
  expect(host.querySelector('input[aria-label="WARNING label"]')).not.toBeNull();
  await act(async () => toggle.click());
  expect(toggle.getAttribute('aria-expanded')).toBe('false');
  expect(host.querySelector('input[aria-label="WARNING label"]')).toBeNull();
  await act(async () => toggle.click());
  expect(toggle.getAttribute('aria-expanded')).toBe('true');
});
