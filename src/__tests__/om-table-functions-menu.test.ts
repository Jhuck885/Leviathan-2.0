// @vitest-environment jsdom
// Table Functions ▾: one menu replaces the + Row / + Column / + Header / + Title row buttons in the table
// toolbar every builder shares (SectionMediaControls). Each item stores exactly what its old button stored;
// the same variant rules hide items (TOC: + Row only; info: no + Header); a locked table shows no menu.
import * as React from 'react';
import { act, createElement, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { SectionMediaControls } from '@/components/SectionMediaControls';
import { addTableColumn, appendTableRow, withTableLocked, type SectionMedia, type SectionTable } from '@/lib/om-media';

const g = globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean; React: typeof React; CSS?: { escape?: (s: string) => string } };
g.IS_REACT_ACT_ENVIRONMENT = true;
g.React = React;
if (!g.CSS?.escape) g.CSS = { ...(g.CSS || {}), escape: (s: string) => s };

let root: Root | null = null;
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = '';
});

const table = (extra: Partial<SectionTable> = {}): SectionTable => ({
  id: 'tbl_fn1',
  title: 'Parts',
  headers: ['Item', 'Qty'],
  rows: [['Pump', '1']],
  ...extra,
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

const OLD_BUTTONS = ['+ Row', '+ Column', '+ Header', '+ Title row'];
const texts = (els: Iterable<Element>) => [...els].map((b) => (b.textContent || '').trim());
const trigger = (host: Element) => [...host.querySelectorAll('button')].find((b) => (b.textContent || '').trim() === 'Table Functions');
const menuItems = () => [...document.querySelectorAll('[role=menu] button')] as HTMLButtonElement[];
async function open(host: Element) {
  await act(async () => {
    trigger(host)!.click();
  });
  return menuItems();
}

describe('Table Functions menu', () => {
  it('replaces the four buttons with one labelled menu button', async () => {
    const { host } = await mount(table());
    const t = trigger(host)!;
    expect(t).toBeTruthy();
    expect(t.getAttribute('aria-haspopup')).toBe('menu');
    expect(t.getAttribute('aria-expanded')).toBe('false');
    OLD_BUTTONS.forEach((b) => expect(texts(host.querySelectorAll('button')), b).not.toContain(b));
    const items = await open(host);
    expect(t.getAttribute('aria-expanded')).toBe('true');
    expect(document.querySelector('[role=menu]')?.getAttribute('aria-label')).toBe('Table Functions');
    expect(texts(items)).toEqual(OLD_BUTTONS);
    expect(items.map((b) => b.getAttribute('role'))).toEqual(['menuitem', 'menuitem', 'menuitem', 'menuitem']);
    expect(items[2].title).toBe('Insert a procedure header you can move between steps');
    expect(items[3].title).toBe('Merged row, centered, for a title inside the table');
  });

  const cases: [string, (t: SectionTable) => SectionTable][] = [
    ['+ Row', (t) => appendTableRow(t, 'data')],
    ['+ Column', (t) => addTableColumn(t)],
    ['+ Header', (t) => appendTableRow(t, 'header')],
    ['+ Title row', (t) => appendTableRow(t, 'title')],
  ];
  for (const [label, expected] of cases) {
    it(`${label} stores what the old button stored, closes the menu and returns focus`, async () => {
      const tbl = table();
      const { host, state } = await mount(tbl);
      const item = (await open(host)).find((b) => b.textContent?.trim() === label)!;
      await act(async () => {
        item.click();
      });
      expect(state.media.tables[0]).toEqual(expected(tbl));
      expect(document.querySelector('[role=menu]')).toBeNull();
      expect(document.activeElement).toBe(trigger(host));
    });
  }

  it('keeps the old variant rules: TOC has + Row only, info has no + Header', async () => {
    const toc = await mount(table({ variant: 'toc' }));
    expect(texts(await open(toc.host))).toEqual(['+ Row']);
    act(() => root?.unmount());
    document.body.innerHTML = '';
    const info = await mount(table({ variant: 'info' }));
    expect(texts(await open(info.host))).toEqual(['+ Row', '+ Column', '+ Title row']);
  });

  it('keyboard: ArrowDown opens on the first item, arrows move, Escape closes and refocuses', async () => {
    const { host } = await mount(table());
    const t = trigger(host)!;
    t.focus();
    await act(async () => {
      t.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    });
    const items = menuItems();
    expect(document.activeElement).toBe(items[0]);
    await act(async () => {
      items[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    });
    expect(document.activeElement).toBe(items[1]);
    await act(async () => {
      items[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(document.querySelector('[role=menu]')).toBeNull();
    expect(document.activeElement).toBe(t);
  });

  it('a locked table shows no Table Functions menu', async () => {
    const { host } = await mount(withTableLocked(table(), true));
    expect(trigger(host)).toBeUndefined();
  });
});
