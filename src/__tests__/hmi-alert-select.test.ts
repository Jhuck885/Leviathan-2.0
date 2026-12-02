// @vitest-environment jsdom
import * as React from 'react';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { HmiPlateEditor } from '@/components/HmiPlateEditor';
import type { HmiPlate } from '@/lib/om-media';

const g = globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean; React: typeof React };
g.IS_REACT_ACT_ENVIRONMENT = true;
g.React = React;

let root: Root | null = null;
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = '';
});

async function render(type: unknown): Promise<{ select: HTMLSelectElement; img: HTMLImageElement | null }> {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const plates = [
    { id: 'p', title: 'Plate', description: '', dataUrl: '', alerts: [{ id: 'a', type, message: '' }] },
  ] as unknown as HmiPlate[];
  await act(async () => {
    root = createRoot(host);
    root.render(createElement(HmiPlateEditor, { plates, onChange: () => {} }));
  });
  const select = [...host.querySelectorAll<HTMLSelectElement>('select')].find((s) =>
    [...s.options].some((o) => o.value === 'NOTE')
  )!;
  const img = select.closest('.flex.items-stretch')?.querySelector('img') ?? null;
  return { select, img };
}

describe('HMI plate alert type dropdown', () => {
  it('shows NOTE for an unknown type, with the original note icon', async () => {
    const { select, img } = await render('BOGUS');
    expect(select.value).toBe('NOTE');
    expect([...select.options].find((o) => o.value === 'NOTE')?.textContent).toBe('NOTICE');
    expect(img).toBeTruthy();
    expect(img!.getAttribute('alt')).toBe('NOTE');
  });

  it('shows a known type as stored, with that type\'s icon', async () => {
    const { select, img } = await render('DANGER');
    expect(select.value).toBe('DANGER');
    expect(img).toBeTruthy();
    expect(img!.getAttribute('alt')).toBe('DANGER');
  });
});
