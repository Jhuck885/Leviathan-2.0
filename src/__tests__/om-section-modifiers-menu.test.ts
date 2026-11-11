// @vitest-environment jsdom
// The Section / Data modifiers menu that replaces the row of section buttons: items, groups, per-section
// availability, the locked Attachment Index item, keyboard and closing, and the handlers each item calls
// (the same calls, with the same payloads, as the buttons it replaces).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { SectionMediaControls } from '@/components/SectionMediaControls';
import { OmFieldBlock } from '@/components/OmFieldBlock';
import { CustomSectionsBlock } from '@/components/CustomSectionsBlock';
import { SoloPageCard } from '@/components/OmBuilderCanvas';
import type { CustomSection } from '@/components/OmSectionInsert';
import type { SectionMedia, SectionTable } from '@/lib/om-media';
import { chooseSectionItem, itemLabel, sectionMenuButton, sectionMenuEnabled, sectionMenuItems, sectionMenuLabels } from './fixtures/section-menu';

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
const rerender = (el: React.ReactElement) => act(async () => root!.render(el));
const empty = (): SectionMedia => ({ images: [], tables: [], alerts: [] });
const key = (el: Element, k: string) =>
  act(async () => {
    el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));
  });
const focused = () => (document.activeElement?.textContent || '').trim();

const SECTION_LIST = ['Page before', 'Text box', 'Page after', 'Add section', 'Attachment index (TOC)'];
const DATA_LIST = ['Safety alert', 'Safety legend', 'Figure', 'Data table', 'Info table', 'Image table'];

function controls(extra: Record<string, unknown> = {}, onChange: (m: SectionMedia) => void = () => {}) {
  const calls: string[] = [];
  const sectionItems = ['Page before', 'Text box', 'Page after', 'Add section'].map((label) => ({ label, onSelect: () => calls.push(label) }));
  const el = createElement(SectionMediaControls, { media: empty(), onChange, sectionItems, ...extra } as never);
  return { el, calls };
}

describe('Section / Data modifiers button and menu', () => {
  it('one blue outline button replaces the row; the menu has the two groups in VERT order, headers are not items', async () => {
    const { el } = controls();
    const host = await mount(el);
    const btn = sectionMenuButton(host)!;
    expect(btn.textContent).toBe('Section / Data modifiers');
    expect(btn.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
    expect(btn.getAttribute('aria-haspopup')).toBe('menu');
    expect(btn.getAttribute('aria-expanded')).toBe('false');
    expect(btn.className).toContain('border-[#1565A3]');
    expect(btn.className).toContain('text-[#1565A3]');
    expect(btn.className).toContain('rounded');
    // none of the old buttons are left in the row
    const old = [...host.querySelectorAll('button')].map((b) => (b.textContent || '').trim());
    expect(old).toEqual(['Section / Data modifiers']);
    // the same classes the section buttons had: the toolbar's secondary button
    for (const c of ['text-[11px]', 'font-semibold', 'px-2.5', 'py-1', 'rounded', 'border', 'bg-white']) expect(btn.classList).toContain(c);

    const items = await sectionMenuItems(host);
    expect(btn.getAttribute('aria-expanded')).toBe('true');
    const menu = host.querySelector('[role="menu"]')!;
    expect(menu.getAttribute('aria-label')).toBe('Section / Data modifiers');
    const groups = [...menu.querySelectorAll('[role="group"]')];
    expect(groups.map((g) => document.getElementById(g.getAttribute('aria-labelledby')!)?.textContent)).toEqual(['Section modifiers', 'Data insert']);
    expect(groups.map((g) => [...g.querySelectorAll('[role="menuitem"]')].map((b) => (b.textContent || '').trim()))).toEqual([SECTION_LIST, DATA_LIST]);
    expect(items.map((b) => b.textContent)).toEqual([...SECTION_LIST, ...DATA_LIST]);
    // headers are text, not buttons or items
    for (const g of groups) {
      const head = document.getElementById(g.getAttribute('aria-labelledby')!)!;
      expect(head.tagName).toBe('DIV');
      expect(head.getAttribute('role')).toBe('presentation');
      expect(head.hasAttribute('tabindex')).toBe(false);
      expect(head.className).toContain('uppercase');
      expect(head.className).toContain('text-gray-500');
    }
    // a thin divider between the two groups, none above the first
    expect(groups[0].className).not.toContain('border-t');
    expect(groups[1].className).toContain('border-t');
    // items line up with the group labels (no check column) and keyboard focus shows a blue bar
    for (const b of items) {
      expect(b.querySelector('span[aria-hidden]')).toBeNull();
      expect(b.className).toContain('focus-visible:shadow-[inset_3px_0_0_#1565A3]');
    }
  });

  it('the table menus keep their check column and focus style', async () => {
    const { TableMenu } = await import('@/components/TableMenu');
    const host = await mount(createElement(TableMenu, { label: 'Table options', items: [{ label: 'Rename', onSelect: () => {} }] }));
    await act(async () => (host.querySelector('button[aria-haspopup="menu"]') as HTMLButtonElement).click());
    const b = host.querySelector('[role="menuitem"]') as HTMLButtonElement;
    expect(b.querySelector('span[aria-hidden]')).not.toBeNull();
    expect(b.className).not.toContain('focus-visible');
  });

  it('section items call the section handlers; data items do what their buttons did', async () => {
    const seen: SectionMedia[] = [];
    const { el, calls } = controls({}, (m) => seen.push(m));
    const host = await mount(el);
    for (const label of ['Page before', 'Text box', 'Page after', 'Add section']) await chooseSectionItem(host, label);
    expect(calls).toEqual(['Page before', 'Text box', 'Page after', 'Add section']);

    // Safety alert opens the alert editor (as the + Add Safety Alert button did)
    await chooseSectionItem(host, 'Safety alert');
    const save = [...host.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Add Safety Alert');
    expect(save).toBeTruthy();
    await act(async () => save!.click());
    expect(seen.at(-1)!.alerts).toHaveLength(1);

    // Safety legend sets the section legend flag
    await chooseSectionItem(host, 'Safety legend');
    expect(seen.at(-1)!.safetyLegend).toBe(true);

    // Figure opens the image file chooser (the same hidden input the old button clicked)
    const pick = vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(function (this: HTMLInputElement) {
      expect(this.type).toBe('file');
      expect(this.accept).toBe('image/*');
    });
    await chooseSectionItem(host, 'Figure');
    expect(pick).toHaveBeenCalledTimes(1);

    // Data table / Info table open the new-table editor for that kind
    for (const [label, variant] of [['Data table', 'grid'], ['Info table', 'info']] as const) {
      await chooseSectionItem(host, label);
      const add = [...host.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Add Table')!;
      await act(async () => add.click());
      const t = seen.at(-1)!.tables.at(-1) as SectionTable;
      expect(t.variant || 'grid').toBe(variant);
    }

    // Image table inserts immediately as a grid with Image and Description.
    await chooseSectionItem(host, 'Image table');
    const imageTbl = seen.at(-1)!.tables.at(-1) as SectionTable;
    expect(imageTbl.variant || 'grid').toBe('grid');
    expect(imageTbl.headers).toEqual(['Image', 'Description']);
    expect(imageTbl.imageCols).toEqual([true, false]);
    expect(imageTbl.cellImages).toBeUndefined();
    expect(imageTbl.rows).toEqual([['', '']]);

    // Attachment index (TOC) adds the index table (to the section's media as passed in: no tables)
    await chooseSectionItem(host, 'Attachment index (TOC)');
    expect(seen.at(-1)!.tables.map((t) => t.variant)).toEqual(['toc']);
  });

  it('per-section availability: unavailable items stay listed, off, with the reason (legend, tables, an open editor)', async () => {
    const reasonOf = async (host: HTMLElement, label: string) => {
      const b = (await sectionMenuItems(host)).find((x) => itemLabel(x) === label)!;
      const out = { aria: b.getAttribute('aria-disabled'), title: b.title, text: b.textContent, focusable: !b.disabled };
      await act(async () => sectionMenuButton(host)!.click());
      return out;
    };
    const legend: [Record<string, unknown>, string][] = [
      [{ templateLegend: true }, 'Safety legend is printed here by the template. No need to add it.'],
      [{ legendDropped: true }, 'This section does not print. Add the safety legend to a section that prints.'],
      [{ media: { ...empty(), safetyLegend: true } }, 'Safety legend is already in this section. Edit or remove the one here.'],
    ];
    for (const [extra, why] of legend) {
      const host = await mount(controls(extra).el);
      expect(await sectionMenuLabels(host)).toEqual([...SECTION_LIST, ...DATA_LIST]);
      expect(await sectionMenuEnabled(host)).toEqual([...SECTION_LIST, ...DATA_LIST.filter((l) => l !== 'Safety legend')]);
      expect(await reasonOf(host, 'Safety legend')).toEqual({ aria: 'true', title: why, text: 'Safety legend' + why, focusable: true });
      act(() => root!.unmount());
      root = null;
    }
    let host = await mount(controls({ hideTableAdd: true }).el);
    expect(await sectionMenuLabels(host)).toEqual([...SECTION_LIST, ...DATA_LIST]);
    expect(await sectionMenuEnabled(host)).toEqual(['Page before', 'Text box', 'Page after', 'Add section', 'Safety alert', 'Safety legend', 'Figure']);
    expect((await reasonOf(host, 'Data table')).title).toBe('Tables are off in this section. Add the table in another section.');
    act(() => root!.unmount());
    root = null;
    // While the alert (or a table) editor is open the section's own items still work; the rest wait for it.
    host = await mount(controls().el);
    await chooseSectionItem(host, 'Safety alert');
    expect(await sectionMenuEnabled(host)).toEqual(['Page before', 'Text box', 'Page after', 'Add section']);
    expect((await reasonOf(host, 'Figure')).title).toBe('Another editor is open. Finish or cancel it first.');
    act(() => root!.unmount());
    root = null;
    const hmi = vi.fn();
    host = await mount(controls({ showHmiPlateAdd: true, onAddHmiPlate: hmi }).el);
    expect(await sectionMenuLabels(host)).toEqual([...SECTION_LIST, ...DATA_LIST, 'Add HMI plate']);
    await chooseSectionItem(host, 'Add HMI plate');
    expect(hmi).toHaveBeenCalledTimes(1);
    // without the handler there is no HMI item, as there was no button
    await rerender(controls({ showHmiPlateAdd: true }).el);
    expect(await sectionMenuLabels(host)).not.toContain('Add HMI plate');
    // a full-page table (editorOnly) or the cover's tables-only list keep their own controls
    await rerender(controls({ editorOnly: true }).el);
    expect(sectionMenuButton(host)).toBeUndefined();
    await rerender(controls({ tablesOnly: true }).el);
    expect(sectionMenuButton(host)).toBeUndefined();
    expect([...host.querySelectorAll('button')].map((b) => b.textContent?.trim())).toContain('+ Add Table');
  });

  it('a locked Attachment Index: the item is off with its reason, reachable by the keyboard, and adds nothing', async () => {
    const locked: SectionTable = { id: 'toc_l', title: '', variant: 'toc', headers: ['Attachment', 'Page'], rows: [['A', '1']], rowKinds: ['data'], locked: true };
    const seen: SectionMedia[] = [];
    const host = await mount(controls({ media: { ...empty(), tables: [locked], blockOrder: [{ kind: 'table', id: 'toc_l' }] } }, (m) => seen.push(m)).el);
    const why = 'Attachment index is locked. Unlock it to add a row.';
    const item = (await sectionMenuItems(host)).find((b) => itemLabel(b) === 'Attachment index (TOC)')!;
    expect(item.getAttribute('aria-disabled')).toBe('true');
    expect(item.disabled).toBe(false);
    expect(item.title).toBe(why);
    expect(item.textContent).toBe('Attachment index (TOC)' + why);
    // choosing it does nothing and the menu stays open
    await act(async () => item.click());
    expect(seen).toEqual([]);
    expect(host.querySelector('[role="menu"]')).not.toBeNull();
    // keyboard: Add section -> ArrowDown lands on the off item (it says why), then on Safety alert
    const addSection = (await sectionMenuItems(host)).find((b) => b.textContent === 'Add section')!;
    addSection.focus();
    await key(addSection, 'ArrowDown');
    expect(document.activeElement).toBe(item);
    await key(item, 'ArrowDown');
    expect(focused()).toBe('Safety alert');
  });

  it('one fixed width in every state; a focused off item gets a gray bar and no blue tint, a working item the blue bar', async () => {
    const menuClass = (host: HTMLElement) => host.querySelector('[role="menu"]')!.className.split(/\s+/);
    const open = await mount(controls().el);
    await sectionMenuItems(open);
    const openCls = menuClass(open);
    expect(openCls).toContain('w-[290px]');
    expect(openCls.some((c) => c.startsWith('min-w-'))).toBe(false);
    const active = (await sectionMenuItems(open)).find((b) => itemLabel(b) === 'Safety alert')!;
    expect(active.className).toContain('focus-visible:bg-blue-50');
    expect(active.className).toContain('focus-visible:shadow-[inset_3px_0_0_#1565A3]');
    act(() => root!.unmount());
    root = null;
    const locked: SectionTable = { id: 'toc_l', title: '', variant: 'toc', headers: ['Attachment', 'Page'], rows: [['A', '1']], rowKinds: ['data'], locked: true };
    const host = await mount(controls({ media: { ...empty(), tables: [locked], blockOrder: [{ kind: 'table', id: 'toc_l' }] } }).el);
    const off = (await sectionMenuItems(host)).find((b) => itemLabel(b) === 'Attachment index (TOC)')!;
    expect(menuClass(host)).toEqual(openCls);
    expect(off.className).toContain('focus-visible:shadow-[inset_3px_0_0_#9CA3AF]');
    expect(off.className).not.toContain('#1565A3');
    expect(off.className).not.toContain('bg-blue');
    off.focus();
    expect(document.activeElement).toBe(off);
  });

  it('keyboard: ArrowDown opens on the first item; arrows wrap, Home/End jump, headers are skipped; Esc closes and refocuses the button', async () => {
    const { el, calls } = controls();
    const host = await mount(el);
    const btn = sectionMenuButton(host)!;
    btn.focus();
    await key(btn, 'ArrowDown');
    expect(btn.getAttribute('aria-expanded')).toBe('true');
    expect(focused()).toBe('Page before');
    const menu = host.querySelector('[role="menu"]')!;
    await key(menu, 'ArrowUp');
    expect(focused()).toBe('Image table');
    await key(menu, 'Home');
    expect(focused()).toBe('Page before');
    for (let i = 0; i < 5; i += 1) await key(menu, 'ArrowDown');
    expect(focused()).toBe('Safety alert'); // past the Data insert header
    await key(menu, 'ArrowUp');
    expect(focused()).toBe('Attachment index (TOC)');
    await key(menu, 'End');
    expect(focused()).toBe('Image table');
    await key(menu, 'ArrowDown');
    expect(focused()).toBe('Page before');
    await key(menu, 'Escape');
    expect(host.querySelector('[role="menu"]')).toBeNull();
    expect(btn.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(btn);
    // Enter/Space on a focused item is the button's own click: the item runs and focus is back on the button
    await key(btn, 'ArrowDown');
    await key(host.querySelector('[role="menu"]')!, 'ArrowDown');
    await act(async () => (document.activeElement as HTMLButtonElement).click());
    expect(calls).toEqual(['Text box']);
    expect(host.querySelector('[role="menu"]')).toBeNull();
    expect(document.activeElement).toBe(btn);
    // Tab closes without running anything
    await key(btn, 'ArrowDown');
    await key(host.querySelector('[role="menu"]')!, 'Tab');
    expect(host.querySelector('[role="menu"]')).toBeNull();
    expect(calls).toEqual(['Text box']);
  });

  it('a click outside closes the menu; a click on the button toggles it', async () => {
    const { el, calls } = controls();
    const host = await mount(el);
    const btn = sectionMenuButton(host)!;
    await act(async () => btn.click());
    expect(host.querySelector('[role="menu"]')).not.toBeNull();
    await act(async () => {
      document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    });
    expect(host.querySelector('[role="menu"]')).toBeNull();
    expect(btn.getAttribute('aria-expanded')).toBe('false');
    await act(async () => btn.click());
    await act(async () => btn.click());
    expect(host.querySelector('[role="menu"]')).toBeNull();
    expect(calls).toEqual([]);
  });
});

describe('the section hosts pass their own items, with the old payloads', () => {
  const pageBefore = (num: string, content = true) => ({ sectionNum: '0', title: '', level: 1, ...(content ? { content: '' } : {}), page: true, insertBefore: num });
  const pageAfter = (num: string, content = true) => ({ sectionNum: '0', title: '', level: 1, ...(content ? { content: '' } : {}), page: true, insertAfter: num });

  it('fixed section (OmFieldBlock): page before/after payloads, Text box adds a bordered box, Add section opens the same form', async () => {
    const added: unknown[] = [];
    const media: SectionMedia[] = [];
    const host = await mount(
      createElement(OmFieldBlock, {
        id: 's5_13', label: '5.13 RO Cleaning Log Sheet', value: '', onChange: () => {}, mediaMap: {}, sectionNum: '5.13',
        onMediaChange: (_: string, m: SectionMedia) => media.push(m), onAddSection: (d: unknown) => added.push(d),
        projectType: 'TRT', major: 5, isFixed: true, onRename: () => {}, fixedNums: ['5.13'], existingCustoms: [],
      } as never)
    );
    expect(await sectionMenuLabels(host)).toEqual([...SECTION_LIST, ...DATA_LIST]);
    await chooseSectionItem(host, 'Page before');
    await chooseSectionItem(host, 'Page after');
    expect(added).toEqual([pageBefore('5.13'), pageAfter('5.13')]);
    await chooseSectionItem(host, 'Text box');
    expect(media.at(-1)!.textBoxes).toEqual([expect.objectContaining({ content: '', border: true })]);
    expect(host.textContent).not.toContain('Add section after 5.13');
    await chooseSectionItem(host, 'Add section');
    expect(host.textContent).toContain('Add section after 5.13');
    // the panel keeps its level and custom choices; Text box and Page are in the menu instead
    const modes = [...host.querySelectorAll('button')].map((b) => b.textContent?.trim());
    expect(modes).toEqual(expect.arrayContaining(['Customize…']));
    expect(modes).not.toContain('Text box');
    expect(modes).not.toContain('Page');
    const cancel = [...host.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Cancel')!;
    await act(async () => cancel.click());
    expect(host.textContent).not.toContain('Add section after 5.13');
    // the form's own + Add Section button is not shown next to the menu
    expect([...host.querySelectorAll('button')].some((b) => b.textContent?.trim() === 'Add section')).toBe(false);
  });

  it('custom section (CustomSectionsBlock): payloads per section, Add section opens only that section\'s form', async () => {
    const added: unknown[] = [];
    const media: Record<string, SectionMedia> = {};
    const sections = [
      { id: 'c1', sectionNum: '5.12', title: 'RO Maintenance Schedule', level: 2, content: '' },
      { id: 'c2', sectionNum: '5.13', title: 'RO Cleaning Log Sheet', level: 2, content: '' },
    ] as CustomSection[];
    const host = await mount(
      createElement(CustomSectionsBlock, {
        major: 5, fixedNums: [], fixed: [], sections, onChange: () => {}, mediaMap: {},
        onMediaChange: (k: string, m: SectionMedia) => (media[k] = m), projectType: 'TRT', onAddSection: (d: unknown) => added.push(d),
      } as never)
    );
    const c2 = host.querySelector('[data-om-section="c2"]')!;
    expect(await sectionMenuLabels(c2)).toEqual([...SECTION_LIST, ...DATA_LIST]);
    await chooseSectionItem(c2, 'Page before');
    await chooseSectionItem(c2, 'Page after');
    // a custom section's pages store its id (PR #84 r4: its number can equal a template section's)
    expect(added).toEqual([pageBefore('c2', false), pageAfter('c2', false)]);
    await chooseSectionItem(c2, 'Text box');
    expect(media.c2.textBoxes).toEqual([expect.objectContaining({ content: '', align: 'left', border: true })]);
    await chooseSectionItem(c2, 'Add section');
    expect(host.textContent).toContain('Add section after 5.13');
    expect(host.textContent).not.toContain('Add section after 5.12');
    expect(c2.textContent).toContain('Add section after 5.13');
  });

  it('full page (SoloPageCard): page before/text box/page after only, with the old calls', async () => {
    const beside: string[] = [];
    const media: SectionMedia[] = [];
    const host = await mount(
      createElement(SoloPageCard, {
        page: { id: 'p1', sectionNum: '0', title: '', level: 1, content: '', page: true, insertAfter: '5.12' },
        media: empty(), projectType: 'TRT', onMediaChange: (m: SectionMedia) => media.push(m), onPatch: () => {}, onRemove: () => {},
        onAddBeside: (side: 'before' | 'after') => beside.push(side),
      } as never)
    );
    expect(await sectionMenuLabels(host)).toEqual([...SECTION_LIST, ...DATA_LIST]);
    const add = (await sectionMenuItems(host)).find((b) => itemLabel(b) === 'Add section')!;
    expect(add.getAttribute('aria-disabled')).toBe('true');
    expect(add.title).toBe('Full pages have no sections under them. Use Page before or Page after.');
    await act(async () => sectionMenuButton(host)!.click());
    await chooseSectionItem(host, 'Page before');
    await chooseSectionItem(host, 'Page after');
    expect(beside).toEqual(['before', 'after']);
    await chooseSectionItem(host, 'Text box');
    const m = media.at(-1)!;
    expect(m.textBoxes).toEqual([expect.objectContaining({ content: '', align: 'left', border: true })]);
    expect(m.pageFlow!.at(-1)).toEqual({ kind: 'box', id: m.textBoxes![0].id });
  });
});

describe('Add Section panel', () => {
  it('opened on its own (the + Add Section block under a major) it still offers Text box and Page', async () => {
    const { OmSectionInsert } = await import('@/components/OmSectionInsert');
    const host = await mount(createElement(OmSectionInsert, { major: 5, fixedNums: [], existing: [], onAdd: () => {} }));
    const open = [...host.querySelectorAll('button')].find((b) => b.textContent?.startsWith('+ Add Section'))!;
    await act(async () => open.click());
    const modes = [...host.querySelectorAll('button')].map((b) => b.textContent?.trim());
    expect(modes).toEqual(expect.arrayContaining(['Customize…', 'Text box', 'Page']));
  });
});
