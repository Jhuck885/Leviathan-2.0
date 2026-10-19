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

async function render(type: unknown): Promise<{ select: HTMLSelectElement; icon: string }> {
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
  const icon = (select.closest('.flex.items-stretch')?.firstElementChild?.textContent || '').trim();
  return { select, icon };
}

describe('HMI plate alert type dropdown', () => {
  it('shows NOTE for an unknown type, matching its icon', async () => {
    const { select, icon } = await render('BOGUS');
    expect(select.value).toBe('NOTE');
    expect(icon).toBe('i');
  });

  it('shows a known type as stored', async () => {
    const { select, icon } = await render('DANGER');
    expect(select.value).toBe('DANGER');
    expect(icon).toBe('\u2699');
  });
});
