// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { TableMenu, type TableMenuItem } from '@/components/TableMenu';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let host: HTMLDivElement;
const picked: string[] = [];

const items = (): TableMenuItem[] => [
  { label: 'First', onSelect: () => picked.push('First') },
  { kind: 'separator' },
  { label: 'Skipped', disabled: true, onSelect: () => picked.push('Skipped') },
  { kind: 'check', label: 'Second', checked: true, onSelect: () => picked.push('Second') },
  { label: 'Last', danger: true, onSelect: () => picked.push('Last') },
];

const trigger = () => host.querySelector('button[aria-haspopup="menu"]') as HTMLButtonElement;
const menu = () => document.querySelector('[role="menu"]') as HTMLDivElement | null;
const focused = () => (document.activeElement as HTMLElement | null)?.textContent?.trim();
const key = async (target: Element, k: string) => {
  let ev!: KeyboardEvent;
  await act(async () => {
    ev = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true });
    target.dispatchEvent(ev);
  });
  return ev;
};

beforeEach(async () => {
  picked.length = 0;
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => {
    root.render(createElement(TableMenu, { label: 'Row options', items: items(), rowMenuKey: 't:1', colMenuKey: 't:2' }));
  });
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

describe('TableMenu keyboard', () => {
  it('opens on click with focus on the first enabled item, without scrolling', async () => {
    const spy = vi.spyOn(HTMLElement.prototype, 'focus');
    await act(async () => trigger().click());
    expect(menu()).not.toBeNull();
    expect(trigger().getAttribute('aria-expanded')).toBe('true');
    expect(focused()).toBe('First');
    expect(spy).toHaveBeenCalledWith({ preventScroll: true });
    spy.mockRestore();
  });

  it('opens on ArrowDown from the button', async () => {
    trigger().focus();
    await key(trigger(), 'ArrowDown');
    expect(menu()).not.toBeNull();
    expect(focused()).toBe('First');
  });

  it('ArrowDown/ArrowUp skip disabled items and wrap; Home/End jump', async () => {
    await act(async () => trigger().click());
    await key(document.activeElement!, 'ArrowDown');
    expect(focused()).toContain('Second');
    await key(document.activeElement!, 'ArrowDown');
    expect(focused()).toBe('Last');
    await key(document.activeElement!, 'ArrowDown');
    expect(focused()).toBe('First');
    await key(document.activeElement!, 'ArrowUp');
    expect(focused()).toBe('Last');
    await key(document.activeElement!, 'Home');
    expect(focused()).toBe('First');
    await key(document.activeElement!, 'End');
    expect(focused()).toBe('Last');
  });

  it('Escape closes, returns focus to the button and does not reach outer handlers', async () => {
    const outer = vi.fn();
    document.addEventListener('keydown', outer);
    await act(async () => trigger().click());
    const ev = await key(document.activeElement!, 'Escape');
    document.removeEventListener('keydown', outer);
    expect(menu()).toBeNull();
    expect(document.activeElement).toBe(trigger());
    expect(ev.defaultPrevented).toBe(true);
    expect(outer).not.toHaveBeenCalled();
    expect(picked).toEqual([]);
  });

  it('choosing an item runs it, closes the menu and focuses the button', async () => {
    await act(async () => trigger().click());
    await key(document.activeElement!, 'ArrowDown');
    await act(async () => (document.activeElement as HTMLButtonElement).click());
    expect(picked).toEqual(['Second']);
    expect(menu()).toBeNull();
    expect(document.activeElement).toBe(trigger());
  });

  it('Tab closes the menu', async () => {
    await act(async () => trigger().click());
    await key(document.activeElement!, 'Tab');
    expect(menu()).toBeNull();
  });

  it('marks the button with its row and column keys', () => {
    expect(trigger().dataset.rowMenu).toBe('t:1');
    expect(trigger().dataset.colMenu).toBe('t:2');
  });
});
