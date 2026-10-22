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
  { id: 's4_3', num: '4.3', title: 'Filters', depth: 2 },
  { id: 's5', num: '5', title: 'Maintenance', depth: 1 },
];

describe('OmRestoreRemoved', () => {
  it('shows nothing when no section is removed', async () => {
    const host = await mount(createElement(OmRestoreRemoved, { items: [], onRestore: () => {} }));
    expect(host.innerHTML).toBe('');
  });

  it('Restore removed (n) opens the list: every removed section with its number and name', async () => {
    const host = await mount(createElement(OmRestoreRemoved, { items: ITEMS, onRestore: () => {} }));
    const toggle = button(host, /^Restore removed \(4\)/)!;
    expect(toggle).toBeTruthy();
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(host.querySelectorAll('[data-om-removed]').length).toBe(0);
    await click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    const rows = [...host.querySelectorAll('[data-om-removed]')];
    expect(rows.map((r) => r.getAttribute('data-om-removed'))).toEqual(['s2', 's2_1', 's4_3', 's5']);
    expect(rows.map((r) => r.querySelector('span')!.textContent)).toEqual(['2Operation and Alarms', '2.1Door Switch', '4.3Filters', '5Maintenance']);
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
    expect(onRestore).toHaveBeenLastCalledWith(['s2', 's2_1', 's4_3', 's5'], true);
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

  it('Designer r2: number muted gray #4A4A4A, title in ink; level-1 rows semibold with 8px above (not the first)', async () => {
    const host = await mount(createElement(OmRestoreRemoved, { items: ITEMS, onRestore: () => {} }));
    await click(button(host, /^Restore removed/));
    const rows = [...host.querySelectorAll('[data-om-removed]')] as HTMLElement[];
    rows.forEach((r) => {
      const label = r.querySelector('span')!;
      expect(label.className).toContain('text-[#2B2B2B]');
      expect(label.querySelector('span')!.className).toContain('text-[#4A4A4A]');
      expect(label.querySelector('span')!.className).not.toContain('font-semibold');
    });
    const semibold = rows.map((r) => r.querySelector('span')!.className.includes('font-semibold'));
    expect(semibold).toEqual([true, false, false, true]);
    expect(rows.map((r) => r.style.marginTop)).toEqual(['', '', '', '8px']);
  });
});

describe('OmRestoreRemoved: parent heading rows (Designer r3)', () => {
  const WITH_HEAD = [
    { id: 's1_2', num: '1.2', title: 'Disclaimer and Limitations', depth: 2 },
    { id: 'parent:1.3', num: '1.3', title: 'Safety Information', depth: 2, heading: true },
    { id: 's1_3_1', num: '1.3.1', title: 'Safety Instructions', depth: 3 },
    { id: 's4', num: '4', title: 'Operation', depth: 1 },
    { id: 'parent:4.1', num: '4.1', title: 'RO Control Panel Components', depth: 2, heading: true },
    { id: 's4_1_1', num: '4.1.1', title: 'Conductivity Sensor', depth: 3 },
  ];
  it('a heading row shows like any row, with Restore; the count and Restore all are sections only', async () => {
    const onRestore = vi.fn();
    const host = await mount(createElement(OmRestoreRemoved, { items: WITH_HEAD, onRestore }));
    const toggle = button(host, /^Restore removed \(4\)/);
    expect(toggle).toBeTruthy();
    await click(toggle);
    const rows = [...host.querySelectorAll('[data-om-removed]')] as HTMLElement[];
    expect(rows.map((r) => r.querySelector('span')!.textContent)).toEqual([
      '1.2Disclaimer and Limitations', '1.3Safety Information', '1.3.1Safety Instructions', '4Operation', '4.1RO Control Panel Components', '4.1.1Conductivity Sensor',
    ]);
    // At its level: 1.3 indented like 1.2, 1.3.1 one step further; number gray, title ink.
    expect(rows.map((r) => r.style.paddingLeft)).toEqual(['22px', '22px', '34px', '10px', '22px', '34px']);
    expect(rows[1].querySelector('span')!.className).toContain('text-[#2B2B2B]');
    expect(rows[1].querySelector('span span')!.className).toContain('text-[#4A4A4A]');
    await click(host.querySelector('[aria-label="Restore 1.3 Safety Information"]'));
    expect(onRestore).toHaveBeenLastCalledWith(['parent:1.3']);
    await click(button(host, 'Restore all'));
    expect(onRestore).toHaveBeenLastCalledWith(['s1_2', 's1_3_1', 's4', 's4_1_1'], true);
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
    expect(button(host, /^Restore removed \(4\)/)).toBeTruthy();
    expect(host.textContent).toContain('3 removed.');
    expect(host.textContent).not.toContain('They are not listed here');
  });

  it("after Restore all the status line reads 'Restored N sections · Undo' and Undo calls back", async () => {
    const onUndo = vi.fn();
    const host = await mount(
      createElement(OmStripToIntro, {
        hiddenCount: 0,
        onKeepIntro: () => {},
        onRemoveAll: () => {},
        hiddenIds: [],
        restoredAll: { count: 74, onUndo },
      })
    );
    const status = host.querySelector('[role="status"]')!;
    expect(status.textContent).toBe('Restored 74 sections · Undo');
    expect(host.textContent).not.toContain('Confirm before delete');
    const confirm = vi.spyOn(window, 'confirm');
    await click(button(host, 'Undo'));
    expect(onUndo).toHaveBeenCalledTimes(1);
    expect(confirm).not.toHaveBeenCalled();
    act(() => root?.unmount());
    root = null;
    const one = await mount(
      createElement(OmStripToIntro, { hiddenCount: 0, onKeepIntro: () => {}, onRemoveAll: () => {}, restoredAll: { count: 1, onUndo } })
    );
    expect(one.querySelector('[role="status"]')!.textContent).toBe('Restored 1 section · Undo');
  });

  it('without it, the panel reads as on main', async () => {
    const host = await mount(
      createElement(OmStripToIntro, { hiddenCount: 3, onKeepIntro: () => {}, onRemoveAll: () => {}, hiddenIds: ['s2'] })
    );
    expect(host.textContent).toContain('Removed sections stay off the page. They are not listed here.');
    expect(button(host, /^Restore removed/)).toBeUndefined();
  });
});
