// @vitest-environment jsdom
import * as React from 'react';
import { act, createElement, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { SectionMediaControls } from '@/components/SectionMediaControls';
import type { SectionMedia, SectionTable } from '@/lib/om-media';
import { findTableField, setFieldSelection } from './rich-cell-helpers';

const g = globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean; React: typeof React };
g.IS_REACT_ACT_ENVIRONMENT = true;
g.React = React;

let root: Root | null = null;
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = '';
});

const table = (id: string, title: string, cell: string): SectionTable => ({
  id,
  title,
  headers: ['Item', 'Value'],
  colWidths: [50, 50],
  rows: [['Flow', cell]],
  variant: 'grid',
});

async function mount(tables: SectionTable[] = [table('tA', 'Table A', 'a1'), table('tB', 'Table B', 'b1')]) {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const state: { media: SectionMedia } = {
    media: { images: [], alerts: [], tables },
  };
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
  const blocks = () =>
    [...host.querySelectorAll<HTMLElement>('[data-testid=format-menu-trigger]')].map(
      (btn) => btn.closest('.overflow-x-auto') as HTMLElement
    );
  return { host, state, blocks };
}

async function focus(el: HTMLElement) {
  await act(async () => {
    el.focus();
    el.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
  });
}

const titleInput = (block: HTMLElement) => block.querySelector<HTMLInputElement>('input[type=text]')!;
const cellField = (block: HTMLElement, text: string) => findTableField(block, text);
const formatTrigger = (block: HTMLElement) =>
  block.querySelector<HTMLButtonElement>('[data-testid=format-menu-trigger]')!;

async function openSymbols(block: HTMLElement) {
  await act(async () => formatTrigger(block).click());
  const menu = document.querySelector('[data-testid=format-menu]') as HTMLElement;
  const symbols = menu.querySelector('button[data-submenu=symbols]') as HTMLButtonElement;
  await act(async () => {
    symbols.focus();
  });
  await act(async () => {
    symbols.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
  });
  return document.querySelector('[data-testid=format-symbols-flyout]') as HTMLElement;
}

async function pickSymbol(block: HTMLElement, name: string) {
  const fly = await openSymbols(block);
  const btn = [...fly.querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === name)!;
  await act(async () => btn.click());
}

describe('table Format › Symbols', () => {
  it('inserts into the table title at its caret', async () => {
    const { state, blocks } = await mount();
    const a = blocks()[0];
    const title = titleInput(a);
    await focus(title);
    title.setSelectionRange(5, 5);
    await pickSymbol(a, 'Right');
    expect(state.media.tables[0].title).toBe('Table\u2192 A');
  });

  it('does nothing in another table when that table has no focused field, and then inserts once focused', async () => {
    const { state, blocks } = await mount();
    const [a, b] = blocks();
    await focus(cellField(a, 'a1'));
    const before = JSON.stringify(state.media);
    await act(async () => formatTrigger(b).click());
    const menu = document.querySelector('[data-testid=format-menu]')!;
    const symbols = menu.querySelector('button[data-submenu=symbols]') as HTMLButtonElement;
    expect(symbols.getAttribute('aria-disabled')).toBe('true');
    expect(symbols.textContent).toContain('Click in a cell first');
    await act(async () => symbols.click());
    expect(JSON.stringify(state.media)).toBe(before);
    await act(async () => {
      document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    });

    const cell = cellField(b, 'b1');
    await focus(cell);
    setFieldSelection(cell, 2, 2);
    await pickSymbol(blocks()[1], 'Check');
    expect(state.media.tables[1].rows[0][1]).toBe('b1\u2713');
    expect(state.media.tables[0].rows[0][1]).toBe('a1');
  });

  it('offers delta and diameter and inserts each exact codepoint into a cell', async () => {
    const { state, blocks } = await mount();
    const cell = cellField(blocks()[0], 'a1');
    await focus(cell);
    setFieldSelection(cell, 2, 2);
    await pickSymbol(blocks()[0], 'Delta (change)');
    expect(state.media.tables[0].rows[0][1]).toBe('a1\u0394');
    const cell2 = cellField(blocks()[0], 'a1\u0394');
    await focus(cell2);
    setFieldSelection(cell2, 3, 3);
    await pickSymbol(blocks()[0], 'Diameter');
    expect(state.media.tables[0].rows[0][1]).toBe('a1\u0394\u00D8');
    expect(Array.from(state.media.tables[0].rows[0][1]).slice(-2).map((c) => c.codePointAt(0))).toEqual([0x394, 0xd8]);
  });

  it('shows the disabled reason when nothing was clicked yet', async () => {
    const { blocks } = await mount();
    await act(async () => formatTrigger(blocks()[0]).click());
    const menu = document.querySelector('[data-testid=format-menu]')!;
    expect(menu.textContent).toContain('Click in a cell first');
    const sub = menu.querySelector('[data-format-id=sub]') as HTMLButtonElement;
    expect(sub.getAttribute('aria-disabled')).toBe('true');
  });

  it('a TOC / Attachment Index table has Symbols but no Sub/Sup', async () => {
    const toc: SectionTable = {
      id: 'toc',
      title: 'Index',
      headers: ['Item', 'Page'],
      colWidths: [50, 50],
      rows: [['A', '1']],
      variant: 'toc',
    };
    const { blocks } = await mount([toc]);
    await focus(cellField(blocks()[0], 'A'));
    await act(async () => formatTrigger(blocks()[0]).click());
    const menu = document.querySelector('[data-testid=format-menu]')!;
    expect(menu.getAttribute('data-mode')).toBe('symbols-only');
    expect(menu.querySelector('[data-format-id=sub]')).toBeNull();
    expect(menu.querySelector('button[data-submenu=symbols]')).not.toBeNull();
  });
});
