// @vitest-environment jsdom
import * as React from 'react';
import { act, createElement, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { SectionMediaControls } from '@/components/SectionMediaControls';
import type { SectionMedia, SectionTable } from '@/lib/om-media';
import { formatRichText } from '@/lib/om-rich-text';

const g = globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean; React: typeof React; CSS?: { escape?: (s: string) => string } };
g.IS_REACT_ACT_ENVIRONMENT = true;
g.React = React;
if (!g.CSS?.escape) g.CSS = { ...(g.CSS || {}), escape: (s: string) => s };

let root: Root | null = null;
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = '';
  sessionStorage.clear();
});

const table = (over: Partial<SectionTable> = {}): SectionTable => ({
  id: 'tF',
  title: 'Table F',
  headers: ['A', 'B'],
  colWidths: [50, 50],
  rows: [['Label', ''], ['Flow rate', 'b1'], ['{b}Bold{/b} cell', '']],
  rowKinds: ['header', 'data', 'data'],
  variant: 'grid',
  ...over,
});

async function mount(tbl: SectionTable, headerBlue = '#1F58A5') {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const outside = document.createElement('button');
  outside.textContent = 'outside';
  document.body.appendChild(outside);
  const rows = () => (JSON.parse(saved[saved.length - 1]) as SectionMedia).tables[0].rows;
  const saved: string[] = [];
  function Harness() {
    const [media, setMedia] = useState<SectionMedia>({ images: [], alerts: [], tables: [tbl] });
    return createElement(SectionMediaControls, {
      media,
      headerBlue,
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
  return { host, outside, saved, rows };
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
async function click(el: Element) {
  await act(async () => {
    (el as HTMLElement).click();
    await tick();
  });
}
const field = (host: HTMLElement, r: number, c: number) => host.querySelector(`[data-om-cell="${r}:${c}"]`)!.querySelector<HTMLTextAreaElement>('textarea')!;
const menu = () => document.querySelector<HTMLElement>('[role=menu]');
const items = () => [...(menu()?.querySelectorAll<HTMLButtonElement>('[role^=menuitem]') || [])];
const name = (b: Element) => b.getAttribute('aria-label') || (b.textContent || '').replace(/^✓/, '').replace(/(Ctrl\+|⌘)[BIU]$/, '');
const item = (label: string) => items().find((b) => name(b).startsWith(label))!;
const picker = () => document.querySelector<HTMLElement>('[data-om-color-picker]');

async function openCellMenu(el: HTMLTextAreaElement, start?: number, end?: number) {
  await focus(el);
  if (start !== undefined) el.setSelectionRange(start, end ?? start);
  await key(el, { key: 'F10', shiftKey: true });
}

describe('in-cell text formatting: Cell options', () => {
  it('puts the Text group first, then Align, then Add choice and Merge', async () => {
    const { host } = await mount(table());
    await openCellMenu(field(host, 1, 0));
    const labels = items().map(name);
    expect(labels).toEqual([
      'Bold',
      'Italic',
      'Underline',
      'Text color, Default',
      'Clear formattingNo formatting',
      'Align left',
      'Align center',
      'Align right',
      'Add choice',
      'Merge with cell below',
    ]);
    expect(menu()!.querySelectorAll('[role=separator]')).toHaveLength(2);
    expect(menu()!.querySelector('[id$="-note"]')?.textContent).toBe('Applies to whole cell');
    expect(item('Bold').getAttribute('aria-keyshortcuts')).toBe('Control+B');
    expect(item('Bold').textContent).toContain('Ctrl+B');
  });

  it('says "Applies to selected text" with a selection, and keeps it after a command', async () => {
    const { host, rows } = await mount(table());
    const el = field(host, 1, 0);
    await openCellMenu(el, 5, 9);
    expect(menu()!.textContent).toContain('Applies to selected text');
    await click(item('Bold'));
    expect(rows()[1][0]).toBe('Flow {b}rate{/b}');
    expect(document.activeElement).toBe(el);
    expect(el.value.slice(el.selectionStart, el.selectionEnd)).toBe('rate');
    await key(el, { key: 'F10', shiftKey: true });
    expect(item('Bold').getAttribute('aria-checked')).toBe('true');
  });

  it('a partly bold cell shows no check; Bold makes all of it bold, then off', async () => {
    const { host, rows } = await mount(table());
    const el = field(host, 2, 0);
    await openCellMenu(el);
    expect(item('Bold').getAttribute('aria-checked')).toBe('false');
    await click(item('Bold'));
    expect(rows()[2][0]).toBe('{b}Bold cell{/b}');
    await key(el, { key: 'F10', shiftKey: true });
    expect(item('Bold').getAttribute('aria-checked')).toBe('true');
    await click(item('Bold'));
    expect(rows()[2][0]).toBe('Bold cell');
  });

  it('Clear formatting says "No formatting" when there is none, and keeps alignment', async () => {
    const { host, rows, saved } = await mount(table({ cellAlign: [[], [], ['center', 'left']] }));
    await openCellMenu(field(host, 1, 0));
    expect(item('Clear formatting').getAttribute('aria-disabled')).toBe('true');
    expect(item('Clear formatting').textContent).toContain('No formatting');
    await key(menu()!, { key: 'Escape' });
    await openCellMenu(field(host, 2, 0));
    await click(item('Clear formatting'));
    expect(rows()[2][0]).toBe('Bold cell');
    expect((JSON.parse(saved[saved.length - 1]) as SectionMedia).tables[0].cellAlign?.[2]?.[0]).toBe('center');
  });

  it('Ctrl+B/I/U toggle in a cell and are announced politely', async () => {
    const { host, rows } = await mount(table());
    const el = field(host, 1, 0);
    await focus(el);
    el.setSelectionRange(0, 4);
    const ev = new KeyboardEvent('keydown', { key: 'b', ctrlKey: true, bubbles: true, cancelable: true });
    await act(async () => {
      el.dispatchEvent(ev);
      await tick();
    });
    expect(ev.defaultPrevented).toBe(true);
    expect(rows()[1][0]).toBe('{b}Flow{/b} rate');
    const live = host.querySelector('[data-cell-format-status]')!;
    expect(live.getAttribute('aria-live')).toBe('polite');
    expect(live.textContent?.trim()).toBe('Bold on, selected text');
    el.setSelectionRange(3, 3);
    await key(el, { key: 'i', metaKey: true });
    expect(rows()[1][0]).toBe('{b}{i}Flow{/i}{/b}{i} rate{/i}');
    expect(live.textContent?.trim()).toBe('Italic on, whole cell');
    await key(el, { key: 'u', ctrlKey: true });
    await key(el, { key: 'u', ctrlKey: true });
    expect(live.textContent?.trim()).toBe('Underline off, whole cell');
  });

  it('header-label rows keep Bold and show Text color disabled with "Not on header rows"', async () => {
    const { host } = await mount(table());
    const label = host.querySelector('[data-om-cell="0:-1"]')!.querySelector<HTMLElement>('textarea, input')!;
    await focus(label);
    await key(label, { key: 'F10', shiftKey: true });
    expect(item('Bold')).toBeTruthy();
    expect(item('Text color').getAttribute('aria-disabled')).toBe('true');
    expect(item('Text color').textContent).toContain('Not on header rows');
  });
});

describe('in-cell text formatting: the colour picker', () => {
  it('WET: names swatches, disables Teal and Cool gray in cells, shows the B&W note; a swatch applies', async () => {
    const { host, rows } = await mount(table());
    const el = field(host, 1, 0);
    await openCellMenu(el, 0, 4);
    await click(item('Text color'));
    const p = picker()!;
    expect(p.getAttribute('role')).toBe('dialog');
    const sw = [...p.querySelectorAll<HTMLButtonElement>('[data-swatch]')];
    expect(sw.map((b) => b.getAttribute('aria-label'))).toEqual(['Ink', 'Teal', 'Deep blue', 'Red', 'Cool gray']);
    expect(sw.filter((b) => b.getAttribute('aria-disabled') === 'true').map((b) => b.getAttribute('aria-label'))).toEqual(['Teal', 'Cool gray']);
    expect(p.textContent).toContain('Too light for table text');
    expect(p.textContent).toContain('Colors print as gray in black and white.');
    expect(document.activeElement).toBe(sw[0]);
    await key(sw[0], { key: 'ArrowDown' });
    expect(document.activeElement).toBe(sw[1]);
    await click(sw[1]);
    expect(picker()).toBeTruthy();
    await click(sw[2]);
    expect(picker()).toBeNull();
    expect(rows()[1][0]).toBe('{color:#1F58A5}Flow{/color} rate');
    expect(document.activeElement).toBe(el);
    expect(el.value.slice(el.selectionStart, el.selectionEnd)).toBe('Flow');
    el.setSelectionRange(0, 0);
    await key(el, { key: 'F10', shiftKey: true });
    expect(item('Text color').getAttribute('aria-label')).toBe('Text color, Mixed');
  });

  it('Flowtronex palette; Default (ink) removes the colour; Esc closes with no change', async () => {
    const { host, rows, saved } = await mount(table({ rows: [['Label', ''], ['{color:#00468B}Flow{/color}', ''], ['', '']] }), '#00468B');
    const el = field(host, 1, 0);
    await openCellMenu(el);
    expect(item('Text color').getAttribute('aria-label')).toBe('Text color, Royal blue');
    await click(item('Text color'));
    expect([...picker()!.querySelectorAll('[data-swatch]')].map((b) => b.getAttribute('aria-label'))).toEqual(['Ink', 'Royal blue', 'Navy', 'Red', 'Cool gray']);
    const n = saved.length;
    await key(document.activeElement!, { key: 'Escape' });
    expect(picker()).toBeNull();
    expect(saved.length).toBe(n);
    expect(document.activeElement).toBe(el);
    await key(el, { key: 'F10', shiftKey: true });
    await click(item('Text color'));
    const def = [...picker()!.querySelectorAll('button')].find((b) => b.textContent === 'Default (ink)')!;
    await click(def);
    expect(rows()[1][0]).toBe('Flow');
  });

  it('a custom HEX under 4.5:1 warns but applies', async () => {
    const { host, rows } = await mount(table());
    await openCellMenu(field(host, 1, 0));
    await click(item('Text color'));
    const hex = picker()!.querySelector<HTMLInputElement>('input[aria-label=HEX]')!;
    await act(async () => {
      const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
      set.call(hex, '#AAAAAA');
      hex.dispatchEvent(new Event('input', { bubbles: true }));
      await tick();
    });
    expect(picker()!.textContent).toMatch(/Low contrast \(2\.\d:1\)/);
    await key(hex, { key: 'Enter' });
    expect(rows()[1][0]).toBe('{color:#AAAAAA}Flow rate{/color}');
  });
});

describe('in-cell text formatting: rendering', () => {
  it('unfocused formatted cells render as print; the active cell shows the raw marks', async () => {
    const { host, outside } = await mount(table());
    const cell = host.querySelector('[data-om-cell="2:0"]')!;
    const r = cell.querySelector('[data-cell-rendered]')!;
    expect(r.getAttribute('aria-hidden')).toBe('true');
    expect(r.innerHTML).toContain('<strong');
    expect(r.textContent).toBe('Bold cell');
    expect(host.querySelector('[data-om-cell="1:0"] [data-cell-rendered]')).toBeNull();
    const el = field(host, 2, 0);
    expect(el.value).toBe('{b}Bold{/b} cell');
    await focus(el);
    expect(cell.querySelector('[data-cell-rendered]')).toBeNull();
    expect(document.getElementById(el.getAttribute('aria-describedby')!)?.textContent).toBe('Formatting shows as {b} codes while you edit.');
    expect(document.querySelector('[data-cell-format-hint]')?.textContent).toBe('Formatting shows as {b} codes while you edit.');
    await key(el, { key: 'x' });
    expect(document.querySelector('[data-cell-format-hint]')).toBeNull();
    await focus(outside);
    expect(cell.querySelector('[data-cell-rendered]')).toBeTruthy();
    await focus(el);
    expect(document.querySelector('[data-cell-format-hint]')).toBeNull();
  });

  it('a broken mark is not formatting: the cell shows its text as typed', async () => {
    const { host } = await mount(table({ rows: [['Label', ''], ['{color:#zz}x{/color}', ''], ['', '']] }));
    expect(host.querySelector('[data-om-cell="1:0"] [data-cell-rendered]')).toBeNull();
    expect(field(host, 1, 0).value).toBe('{color:#zz}x{/color}');
  });

  it('the rendered cell is the print HTML', async () => {
    const { host } = await mount(table());
    expect(host.querySelector('[data-om-cell="2:0"] [data-cell-rendered]')!.innerHTML).toBe(formatRichText('{b}Bold{/b} cell', { linkColor: '#1F58A5' }));
  });
});

describe('in-cell text formatting: Designer HOLD fixes', () => {
  const RING = 'shadow-[inset_0_0_0_2px_#1565A3]';
  const ringed = () => [...picker()!.querySelectorAll<HTMLButtonElement>('[data-focus-ring]')];

  it('opened with the mouse, the focused first swatch shows the 2px #1565A3 ring at once (2.4.7)', async () => {
    const { host } = await mount(table());
    const el = field(host, 1, 0);
    await focus(el);
    // The ▾ on the active cell, then Text color…, both by mouse.
    const trigger = host.querySelector<HTMLButtonElement>('[data-om-cell="1:0"] button[aria-haspopup]')!;
    await click(trigger);
    await click(item('Text color'));
    const sw = [...picker()!.querySelectorAll<HTMLButtonElement>('[data-swatch]')];
    expect(document.activeElement).toBe(sw[0]);
    expect(ringed()).toEqual([sw[0]]);
    // An explicit class, not only the :focus-visible variant.
    expect(sw[0].className.split(/\s+/)).toContain(RING);
    expect(sw[1].className.split(/\s+/)).not.toContain(RING);
    await key(sw[0], { key: 'ArrowDown' });
    expect(ringed()).toEqual([sw[1]]);
    const hex = picker()!.querySelector<HTMLInputElement>('input[aria-label=HEX]')!;
    await focus(hex);
    expect(ringed()).toEqual([]);
  });

  it('the low-contrast line is #9A4A00 with an aria-hidden ⚠, and the ratio follows the colour', async () => {
    const { host } = await mount(table());
    await openCellMenu(field(host, 1, 0));
    await click(item('Text color'));
    const hex = picker()!.querySelector<HTMLInputElement>('input[aria-label=HEX]')!;
    const type = async (v: string) =>
      act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(hex, v);
        hex.dispatchEvent(new Event('input', { bubbles: true }));
        await tick();
      });
    await type('#AAAAAA');
    const line = () => picker()!.querySelector<HTMLElement>('[data-low-contrast]');
    expect(line()!.textContent).toBe('⚠ Low contrast (2.3:1). Hard to read on screen and in print.');
    expect(line()!.className.split(/\s+/)).toContain('text-[#9A4A00]');
    const glyph = line()!.querySelector('[aria-hidden]')!;
    expect(glyph.textContent).toBe('⚠ ');
    expect(line()!.textContent!.replace(glyph.textContent!, '')).toBe('Low contrast (2.3:1). Hard to read on screen and in print.');
    await type('#CCCCCC');
    expect(line()!.textContent).toBe('⚠ Low contrast (1.6:1). Hard to read on screen and in print.');
    await type('#1F58A5');
    expect(line()).toBeNull();
  });

  it('an unclosed mark swaps the active-cell hint, every time the cell is entered', async () => {
    const { host, outside } = await mount(
      table({ rows: [['Label', ''], ['{b}Bold to the end', 'Flow {color:#1F58A5}rate'], ['{b}Bold{/b} cell', '{color:#zz}x']] }),
    );
    const desc = (el: HTMLTextAreaElement) => document.getElementById(el.getAttribute('aria-describedby')!)?.textContent;
    const pop = () => document.querySelector('[data-cell-format-hint]')?.textContent;
    const b = field(host, 1, 0);
    await focus(b);
    expect(desc(b)).toBe('Unclosed {b}: bold runs to the end of the cell.');
    expect(pop()).toBe('Unclosed {b}: bold runs to the end of the cell.');
    await focus(outside);
    await focus(b);
    expect(pop()).toBe('Unclosed {b}: bold runs to the end of the cell.');
    const c = field(host, 1, 1);
    await focus(c);
    expect(pop()).toBe('Unclosed {color}: the text color runs to the end of the cell.');
    // Closed marks keep the normal hint (the first-time popup was not used up by the unclosed ones).
    const ok = field(host, 2, 0);
    await focus(ok);
    expect(desc(ok)).toBe('Formatting shows as {b} codes while you edit.');
    expect(pop()).toBe('Formatting shows as {b} codes while you edit.');
    // A broken colour mark is text, not a mark: no unclosed hint.
    const bad = field(host, 2, 1);
    await focus(bad);
    expect(pop()).toBeUndefined();
    expect(bad.getAttribute('aria-describedby')).toBeNull();
  });
});

describe('in-cell text formatting: table of contents cells keep whole-cell bold', () => {
  const toc = () =>
    table({ id: 'tToc', variant: 'toc', headers: ['Section', 'Page'], rows: [['{b}Intro{/b}', '{b}3{/b}'], ['Plain', '4']], rowKinds: ['data', 'data'] });
  async function typeInto(el: HTMLTextAreaElement, text: string) {
    await act(async () => {
      const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!;
      set.call(el, text);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      await tick();
    });
  }

  it('a TOC cell holding {b}x{/b} shows x in bold, and saving keeps {b}x{/b}', async () => {
    const { host, rows } = await mount(toc());
    const f = field(host, 0, 0);
    expect(f.value).toBe('Intro');
    expect(f.className).toContain('font-bold');
    expect(host.querySelector('[data-om-cell="0:0"] [data-cell-rendered]')).toBeNull();
    await focus(f);
    expect(f.value).toBe('Intro');
    expect(f.getAttribute('aria-describedby')).toBeNull();
    expect(document.querySelector('[data-cell-format-hint]')).toBeNull();
    await typeInto(f, 'Introduction');
    expect(rows()[0][0]).toBe('{b}Introduction{/b}');
    expect(field(host, 0, 0).value).toBe('Introduction');
    // A plain TOC cell stays plain.
    const p = field(host, 1, 0);
    expect(p.className).not.toContain('font-bold');
    await typeInto(p, 'Plain 2');
    expect(rows()[1][0]).toBe('Plain 2');
  });

  it('grid body cells still edit the raw marks', async () => {
    const { host, rows } = await mount(table());
    const f = field(host, 2, 0);
    await focus(f);
    expect(f.value).toBe('{b}Bold{/b} cell');
    await typeInto(f, '{b}Bold{/b} cells');
    expect(rows()[2][0]).toBe('{b}Bold{/b} cells');
  });
});
