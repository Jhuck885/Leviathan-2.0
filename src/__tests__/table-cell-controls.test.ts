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
if (!g.CSS?.escape) g.CSS = { ...(g.CSS || {}), escape: (s: string) => s };

let root: Root | null = null;
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = '';
});

const table = (over: Partial<SectionTable> = {}): SectionTable => ({
  id: 'tC',
  title: 'Table C',
  headers: ['A', 'B'],
  colWidths: [50, 50],
  rows: [['Label', ''], ['a1', 'b1'], ['a2', 'b2']],
  rowKinds: ['header', 'data', 'data'],
  variant: 'grid',
  ...over,
});

async function mount(tbl: SectionTable) {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const outside = document.createElement('button');
  outside.textContent = 'outside';
  document.body.appendChild(outside);
  const saved: string[] = [];
  function Harness() {
    const [media, setMedia] = useState<SectionMedia>({ images: [], alerts: [], tables: [tbl] });
    return createElement(SectionMediaControls, {
      media,
      onChange: (next: SectionMedia) => {
        saved.push(JSON.stringify(next));
        setMedia(next);
      },
    });
  }
  await act(async () => {
    root = createRoot(host);
    root.render(createElement(Harness));
  });
  return { host, outside, saved };
}

const tick = () => new Promise((r) => setTimeout(r, 0));
async function focus(el: Element) {
  await act(async () => {
    (el as HTMLElement).focus();
    await tick();
  });
}
async function key(el: Element, init: KeyboardEventInit) {
  await act(async () => {
    el.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }));
    await tick();
  });
}
const shown = (b: Element) => b.getAttribute('aria-hidden') !== 'true';
const cellOpts = (host: HTMLElement) => [...host.querySelectorAll<HTMLButtonElement>('button[aria-label="Cell options"]')];
const rowOpts = (host: HTMLElement) => [...host.querySelectorAll<HTMLButtonElement>('button[aria-label="Row options"]')];
const colOpts = (host: HTMLElement) => [...host.querySelectorAll<HTMLButtonElement>('button[data-col-menu]')];
const cellField = (host: HTMLElement, r: number, c: number) =>
  host.querySelector(`[data-om-cell="${r}:${c}"]`)!.querySelector<HTMLElement>('textarea, input')!;
const menu = () => document.querySelector('[role=menu]');
/** The page's Tab sequence: focusable elements with tabIndex >= 0, in document order (no positive tabIndex here). */
const tabStops = () =>
  [...document.querySelectorAll<HTMLElement>('button, input, textarea, select, a[href], [tabindex]')].filter(
    (el) => el.tabIndex >= 0 && !(el as HTMLButtonElement).disabled && !el.closest('[hidden]')
  );
const nextStop = (from: Element, dir: 1 | -1 = 1) => {
  const stops = tabStops();
  return stops[stops.indexOf(from as HTMLElement) + dir];
};
async function pointer(el: Element, type: string, pointerType: string, init: MouseEventInit = {}) {
  const ev = new MouseEvent(type, { bubbles: true, cancelable: true, ...init });
  Object.defineProperty(ev, 'pointerType', { value: pointerType });
  await act(async () => {
    el.dispatchEvent(ev);
    await tick();
  });
  return ev;
}

describe('table cell controls', () => {
  it('show nothing at rest: every menu button hidden and out of the Tab order', async () => {
    const { host } = await mount(table());
    const all = [...cellOpts(host), ...rowOpts(host), ...colOpts(host)];
    expect(cellOpts(host)).toHaveLength(4);
    expect(rowOpts(host)).toHaveLength(3);
    expect(colOpts(host)).toHaveLength(2);
    for (const b of all) {
      expect(shown(b)).toBe(false);
      expect(b.tabIndex).toBe(-1);
    }
  });

  it("focusing a cell shows its Cell options, its row's Row options and its column's menu only", async () => {
    const { host, outside } = await mount(table());
    await focus(cellField(host, 1, 1));
    const visible = (bs: HTMLButtonElement[]) => bs.filter(shown);
    expect(visible(cellOpts(host))).toEqual([host.querySelector('[data-om-cell="1:1"] button[aria-label="Cell options"]')]);
    expect(visible(cellOpts(host))[0].tabIndex).toBe(0);
    expect(visible(cellOpts(host))[0].title).toBe('Cell options (Shift+F10)');
    expect(visible(rowOpts(host))).toEqual([host.querySelector('[data-row-menu="tC:1"]')]);
    expect(visible(rowOpts(host))[0].tabIndex).toBe(0);
    expect(visible(colOpts(host)).map((b) => b.dataset.colMenu)).toEqual(['tC:1']);
    expect(host.querySelectorAll('[data-active-outline]')).toHaveLength(1);
    await focus(outside);
    expect([...cellOpts(host), ...rowOpts(host), ...colOpts(host)].filter(shown)).toHaveLength(0);
    expect(host.querySelectorAll('[data-active-outline]')).toHaveLength(0);
  });

  it('keeps the position out of the name and in the description', async () => {
    const { host } = await mount(table());
    const b = host.querySelector('[data-om-cell="2:0"] button[aria-label="Cell options"]')!;
    expect(b.getAttribute('aria-label')).toBe('Cell options');
    expect(document.getElementById(b.getAttribute('aria-describedby')!)?.textContent).toBe('Row 3, column 1');
  });

  it('every cell field announces Shift+F10 and its hint', async () => {
    const { host } = await mount(table());
    const fields = [...host.querySelectorAll<HTMLElement>('[data-om-cell] textarea, [data-om-cell] input[type="text"]')];
    // Header label, 2 column headers, 4 body cells.
    expect(fields).toHaveLength(7);
    for (const f of fields) {
      expect(f.getAttribute('aria-keyshortcuts')).toBe('Shift+F10');
      expect(document.getElementById(f.getAttribute('aria-describedby')!)?.textContent?.trim()).toBe(
        'Press Shift+F10 or right-click for cell options.'
      );
    }
  });

  it("Tab goes from the active cell's field to its Cell options, then the next cell; Shift+Tab goes back", async () => {
    const { host } = await mount(table());
    const field = cellField(host, 1, 0);
    const btn = host.querySelector<HTMLButtonElement>('[data-om-cell="1:0"] button[aria-label="Cell options"]')!;
    await focus(field);
    expect(nextStop(field)).toBe(btn);
    await focus(btn);
    // Focus on the button keeps its cell active, so it stays a Tab stop.
    expect(btn.tabIndex).toBe(0);
    expect(shown(btn)).toBe(true);
    expect(nextStop(btn)).toBe(cellField(host, 1, 1));
    expect(nextStop(btn, -1)).toBe(field);
    // Inactive cells' Cell options add no Tab stops.
    const stops = tabStops();
    expect(cellOpts(host).filter((b) => stops.includes(b))).toEqual([btn]);
  });

  it('Shift+F10 and the Menu key open Cell options; Esc returns to the cell', async () => {
    const { host, saved } = await mount(table());
    const field = cellField(host, 2, 1);
    await focus(field);
    await key(field, { key: 'F10', shiftKey: true });
    expect(menu()).toBeTruthy();
    expect(menu()!.closest('[data-om-cell]')?.getAttribute('data-om-cell')).toBe('2:1');
    expect(document.activeElement?.getAttribute('role')).toMatch(/^menuitem/);
    await key(document.activeElement!, { key: 'Escape' });
    expect(menu()).toBeNull();
    expect(document.activeElement).toBe(field);
    await key(field, { key: 'ContextMenu' });
    expect(menu()).toBeTruthy();
    await key(document.activeElement!, { key: 'Escape' });
    expect(document.activeElement).toBe(field);
    // Showing, opening and closing the controls never writes the table.
    expect(saved).toEqual([]);
  });

  it('an item run from Cell options puts focus back in the cell', async () => {
    const { host } = await mount(table());
    const field = cellField(host, 1, 0);
    await focus(field);
    await key(field, { key: 'F10', shiftKey: true });
    const item = [...document.querySelectorAll<HTMLButtonElement>('[role=menu] button')].find((b) => b.textContent?.includes('Align center'))!;
    await act(async () => {
      item.click();
      await tick();
    });
    expect(menu()).toBeNull();
    expect(document.activeElement).toBe(cellField(host, 1, 0));
  });

  it('right-click opens Cell options at the pointer; Shift+right-click keeps the browser menu', async () => {
    const { host } = await mount(table());
    const field = cellField(host, 1, 1);
    const ev = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 40, clientY: 30 });
    await act(async () => {
      field.dispatchEvent(ev);
      await tick();
    });
    expect(ev.defaultPrevented).toBe(true);
    expect(menu()).toBeTruthy();
    expect((menu() as HTMLElement).style.left).toBe('40px');
    expect((menu() as HTMLElement).style.top).toBe('30px');
    await key(document.activeElement!, { key: 'Escape' });
    const shifted = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, shiftKey: true });
    await act(async () => {
      field.dispatchEvent(shifted);
      await tick();
    });
    expect(shifted.defaultPrevented).toBe(false);
    expect(menu()).toBeNull();
  });

  it('a touch long-press keeps the browser menu; a mouse right-click after it opens Cell options', async () => {
    const { host } = await mount(table());
    const field = cellField(host, 1, 1);
    await pointer(field, 'pointerdown', 'touch');
    const touched = await pointer(field, 'contextmenu', 'touch');
    expect(touched.defaultPrevented).toBe(false);
    expect(menu()).toBeNull();
    // Some browsers fire contextmenu as a plain MouseEvent without pointerType: the last pointerdown decides.
    await pointer(field, 'pointerdown', 'touch');
    const plain = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
    await act(async () => {
      field.dispatchEvent(plain);
      await tick();
    });
    expect(plain.defaultPrevented).toBe(false);
    expect(menu()).toBeNull();
    await pointer(field, 'pointerdown', 'mouse', { button: 2 });
    const mouse = await pointer(field, 'contextmenu', 'mouse', { button: 2, clientX: 40, clientY: 30 });
    expect(mouse.defaultPrevented).toBe(true);
    expect(menu()).toBeTruthy();
  });

  it("Shift+F10 in a header cell opens that column's menu, in a header-label cell its Bold menu", async () => {
    const { host } = await mount(table());
    const head = host.querySelector('[data-om-cell="-1:1"]')!.querySelector('input')!;
    await focus(head);
    expect(colOpts(host).filter(shown).map((b) => b.dataset.colMenu)).toEqual(['tC:1']);
    await key(head, { key: 'F10', shiftKey: true });
    expect(menu()?.closest('th')?.getAttribute('data-om-cell')).toBe('-1:1');
    await key(document.activeElement!, { key: 'Escape' });
    expect(document.activeElement).toBe(head);
    const label = cellField(host, 0, -1);
    await focus(label);
    expect(rowOpts(host).filter(shown).map((b) => b.dataset.rowMenu)).toEqual(['tC:0']);
    await key(label, { key: 'F10', shiftKey: true });
    expect(menu()!.closest('tr')?.querySelector('[data-row-menu]')?.getAttribute('data-row-menu')).toBe('tC:0');
    expect(menu()!.textContent).toContain('Bold');
  });

  it('a locked table shows no cell controls', async () => {
    const { host } = await mount(table({ locked: true }));
    expect(cellOpts(host)).toHaveLength(0);
    expect(rowOpts(host)).toHaveLength(0);
    expect(colOpts(host)).toHaveLength(0);
  });
});
