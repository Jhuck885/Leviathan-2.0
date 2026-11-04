// @vitest-environment jsdom
import * as React from 'react';
import { act, createElement, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { SectionMediaControls } from '@/components/SectionMediaControls';
import type { SectionMedia, SectionTable } from '@/lib/om-media';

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

async function mount() {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const state: { media: SectionMedia } = {
    media: { images: [], alerts: [], tables: [table('tA', 'Table A', 'a1'), table('tB', 'Table B', 'b1')] },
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
  const blocks = () => [...host.querySelectorAll<HTMLElement>('select[aria-label=Symbol]')].map((sel) => sel.closest('.overflow-x-auto') as HTMLElement);
  return { host, state, blocks };
}

async function pick(select: HTMLSelectElement, value: string) {
  await act(async () => {
    select.value = value;
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
}

async function focus(el: HTMLElement) {
  await act(async () => {
    el.focus();
    el.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
  });
}

const symbolSelect = (block: HTMLElement) => block.querySelector<HTMLSelectElement>('select[aria-label=Symbol]')!;
const titleInput = (block: HTMLElement) => block.querySelector<HTMLInputElement>('input[type=text]')!;
const cellField = (block: HTMLElement, text: string) =>
  [...block.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('table input[type=text], table textarea')].find((el) => el.value === text)!;
const hint = (block: HTMLElement) => block.querySelector('[role=status]')?.textContent || '';

describe('table Symbol dropdown', () => {
  it('inserts into the table title at its caret', async () => {
    const { state, blocks } = await mount();
    const a = blocks()[0];
    const title = titleInput(a);
    await focus(title);
    title.setSelectionRange(5, 5);
    await pick(symbolSelect(a), '\u2192');
    expect(state.media.tables[0].title).toBe('Table\u2192 A');
    expect(hint(a)).toBe('');
  });

  it('says what to do when the last clicked cell is in another table, and changes nothing', async () => {
    const { state, blocks } = await mount();
    const [a, b] = blocks();
    await focus(cellField(a, 'a1'));
    const before = JSON.stringify(state.media);
    await pick(symbolSelect(b), '\u2713');
    expect(JSON.stringify(state.media)).toBe(before);
    expect(hint(b)).toBe('Click a cell or the title of this table first, then pick the symbol.');
    expect(hint(a)).toBe('');
    // Clicking into that table clears the message, and the insert then goes there.
    const cell = cellField(b, 'b1');
    await focus(cell);
    expect(hint(blocks()[1])).toBe('');
    cell.setSelectionRange(2, 2);
    await pick(symbolSelect(blocks()[1]), '\u2713');
    expect(state.media.tables[1].rows[0][1]).toBe('b1\u2713');
    expect(state.media.tables[0].rows[0][1]).toBe('a1');
  });

  it('offers delta and diameter and inserts each exact codepoint into a cell', async () => {
    const { state, blocks } = await mount();
    const opts = [...symbolSelect(blocks()[0]).options].map((o) => o.value);
    expect(opts).toEqual(expect.arrayContaining(['\u0394', '\u00D8']));
    const cell = cellField(blocks()[0], 'a1');
    await focus(cell);
    cell.setSelectionRange(2, 2);
    await pick(symbolSelect(blocks()[0]), '\u0394');
    expect(state.media.tables[0].rows[0][1]).toBe('a1\u0394');
    const cell2 = cellField(blocks()[0], 'a1\u0394');
    await focus(cell2);
    cell2.setSelectionRange(3, 3);
    await pick(symbolSelect(blocks()[0]), '\u00D8');
    expect(state.media.tables[0].rows[0][1]).toBe('a1\u0394\u00D8');
    expect(Array.from(state.media.tables[0].rows[0][1]).slice(-2).map((c) => c.codePointAt(0))).toEqual([0x394, 0xd8]);
  });

  it('shows the message when nothing was clicked yet', async () => {
    const { blocks } = await mount();
    await pick(symbolSelect(blocks()[0]), '\u00B0');
    expect(hint(blocks()[0])).toContain('Click a cell or the title of this table first');
  });

  it("clears table A's message when focus moves to a field in table B", async () => {
    const { blocks } = await mount();
    await pick(symbolSelect(blocks()[0]), '\u2192');
    expect(hint(blocks()[0])).toContain('Click a cell or the title of this table first');
    await focus(cellField(blocks()[1], 'b1'));
    expect(hint(blocks()[0])).toBe('');
    expect(hint(blocks()[1])).toBe('');
  });

  it("clears table A's message when the title of table B is focused", async () => {
    const { blocks } = await mount();
    await pick(symbolSelect(blocks()[0]), '\u2192');
    await focus(titleInput(blocks()[1]));
    expect(hint(blocks()[0])).toBe('');
  });
});
