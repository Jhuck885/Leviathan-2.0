// @vitest-environment jsdom
// Restore removed (n): the list, its count, Restore / Restore all calls, Designer style (action blue
// #1565A3, muted help 11px #4A4A4A, no red), and its place in the Keep Introduction panel.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { OmRestoreRemoved } from '@/components/OmRestoreRemoved';
import { OmStripToIntro } from '@/components/OmStripToIntro';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});
const mount = async (el: React.ReactElement) => {
  const host = document.createElement('div');
  document.body.appendChild(host);
  await act(async () => {
    root = createRoot(host);
    root.render(el);
  });
  return host;
};
const click = (el: Element | null | undefined) =>
  act(async () => {
    (el as HTMLElement).dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
const button = (host: HTMLElement, text: string | RegExp) =>
  [...host.querySelectorAll('button')].find((b) => (typeof text === 'string' ? b.textContent?.trim() === text : text.test(b.textContent || '')));

const ITEMS = [
  { id: 's2', num: '2', title: 'Operation and Alarms', depth: 1 },
  { id: 's2_1', num: '2.1', title: 'Door Switch', depth: 2 },
  { id: 's4_3', num: '4.4', title: 'Filters', depth: 2 },
];

describe('OmRestoreRemoved', () => {
  it('shows nothing when no section is removed', async () => {
    const host = await mount(createElement(OmRestoreRemoved, { items: [], onRestore: () => {} }));
    expect(host.innerHTML).toBe('');
  });

  it('Restore removed (n) opens the list: every removed section with its number and name', async () => {
    const host = await mount(createElement(OmRestoreRemoved, { items: ITEMS, onRestore: () => {} }));
    const toggle = button(host, /^Restore removed \(3\)/)!;
    expect(toggle).toBeTruthy();
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(host.querySelectorAll('[data-om-removed]').length).toBe(0);
    await click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    const rows = [...host.querySelectorAll('[data-om-removed]')];
    expect(rows.map((r) => r.getAttribute('data-om-removed'))).toEqual(['s2', 's2_1', 's4_3']);
    expect(rows.map((r) => r.querySelector('span')!.textContent)).toEqual(['2Operation and Alarms', '2.1Door Switch', '4.4Filters']);
    // Subsections are indented under their section.
    expect((rows[1] as HTMLElement).style.paddingLeft).toBe('22px');
    expect((rows[0] as HTMLElement).style.paddingLeft).toBe('10px');
    await click(toggle);
    expect(host.querySelectorAll('[data-om-removed]').length).toBe(0);
  });

  it('Restore restores that one section; Restore all restores every listed one', async () => {
    const onRestore = vi.fn();
    const host = await mount(createElement(OmRestoreRemoved, { items: ITEMS, onRestore }));
    await click(button(host, /^Restore removed/));
    await click(host.querySelector('[aria-label="Restore 2.1 Door Switch"]'));
    expect(onRestore).toHaveBeenLastCalledWith(['s2_1']);
    await click(button(host, 'Restore all'));
    expect(onRestore).toHaveBeenLastCalledWith(['s2', 's2_1', 's4_3']);
    expect(onRestore).toHaveBeenCalledTimes(2);
  });

  it('Designer style: small controls in action blue, muted help 11px #4A4A4A, no red', async () => {
    const host = await mount(createElement(OmRestoreRemoved, { items: ITEMS, onRestore: () => {} }));
    await click(button(host, /^Restore removed/));
    const html = host.innerHTML;
    expect(button(host, /^Restore removed/)!.className).toMatch(/text-\[11px\].*border-\[#1565A3\].*text-\[#1565A3\]/);
    expect(button(host, /^Restore removed/)!.className).toContain('bg-[#EEF4FA]');
    expect(button(host, 'Restore all')!.className).toContain('bg-[#1565A3]');
    const help = host.querySelector('p')!;
    expect(help.className).toContain('text-[11px]');
    expect(help.className).toContain('text-[#4A4A4A]');
    expect(html).not.toMatch(/red|mci-red/i);
  });
});

describe('Keep Introduction panel', () => {
  it('shows Restore removed (n) in place of "not listed here" when the builder passes it', async () => {
    const host = await mount(
      createElement(OmStripToIntro, {
        hiddenCount: 3,
        onKeepIntro: () => {},
        onRemoveAll: () => {},
        hiddenIds: ['s2', 's2_1', 's4_3'],
        restoreSlot: createElement(OmRestoreRemoved, { items: ITEMS, onRestore: () => {} }),
      })
    );
    expect(button(host, /^Restore removed \(3\)/)).toBeTruthy();
    expect(host.textContent).toContain('3 removed.');
    expect(host.textContent).not.toContain('They are not listed here');
  });

  it('without it, the panel reads as on main', async () => {
    const host = await mount(
      createElement(OmStripToIntro, { hiddenCount: 3, onKeepIntro: () => {}, onRemoveAll: () => {}, hiddenIds: ['s2'] })
    );
    expect(host.textContent).toContain('Removed sections stay off the page. They are not listed here.');
    expect(button(host, /^Restore removed/)).toBeUndefined();
  });
});
