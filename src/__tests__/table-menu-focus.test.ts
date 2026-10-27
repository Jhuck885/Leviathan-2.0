// @vitest-environment jsdom
import * as React from 'react';
import { act, createElement, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { SectionMediaControls } from '@/components/SectionMediaControls';
import type { SectionMedia, SectionTable } from '@/lib/om-media';

const g = globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean; React: typeof React; CSS?: { escape?: (s: string) => string } };
g.IS_REACT_ACT_ENVIRONMENT = true;
g.React = React;
// jsdom has no CSS.escape; browsers do. The table ids used here need no escaping.
if (!g.CSS?.escape) g.CSS = { ...(g.CSS || {}), escape: (s: string) => s };

let root: Root | null = null;
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = '';
});

async function mount(tbl: SectionTable) {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const state: { media: SectionMedia } = { media: { images: [], alerts: [], tables: [tbl] } };
  function Harness() {
    const [media, setMedia] = useState(state.media);
    return createElement(SectionMediaControls, {
      media,
      onChange: (next: SectionMedia) => {
        state.media = next;
        setMedia(next);
      },
    });
  }
  await act(async () => {
    root = createRoot(host);
    root.render(createElement(Harness));
  });
  return { host, state };
}

// Click, then let the focus move scheduled with setTimeout(0) run.
async function click(el: Element) {
  await act(async () => {
    (el as HTMLElement).click();
    await new Promise((r) => setTimeout(r, 0));
  });
}

async function choose(trigger: Element, label: string) {
  await click(trigger);
  const item = [...document.querySelectorAll('[role=menu] button')].find((b) => b.textContent?.trim() === label);
  expect(item, label).toBeTruthy();
  await click(item!);
}

const active = () => document.activeElement as HTMLElement;

describe('focus after a lifted header moves down', () => {
  it('lands on the row 0 menu, where the header went', async () => {
    const { host, state } = await mount({
      id: 'tA',
      title: 'Table A',
      headers: ['A', 'B'],
      colWidths: [50, 50],
      rows: [['PROC', ''], ['a1', 'b1'], ['a2', 'b2']],
      rowKinds: ['header', 'data', 'data'],
      bannerAbove: true,
      variant: 'grid',
    });
    const lifted = host.querySelector('thead [data-row-menu="tA:0"]');
    expect(lifted).toBeTruthy();
    await choose(lifted!, 'Move down');
    expect(state.media.tables[0].bannerAbove).toBe(false);
    expect(active().dataset.rowMenu).toBe('tA:0');
    expect(active().closest('tbody')).toBeTruthy();
  });
});

describe('focus after a column is removed', () => {
  const three = (): SectionTable => ({
    id: 'tB',
    title: 'Table B',
    headers: ['One', 'Two', 'Three'],
    colWidths: [34, 33, 33],
    rows: [['1', '2', '3']],
    variant: 'grid',
  });
  const colMenu = (host: HTMLElement, i: number) => host.querySelector(`[data-col-menu="tB:${i}"]`)!;

  it('from the column menu: next column, or the previous one after the last', async () => {
    const { host, state } = await mount(three());
    await choose(colMenu(host, 1), 'Remove column');
    expect(state.media.tables[0].headers).toEqual(['One', 'Three']);
    expect(active().dataset.colMenu).toBe('tB:1');
    expect(active().getAttribute('aria-label')).toBe('Options for column Three');
    await choose(colMenu(host, 1), 'Remove column');
    expect(state.media.tables[0].headers).toEqual(['One']);
    expect(active().dataset.colMenu).toBe('tB:0');
  });

  it("from the width slider's Remove button: the same column menus, never the page body", async () => {
    const { host, state } = await mount(three());
    const remove = () => [...host.querySelectorAll('button')].filter((b) => b.textContent?.trim() === 'Remove');
    expect(remove()).toHaveLength(3);
    await click(remove()[0]);
    expect(state.media.tables[0].headers).toEqual(['Two', 'Three']);
    expect(active().dataset.colMenu).toBe('tB:0');
    await click(remove()[1]);
    expect(state.media.tables[0].headers).toEqual(['Two']);
    expect(active()).not.toBe(document.body);
    expect(active().dataset.colMenu).toBe('tB:0');
  });
});
