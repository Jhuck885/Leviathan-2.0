// @vitest-environment jsdom
// One section row for every section (Designer D-P0-3, WET is the reference) with Rename and Delete in
// the row's ⋯ menu (D-P1-6 section-bar part): fixed (template) sections, custom sections and the
// template major bars all render OmSectionRow, with the same controls in the same order. A control a
// section can't use is shown disabled with its reason, never left out. Editor only.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { OmFieldBlock } from '@/components/OmFieldBlock';
import { CustomSectionsBlock } from '@/components/CustomSectionsBlock';
import { FIXED_LEVEL_REASON, FIXED_MOVE_REASON } from '@/components/OmSectionRow';
import { getOmTemplate } from '@/lib/om-template';
import type { CustomSection } from '@/components/OmSectionInsert';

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
const rowOf = (host: HTMLElement, id: string) => host.querySelector<HTMLElement>(`[data-om-section="${id}"] [data-om-section-row]`)!;
const controls = (row: HTMLElement) =>
  [...row.querySelectorAll<HTMLButtonElement>('[data-om-section-controls] button')].map((b) => b.getAttribute('aria-label') || b.textContent!.trim());
const find = (row: HTMLElement, text: string) =>
  [...row.querySelectorAll<HTMLButtonElement>('button')].find((b) => (b.getAttribute('aria-label') || b.textContent!.trim()) === text)!;
const click = async (el: Element) => {
  await act(async () => el.dispatchEvent(new MouseEvent('click', { bubbles: true })));
};
const menuItem = (label: string) => [...document.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')].find((b) => b.textContent!.startsWith(label))!;

const fixedField = (extra: object = {}) =>
  createElement(OmFieldBlock, {
    id: 's5_13', label: '5.13 RO Cleaning Log Sheet', value: '', onChange: () => {}, mediaMap: {}, onMediaChange: () => {},
    projectType: 'PS', major: 5, sectionNum: '5.13', fixedNums: ['5.13'], existingCustoms: [], onAddSection: () => {},
    isFixed: true, sectionTitle: 'RO Cleaning Log Sheet', onToggleLandscape: () => {}, ...extra,
  } as never);

const customBlock = (sections: CustomSection[], extra: object = {}) => {
  const tpl = getOmTemplate('TRT', { wetTemplateId: 'plh-goby' } as never);
  return createElement(CustomSectionsBlock, {
    major: 5, fixedNums: [], fixed: tpl.fixed, sections, onChange: () => {}, mediaMap: {}, onMediaChange: () => {},
    projectType: 'TRT', onAddSection: () => {}, onToggleLandscape: () => {}, onMoveCustom: () => {}, canMoveCustom: () => true, ...extra,
  } as never);
};
const custom = (over: Partial<CustomSection> = {}) => ({ id: 'c2', sectionNum: '5.13', title: 'RO Cleaning Log Sheet', level: 2, content: '', ...over }) as CustomSection;

describe('one section row', () => {
  it('a fixed (PS) section and a custom (TRT/WET) section show the same row: same bar, same controls, same order', async () => {
    const fixedHost = await mount(fixedField());
    const fixedRow = rowOf(fixedHost, 's5_13');
    const fixedControls = controls(fixedRow);
    const fixedTitle = fixedRow.querySelector('h2')!.textContent;
    act(() => root!.unmount());
    const customHost = await mount(customBlock([custom()]));
    const customRow = rowOf(customHost, 'c2');
    expect(fixedControls).toEqual(['Move up', 'Move down', 'L1', 'L2', 'L3', 'Landscape', 'More actions for section 5.13']);
    expect(controls(customRow)).toEqual(fixedControls);
    expect(customRow.querySelector('h2')!.textContent).toBe(fixedTitle);
    expect(fixedRow.style.backgroundColor).toBe(customRow.style.backgroundColor);
    // Rename and Delete are not loose in the bar any more (D-P1-6): they live in the ⋯ menu.
    expect(fixedControls).not.toContain('Rename');
    expect(fixedControls).not.toContain('Delete');
  });

  it('fixed section: ↑ ↓ and every other level are on and act in one click; its own level is pressed', async () => {
    const acted: string[] = [];
    const row = rowOf(
      await mount(fixedField({ onMove: (dir: number) => acted.push(`move ${dir}`), onLevel: (l: number) => acted.push(`L${l}`) })),
      's5_13'
    );
    for (const name of ['Move up', 'Move down', 'L1', 'L3']) {
      expect(find(row, name).disabled, name).toBe(false);
      expect(find(row, name).title).not.toBe(FIXED_MOVE_REASON);
      expect(find(row, name).title).not.toBe(FIXED_LEVEL_REASON);
      await click(find(row, name));
    }
    expect(find(row, 'L2').getAttribute('aria-pressed')).toBe('true');
    expect(acted).toEqual(['move -1', 'move 1', 'L1', 'L3']);
  });

  it('fixed level-3 section (VTMS 1.2.1): ↑ ↓ L1 L2 L4 are on; the ⋯ menu has no Make movable step', async () => {
    const acted: string[] = [];
    const host = await mount(
      fixedField({ id: 's1_2_1', label: '1.2.1 Safety', sectionNum: '1.2.1', fixedNums: ['1.2.1'], major: 1, sectionTitle: 'Safety',
        onMove: (dir: number) => acted.push(`move ${dir}`), onLevel: (l: number) => acted.push(`L${l}`) })
    );
    const row = rowOf(host, 's1_2_1');
    for (const name of ['Move up', 'Move down', 'L1', 'L2', 'L4']) {
      expect(find(row, name).disabled, name).toBe(false);
      await click(find(row, name));
    }
    expect(acted).toEqual(['move -1', 'move 1', 'L1', 'L2', 'L4']);
    await click(find(row, 'More actions for section 1.2.1'));
    expect(menuItem('Make movable')).toBeUndefined();
  });

  it('fixed section: \u22ef Rename edits the title in the bar; Enter renames', async () => {
    const renamed: string[] = [];
    const host = await mount(fixedField({ onRename: (t: string) => renamed.push(t) }));
    await click(find(rowOf(host, 's5_13'), 'More actions for section 5.13'));
    await click(menuItem('Rename'));
    const input = rowOf(host, 's5_13').querySelector<HTMLInputElement>('input')!;
    expect(input.getAttribute('aria-label')).toBe('New title for section 5.13');
    await act(async () => {
      const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
      set.call(input, '  Cleaning Log  ');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })));
    expect(renamed).toEqual(['Cleaning Log']);
  });

  it('fixed section: \u22ef Rename with an empty title keeps the old one (nothing renamed)', async () => {
    const renamed: string[] = [];
    const host = await mount(fixedField({ onRename: (t: string) => renamed.push(t) }));
    await click(find(rowOf(host, 's5_13'), 'More actions for section 5.13'));
    await click(menuItem('Rename'));
    const input = rowOf(host, 's5_13').querySelector<HTMLInputElement>('input')!;
    await act(async () => {
      const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
      set.call(input, '   ');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })));
    expect(renamed).toEqual([]);
    expect(rowOf(host, 's5_13').querySelector('input')).toBeNull();
    expect(rowOf(host, 's5_13').querySelector('h2')!.textContent).toContain('RO Cleaning Log Sheet');
  });

  it('fixed section: \u22ef Delete asks first, then deletes', async () => {
    let deleted = 0;
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    const host = await mount(fixedField({ onDelete: () => (deleted += 1) }));
    await click(find(rowOf(host, 's5_13'), 'More actions for section 5.13'));
    await click(menuItem('Delete'));
    expect(confirm).toHaveBeenCalledOnce();
    expect(deleted).toBe(1);
  });

  it('fixed section without a Delete or Rename handler: the menu items show disabled with a reason', async () => {
    const host = await mount(fixedField());
    await click(find(rowOf(host, 's5_13'), 'More actions for section 5.13'));
    expect(menuItem('Rename').getAttribute('aria-disabled')).toBe('true');
    expect(menuItem('Delete').getAttribute('aria-disabled')).toBe('true');
  });

  it('custom section: ↑↓ move it, a level button changes its level, \u22ef Rename with an empty title keeps the old title', async () => {
    const moves: [string, number][] = [];
    const levels: [string, number][] = [];
    let latest: CustomSection[] = [];
    const host = await mount(
      customBlock([custom()], {
        onMoveCustom: (id: string, d: number) => moves.push([id, d]),
        canMoveCustom: (_id: string, d: number) => d === 1,
        onChangeLevel: (id: string, l: number) => levels.push([id, l]),
        onChange: (next: CustomSection[]) => (latest = next),
      })
    );
    const row = rowOf(host, 'c2');
    expect(find(row, 'Move up').disabled).toBe(true);
    await click(find(row, 'Move down'));
    await click(find(row, 'L3'));
    expect(moves).toEqual([['c2', 1]]);
    expect(levels).toEqual([['c2', 3]]);
    await click(find(row, 'More actions for section 5.13'));
    await click(menuItem('Rename'));
    const input = rowOf(host, 'c2').querySelector<HTMLInputElement>('input')!;
    await act(async () => {
      const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
      set.call(input, '   ');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })));
    // Nothing renamed: the section keeps "RO Cleaning Log Sheet" (same as a template section).
    expect(latest).toEqual([]);
    expect(rowOf(host, 'c2').querySelector('h2')!.textContent).toContain('RO Cleaning Log Sheet');
  });

  it('a custom major shows SECTION n \u2014 title in the same row', async () => {
    const host = await mount(customBlock([custom({ id: 'm6', sectionNum: '6', title: 'Warranty', level: 1 })]));
    expect(rowOf(host, 'm6').querySelector('h2')!.textContent).toContain('SECTION 6');
    expect(find(rowOf(host, 'm6'), 'L1').getAttribute('aria-pressed')).toBe('true');
  });

  it('the canvas major bars use the same row, and a major\u2019s body has no second row', () => {
    const src = readFileSync('src/components/OmBuilderCanvas.tsx', 'utf8');
    const bar = src.slice(src.indexOf('<OmSectionRow'), src.indexOf('/>', src.indexOf('<OmSectionRow')));
    expect(bar).toContain("'data-om-major-bar': ''");
    expect(bar).toContain('confirmRemoveTemplateSection(');
    expect(bar).toContain('hideIds(ids)');
    expect(bar).toContain('onToggle: () => toggleLandscape(majorId)');
    expect(src).toMatch(/isFixed\s+rowInBar\s+sectionTitle=\{majorTitle\}/);
    expect(src).not.toMatch(/data-om-major-bar=""/);
  });

  it('rename ends once: Escape cancels without saving, Enter saves once even with the blur after it, and focus goes back to \u22ef', async () => {
    const renamed: string[] = [];
    const host = await mount(fixedField({ onRename: (t: string) => renamed.push(t) }));
    const more = () => find(rowOf(host, 's5_13'), 'More actions for section 5.13');
    const typeTitle = async (v: string) => {
      const input = rowOf(host, 's5_13').querySelector<HTMLInputElement>('input')!;
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, v);
        input.dispatchEvent(new Event('input', { bubbles: true }));
      });
      return input;
    };
    const frame = () => act(async () => new Promise((r) => requestAnimationFrame(() => r(undefined))));
    await click(more());
    await click(menuItem('Rename'));
    let input = await typeTitle('Escaped');
    await act(async () => input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
    await act(async () => input.dispatchEvent(new FocusEvent('blur')));
    await frame();
    expect(renamed).toEqual([]);
    expect(document.activeElement).toBe(more());
    await click(more());
    await click(menuItem('Rename'));
    input = await typeTitle('Saved once');
    await act(async () => input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })));
    await act(async () => input.dispatchEvent(new FocusEvent('blur')));
    await frame();
    expect(renamed).toEqual(['Saved once']);
    expect(document.activeElement).toBe(more());
  });

  it('every row control is 24 px (h-6 min-w-6); \u22ef on a dark bar gets the white 2 px focus outline; a truncated title has its full text in title', async () => {
    const host = await mount(fixedField({ onRename: () => {}, onDelete: () => {} }));
    const row = rowOf(host, 's5_13');
    for (const b of row.querySelectorAll<HTMLButtonElement>('[data-om-section-controls] button')) {
      expect(b.className).toContain('h-6');
      expect(b.className).toContain('min-w-6');
    }
    const more = find(row, 'More actions for section 5.13');
    expect(more.className).toContain('focus-visible:outline-white');
    expect(more.className).toContain('focus-visible:outline-offset-1');
    expect(more.className).not.toContain('focus-visible:ring-[#1565A3]');
    expect(row.querySelector('h2 span.truncate')!.getAttribute('title')).toBe('RO Cleaning Log Sheet');
  });

  it('a custom section has no grey label under its bar; its editor is named by number and title', async () => {
    const host = await mount(customBlock([custom()]));
    const card = host.querySelector<HTMLElement>('[data-om-section="c2"]')!;
    // The only <label> left is the toolbar's colour picker; no label repeats the number or title.
    const labels = [...card.querySelectorAll('label')].map((l) => l.textContent || '');
    expect(labels.filter((t) => /5\.13|Cleaning|Text box/.test(t))).toEqual([]);
    expect(card.textContent!.split('RO Cleaning Log Sheet')).toHaveLength(2);
    expect(card.querySelector('[role="textbox"]')!.getAttribute('aria-label')).toBe('5.13 RO Cleaning Log Sheet');
    expect([...card.querySelectorAll('h2')].map((h) => h.textContent)).toHaveLength(1);
  });

  it('a major row: the dash is its own item (even gaps), the full "Section n \u2014 title" is the tooltip', async () => {
    const host = await mount(customBlock([custom({ id: 'm6', sectionNum: '6', title: 'Warranty', level: 1 })]));
    const h2 = rowOf(host, 'm6').querySelector('h2')!;
    const parts = [...h2.children].map((c) => c.textContent);
    expect(parts.slice(0, 3)).toEqual(['SECTION 6.0', '\u2014', 'Warranty']);
    expect(h2.querySelector('span.truncate')!.getAttribute('title')).toBe('Section 6.0 \u2014 Warranty');
  });

  it('a rename that ends with a click into another editor leaves focus there, and typing lands in it (not on \u22ef)', async () => {
    const renamed: string[] = [];
    const host = await mount(fixedField({ onRename: (t: string) => renamed.push(t) }));
    const other = document.createElement('textarea');
    document.body.appendChild(other);
    await click(find(rowOf(host, 's5_13'), 'More actions for section 5.13'));
    await click(menuItem('Rename'));
    const input = rowOf(host, 's5_13').querySelector<HTMLInputElement>('input')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, 'Clicked away');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    // The click elsewhere: the other editor takes focus, the title input blurs.
    await act(async () => {
      input.focus();
      other.focus();
      input.dispatchEvent(new FocusEvent('blur'));
    });
    await act(async () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(undefined)))));
    expect(renamed).toEqual(['Clicked away']);
    expect(document.activeElement).toBe(other);
    // Typing goes to the focused element: the other editor.
    await act(async () => {
      const el = document.activeElement as HTMLTextAreaElement;
      el.value += 'xyz';
      el.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(other.value).toBe('xyz');
    other.remove();
  });

  it('a template section editor is named by number and title, like a custom one', async () => {
    const host = await mount(fixedField({}));
    const ed = host.querySelector<HTMLElement>('[data-om-section="s5_13"] [role="textbox"]')!;
    expect(ed.getAttribute('aria-label')).toBe('5.13 RO Cleaning Log Sheet');
  });
});
