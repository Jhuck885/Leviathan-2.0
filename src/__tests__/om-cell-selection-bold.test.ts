// @vitest-environment jsdom
import { act, createElement, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { SectionMediaControls } from '@/components/SectionMediaControls';
import { cellEditorHtml, readCellEditor, richCellHandle } from '@/lib/om-cell-rich';
import {
  fieldAllStyled,
  fieldHasText,
  formatRichText,
  splitFieldLineAt,
  toggleFieldStyle,
  toggleWholeFieldStyle,
} from '@/lib/om-rich-text';
import { renderSectionTableHtml } from '@/lib/om-preview-media';
import { blocksFromHtmlForTests } from '@/lib/om-pdf-write';
import type { SectionMedia, SectionTable } from '@/lib/om-media';
import { fieldValue, findTableField, selectTableField, tableFields } from './rich-cell-helpers';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = '';
});

const STEP = 'Mixing the Cleaning Chemicals in the day tank';
const PART = 'Mixing the Cleaning Chemicals';

const steps = (cell = STEP): SectionTable => ({
  id: 'ts',
  title: 'Cleaning procedure',
  headers: ['Step', 'Action'],
  colWidths: [15, 85],
  rows: [['1', 'Open the CIP valve'], ['2', cell]],
  rowKinds: ['data', 'data'],
  variant: 'grid',
});

async function mount(tbl: SectionTable = steps()) {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const state = { media: { images: [], alerts: [], tables: [tbl] } as unknown as SectionMedia, changes: 0 };
  function Harness() {
    const [media, setMedia] = useState(state.media);
    return createElement(SectionMediaControls, {
      media,
      onChange: (next: SectionMedia) => {
        state.media = next;
        state.changes += 1;
        setMedia(next);
      },
    });
  }
  await act(async () => {
    root = createRoot(host);
    root.render(createElement(Harness));
  });
  return { host, state, cell: () => state.media.tables[0].rows[1][1] };
}

async function key(el: HTMLElement, k: string) {
  await act(async () => {
    el.dispatchEvent(new KeyboardEvent('keydown', { key: k, ctrlKey: true, bubbles: true, cancelable: true }));
  });
}

async function cellOption(field: HTMLElement, label: 'Bold' | 'Underline') {
  const btn = field.closest('td')!.querySelector<HTMLButtonElement>('button[aria-label="Cell options"]')!;
  // As a mouse press does: mousedown while the cell still has the focus and the highlight, then the click.
  await act(async () => {
    btn.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    btn.focus();
    btn.click();
  });
  const item = [...document.querySelectorAll<HTMLElement>('[role^="menuitem"]')].find(
    (b) => b.textContent?.replace('✓', '').trim() === label
  )!;
  const checked = item.getAttribute('aria-checked') === 'true';
  await act(async () => item.click());
  return checked;
}

const printed = (raw: string) => {
  const el = document.createElement('div');
  el.innerHTML = formatRichText(raw, { keepBlankRuns: true });
  return el;
};

describe('toggleFieldStyle: Bold / Underline on the selected part of a cell, as in body text', () => {
  it('bolds only the selection and gives the same selection back', () => {
    const r = toggleFieldStyle(STEP, 0, PART.length, 'b');
    expect(r.text).toBe(`{b}${PART}{/b} in the day tank`);
    expect(r.text.slice(r.start, r.end)).toBe(PART);
  });

  it('toggles off the same way, back to the exact text', () => {
    const on = toggleFieldStyle(STEP, 0, PART.length, 'b');
    expect(toggleFieldStyle(on.text, on.start, on.end, 'b').text).toBe(STEP);
  });

  it('underline, then bold on the same words, then each off alone', () => {
    const u = toggleFieldStyle(STEP, 0, PART.length, 'u');
    expect(u.text).toBe(`{u}${PART}{/u} in the day tank`);
    const bu = toggleFieldStyle(u.text, u.start, u.end, 'b');
    expect(bu.text).toBe(`{b}{u}${PART}{/u}{/b} in the day tank`);
    const b = toggleFieldStyle(bu.text, bu.start, bu.end, 'u');
    expect(b.text).toBe(`{b}${PART}{/b} in the day tank`);
    expect(toggleFieldStyle(b.text, b.start, b.end, 'b').text).toBe(STEP);
  });

  it('a mixed selection turns bold on first (as body text), a word inside a bold run turns off alone', () => {
    const partly = `{b}Mixing{/b} the Cleaning Chemicals`;
    expect(toggleFieldStyle(partly, 0, partly.length, 'b').text).toBe(`{b}${PART}{/b}`);
    const whole = `{b}${PART}{/b}`;
    const at = whole.indexOf('Cleaning');
    expect(toggleFieldStyle(whole, at, at + 'Cleaning'.length, 'b').text).toBe('{b}Mixing the {/b}Cleaning{b} Chemicals{/b}');
  });

  it('a caret (no selection) changes nothing, as in body text', () => {
    expect(toggleFieldStyle(STEP, 5, 5, 'b')).toEqual({ text: STEP, start: 5, end: 5 });
    expect(toggleFieldStyle(`{b}${STEP}{/b}`, 5, 5, 'u').text).toBe(`{b}${STEP}{/b}`);
  });

  it('keeps sub/superscript, symbols and cross-references; never cuts a mark', () => {
    expect(toggleFieldStyle('Dose H{sub}2{/sub}O at 5 ft{sup}2{/sup}', 5, 19, 'b').text).toBe('Dose {b}H{sub}2{/sub}O{/b} at 5 ft{sup}2{/sup}');
    const x = 'See {xref:sec-1} first';
    const r = toggleFieldStyle(x, 6, 10, 'b');
    expect(r.text).toBe('See {b}{xref:sec-1}{/b} first');
    expect(toggleFieldStyle('ΔP ≤ 5 psi', 0, 2, 'b').text).toBe('{b}ΔP{/b} ≤ 5 psi');
  });

  it('a selection that would cut a link changes nothing', () => {
    const link = 'see [manual](https://example.com) here';
    expect(toggleFieldStyle(link, 0, 12, 'b').text).toBe(link);
  });

  it('lines are styled one by one (print draws each line on its own)', () => {
    const two = `Step one\n${PART}`;
    const r = toggleFieldStyle(two, 4, two.length, 'b');
    expect(r.text).toBe(`Step{b} one{/b}\n{b}${PART}{/b}`);
    expect(r.text.slice(r.start, r.end)).toBe(` one{/b}\n{b}${PART}`);
    const el = printed(r.text);
    expect([...el.querySelectorAll('strong')].map((s) => s.textContent)).toEqual([' one', PART]);
  });

  it('whole-cell toggle (Cell options with no selection) gives what the old whole-cell option gave', () => {
    expect(toggleWholeFieldStyle(STEP, 'b')).toBe(`{b}${STEP}{/b}`);
    expect(toggleWholeFieldStyle(`{b}${STEP}{/b}`, 'b')).toBe(STEP);
    expect(toggleWholeFieldStyle(`{b}${STEP}{/b}`, 'u')).toBe(`{b}{u}${STEP}{/u}{/b}`);
    expect(toggleWholeFieldStyle(`{u}{b}${STEP}{/b}{/u}`, 'b')).toBe(`{u}${STEP}{/u}`);
    // Two bold pieces: the whole cell turns bold (old option unwrapped them into broken marks).
    expect(toggleWholeFieldStyle('{b}a{/b} x {b}c{/b}', 'b')).toBe('{b}a x c{/b}');
    expect(fieldAllStyled('{b}a{/b} x {b}c{/b}', 'b')).toBe(false);
    expect(fieldAllStyled(`{b}${STEP}{/b}`, 'b')).toBe(true);
  });
});

describe('the cell editor draws bold and underline as they print, and reads them back byte for byte', () => {
  const VALUES = [
    STEP,
    `{b}${STEP}{/b}`,
    `{b}{u}${STEP}{/u}{/b}`,
    `{u}{b}${STEP}{/b}{/u}`,
    `{b}${PART}{/b} in the day tank`,
    `{u}${PART}{/u} in the {b}day{/b} tank`,
    '{b}H{sub}2{/sub}O{/b} and ft{sup}2{/sup}',
    '{b}line one\nline two{/b}',
    '{b}{/b}empty pair',
    '{b}a{/b}x{b}c{/b}',
    '{b}unclosed',
    'stray {/b} close',
    '{B}upper case stays literal{/B}',
  ];
  for (const v of VALUES) {
    it(JSON.stringify(v), () => {
      const el = document.createElement('div');
      el.innerHTML = cellEditorHtml(v);
      expect(readCellEditor(el).raw).toBe(v);
    });
  }

  it('existing whole-cell bold shows bold and is not changed by showing it', async () => {
    const { host, state } = await mount(steps(`{b}${STEP}{/b}`));
    const field = findTableField(host, `{b}${STEP}{/b}`);
    expect(field.tagName).not.toBe('TEXTAREA');
    expect(field.querySelector('strong')?.textContent).toBe(STEP);
    expect(field.textContent).toBe(STEP);
    expect(state.changes).toBe(0);
  });
});

describe('a step cell: Bold / Underline on the highlighted words only (VERT, Nov 17)', () => {
  it('Ctrl+B bolds the highlighted words, not the whole cell; Ctrl+B again toggles them off', async () => {
    const { host, cell } = await mount();
    const field = findTableField(host, STEP);
    await selectTableField(field, 0, PART.length);
    await key(field, 'b');
    expect(cell()).toBe(`{b}${PART}{/b} in the day tank`);
    const now = findTableField(host, cell());
    expect(now.querySelector('strong')?.textContent).toBe(PART);
    expect(now.className).not.toMatch(/font-bold/);
    // The selection stays on the same words, so the same key turns them off.
    await key(now, 'b');
    expect(cell()).toBe(STEP);
  });

  it('Ctrl+U underlines the highlighted words only, and toggles off', async () => {
    const { host, cell } = await mount();
    const field = findTableField(host, STEP);
    await selectTableField(field, 0, PART.length);
    await key(field, 'u');
    expect(cell()).toBe(`{u}${PART}{/u} in the day tank`);
    await key(findTableField(host, cell()), 'u');
    expect(cell()).toBe(STEP);
  });

  it('Cell options › Bold / Underline with words highlighted: those words only', async () => {
    const { host, cell } = await mount();
    const field = findTableField(host, STEP);
    await selectTableField(field, 0, PART.length);
    await cellOption(field, 'Bold');
    expect(cell()).toBe(`{b}${PART}{/b} in the day tank`);
    const bolded = findTableField(host, cell());
    await selectTableField(bolded, 3, 3 + PART.length);
    await cellOption(bolded, 'Underline');
    expect(cell()).toBe(`{b}{u}${PART}{/u}{/b} in the day tank`);
    const both = findTableField(host, cell());
    await selectTableField(both, 6, 6 + PART.length);
    await cellOption(both, 'Bold');
    expect(cell()).toBe(`{u}${PART}{/u} in the day tank`);
  });

  it('Cell options › Bold with nothing highlighted still sets the whole cell, and toggles it off', async () => {
    const { host, cell } = await mount();
    expect(await cellOption(findTableField(host, STEP), 'Bold')).toBe(false);
    expect(cell()).toBe(`{b}${STEP}{/b}`);
    expect(await cellOption(findTableField(host, cell()), 'Bold')).toBe(true);
    expect(cell()).toBe(STEP);
  });

  it('a caret with no highlight: Ctrl+B and Ctrl+U change nothing (as in body text)', async () => {
    const { host, state } = await mount();
    const field = findTableField(host, STEP);
    await selectTableField(field, 4, 4);
    await key(field, 'b');
    await key(field, 'u');
    expect(state.changes).toBe(0);
  });

  it('save and reload: the partial bold comes back drawn the same and unchanged', async () => {
    const first = await mount();
    const field = findTableField(first.host, STEP);
    await selectTableField(field, 0, PART.length);
    await key(field, 'b');
    const saved = JSON.parse(JSON.stringify(first.state.media)) as SectionMedia;
    act(() => root?.unmount());
    root = null;
    document.body.innerHTML = '';
    const again = await mount(saved.tables[0]);
    const back = findTableField(again.host, `{b}${PART}{/b} in the day tank`);
    expect(back).toBeTruthy();
    expect(fieldValue(back)).toBe(`{b}${PART}{/b} in the day tank`);
    expect(back.querySelector('strong')?.textContent).toBe(PART);
    expect(again.state.changes).toBe(0);
  });
});

describe('print: the highlighted words only', () => {
  const tableEl = (cell: string) => {
    const el = document.createElement('div');
    el.innerHTML = renderSectionTableHtml(steps(cell), '#1565A3');
    return el;
  };

  it('print HTML bolds and underlines only the selected words of the step cell', () => {
    const r = toggleFieldStyle(STEP, 0, PART.length, 'b');
    const u = toggleFieldStyle(r.text, r.start, r.end, 'u');
    const td = [...tableEl(u.text).querySelectorAll('tbody td')][3];
    expect(td.querySelector('strong.om-b u.om-u')?.textContent).toBe(PART);
    expect([...td.querySelectorAll('strong')].map((s) => s.textContent)).toEqual([PART]);
    expect(td.textContent).toContain(' in the day tank');
  });

  it('existing whole-cell bold prints exactly as before (print code unchanged)', () => {
    const before = renderSectionTableHtml(steps(`{b}${STEP}{/b}`), '#1565A3');
    expect(before).toContain(`<strong class="om-b" style="font-weight:700">${STEP}</strong>`);
  });

  it('text PDF: the selected words are the underlined ones; the rest of the row is plain', () => {
    const u = toggleFieldStyle(STEP, 0, PART.length, 'u');
    const html = renderSectionTableHtml(steps(u.text), '#1565A3');
    const words = blocksFromHtmlForTests(html).flatMap((b) => ('words' in b ? b.words : []));
    expect(words.filter((w) => w.under).map((w) => w.text)).toEqual(PART.split(' '));
    expect(words.map((w) => w.text).join(' ')).toContain('in the day tank');
  });
});

// SG review of #220 (S1–S3) and VERT's call on S4.
async function menuItem(field: HTMLElement, label: 'Bold' | 'Underline', opts: { keyboard?: boolean } = {}) {
  const btn = field.closest('td')!.querySelector<HTMLButtonElement>('button[aria-label="Cell options"]')!;
  await act(async () => {
    // Keyboard: Tab from the cell to the button (focus only), then Enter opens the menu (no mousedown).
    if (!opts.keyboard) btn.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    btn.focus();
    btn.click();
  });
  return [...document.querySelectorAll<HTMLElement>('[role^="menuitem"]')].find(
    (b) => b.textContent?.replace('✓', '').trim().startsWith(label)
  )!;
}

async function enter(el: HTMLElement, shift = false) {
  await act(async () => {
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', shiftKey: shift, bubbles: true, cancelable: true }));
  });
}

describe('S1: Enter inside a bold or underline run keeps it on the new line, in the editor and in print', () => {
  it('Enter inside {b}xy{/b} closes the run on this line and reopens it on the next', async () => {
    const { host, cell } = await mount(steps('a {b}xy{/b} b'));
    const field = findTableField(host, 'a {b}xy{/b} b');
    await selectTableField(field, 'a {b}x'.length, 'a {b}x'.length);
    await enter(field);
    expect(cell()).toBe('a {b}x{/b}\n{b}y{/b} b');
    // The editor draws both halves bold, and print bolds both halves too.
    const now = findTableField(host, cell());
    expect([...now.querySelectorAll('strong')].map((s) => s.textContent)).toEqual(['x', 'y']);
    expect([...printed(cell()).querySelectorAll('strong')].map((s) => s.textContent)).toEqual(['x', 'y']);
    // Typing goes on in bold on the new line.
    expect(richCellHandle(now)!.selection()).toEqual({ start: 'a {b}x{/b}\n{b}'.length, end: 'a {b}x{/b}\n{b}'.length });
  });

  it('Shift+Enter inside bold and underline does the same; a highlight is replaced', async () => {
    const v = `{b}{u}${PART}{/u}{/b} in the day tank`;
    const { host, cell } = await mount(steps(v));
    const field = findTableField(host, v);
    const at = v.indexOf(' the');
    await selectTableField(field, at, at + ' the'.length);
    await enter(field, true);
    expect(cell()).toBe('{b}{u}Mixing{/u}{/b}\n{b}{u} Cleaning Chemicals{/u}{/b} in the day tank');
    const lines = printed(cell()).querySelectorAll('strong.om-b u.om-u');
    expect([...lines].map((s) => s.textContent)).toEqual(['Mixing', ' Cleaning Chemicals']);
  });

  it('Enter where there is no bold or underline adds a plain new line, byte for byte as before', async () => {
    const v = 'H{sub}2{/sub}O {b}tank{/b}';
    const { host, cell } = await mount(steps(v));
    await selectTableField(findTableField(host, v), 1, 1);
    await enter(findTableField(host, v));
    expect(cell()).toBe('H\n{sub}2{/sub}O {b}tank{/b}');
    const { host: h2, cell: c2 } = await mount(steps(STEP));
    await selectTableField(findTableField(h2, STEP), 6, 6);
    await enter(findTableField(h2, STEP));
    expect(c2()).toBe('Mixing\n the Cleaning Chemicals in the day tank');
  });
});

describe('S2: Cell options Bold / Underline on the whole cell decides once for all its lines', () => {
  it('a mixed multi-line cell turns all bold, then all regular (no line is inverted)', () => {
    expect(toggleWholeFieldStyle('{b}x{/b}\n\nplain', 'b')).toBe('{b}x{/b}\n\n{b}plain{/b}');
    expect(toggleWholeFieldStyle('{b}x{/b}\n\n{b}plain{/b}', 'b')).toBe('x\n\nplain');
    expect(toggleWholeFieldStyle('{u}x{/u}\nplain', 'u')).toBe('{u}x{/u}\n{u}plain{/u}');
  });

  it('legacy multi-line whole-cell bold (prints line 1 only) turns all bold, as its unticked Bold says', () => {
    expect(fieldAllStyled('{b}line1\nline2{/b}', 'b')).toBe(false);
    expect(toggleWholeFieldStyle('{b}line1\nline2{/b}', 'b')).toBe('{b}line1{/b}\n{b}line2{/b}');
  });

  it('through the menu with nothing highlighted', async () => {
    const v = '{b}x{/b}\n\nplain';
    const { host, cell } = await mount(steps(v));
    expect(await cellOption(findTableField(host, v), 'Bold')).toBe(false);
    expect(cell()).toBe('{b}x{/b}\n\n{b}plain{/b}');
  });
});

describe('S3: a highlight saved for the menu is never applied to other text', () => {
  it('select, Tab to Cell options, back into the cell, type, Tab again with no highlight: Bold sets the whole cell', async () => {
    const { host, cell } = await mount();
    const field = findTableField(host, STEP);
    await selectTableField(field, 0, PART.length);
    const btn = field.closest('td')!.querySelector<HTMLButtonElement>('button[aria-label="Cell options"]')!;
    await act(async () => btn.focus());
    // Back into the cell (Esc / click), type at the start, caret only.
    await act(async () => richCellHandle(field)!.write(`XX ${STEP}`, 3, 3));
    const typed = findTableField(host, `XX ${STEP}`);
    await selectTableField(typed, 3, 3);
    const bold = await menuItem(typed, 'Bold', { keyboard: true });
    await act(async () => bold.click());
    expect(cell()).toBe(`{b}XX ${STEP}{/b}`);
  });

  it('the cell text changed since the words were highlighted: Bold styles nothing (not the whole cell)', async () => {
    const { host, cell, state } = await mount();
    const field = findTableField(host, STEP);
    await selectTableField(field, 0, PART.length);
    const bold = await menuItem(field, 'Bold', { keyboard: true });
    // The text changes while the menu is open, with no focus moving (e.g. the same book changed elsewhere).
    await act(async () => {
      field.textContent = `XX ${STEP}`;
      field.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(cell()).toBe(`XX ${STEP}`);
    const changes = state.changes;
    await act(async () => bold.click());
    expect(cell()).toBe(`XX ${STEP}`);
    expect(state.changes).toBe(changes);
  });
});

describe('S4: an empty cell greys out Bold and Underline (as in body text)', () => {
  it('both items are disabled and choosing them changes nothing; Ctrl+B / Ctrl+U change nothing', async () => {
    const { host, state } = await mount(steps(''));
    const field = tableFields(host).find(
      (el) => fieldValue(el) === '' && el.closest('td')?.querySelector('button[aria-label="Cell options"]')
    )!;
    await menuItem(field, 'Bold');
    for (const label of ['Bold', 'Underline'] as const) {
      const item = [...document.querySelectorAll<HTMLElement>('[role^="menuitem"]')].find((b) =>
        b.textContent?.replace('✓', '').trim().startsWith(label)
      )!;
      expect(item.getAttribute('aria-disabled') === 'true' || (item as HTMLButtonElement).disabled).toBe(true);
      await act(async () => item.click());
    }
    await selectTableField(field, 0, 0);
    await key(field, 'b');
    await key(field, 'u');
    expect(state.changes).toBe(0);
  });

  it('a cell with text keeps both items enabled', async () => {
    const { host } = await mount();
    const item = await menuItem(findTableField(host, STEP), 'Bold');
    expect(item.getAttribute('aria-disabled')).not.toBe('true');
    expect((item as HTMLButtonElement).disabled).toBeFalsy();
  });
});

// SG delta review of #220 (M-D1, S-D1, S-D2, N-D2, N-D3).
/** Each printed character with whether print draws it bold / underlined (line breaks left out). */
function printedStyles(raw: string): string {
  const out: string[] = [];
  const walk = (n: Node, b: boolean, u: boolean) => {
    if (n.nodeType === 3) {
      for (const ch of n.textContent || '') out.push(`${ch}${b ? 'B' : '-'}${u ? 'U' : '-'}`);
      return;
    }
    const el = n as HTMLElement;
    const tag = el.tagName?.toLowerCase();
    n.childNodes.forEach((c) => walk(c, b || tag === 'strong', u || tag === 'u'));
  };
  walk(printed(raw), false, false);
  // Spaces left out: print trims a line's leading space, as it did before any cut.
  return out.filter((c) => c[0].trim()).join('|');
}
const readCellEditorOf = (raw: string) => {
  const el = document.createElement('div');
  el.innerHTML = cellEditorHtml(raw);
  return readCellEditor(el).raw;
};
const editorText = (raw: string) => {
  const el = document.createElement('div');
  el.innerHTML = cellEditorHtml(raw);
  return el.textContent || '';
};

describe('M-D1: Enter in an old multi-line whole-cell bold cell leaves no literal marks', () => {
  const LEGACY = '{b}Close valve V1\nOpen valve V2{/b}';
  const cases: [string, number, string][] = [
    ['after "Close"', '{b}Close'.length, '{b}Close{/b}\n{b} valve V1{/b}\nOpen valve V2'],
    ['after "Open"', '{b}Close valve V1\nOpen'.length, '{b}Close valve V1{/b}\nOpen\n valve V2'],
    ['at the end of line 1', '{b}Close valve V1'.length, '{b}Close valve V1{/b}\n\nOpen valve V2'],
  ];
  for (const [where, at, want] of cases) {
    it(`Enter ${where}: the pair is written line by line as print reads it, then cut`, () => {
      const cut = splitFieldLineAt(LEGACY, at, at)!;
      expect(cut.text).toBe(want);
      expect(editorText(cut.text)).not.toMatch(/[{}]/);
      expect(readCellEditorOf(cut.text)).toBe(cut.text);
      // Print: the same characters, bold exactly where print drew them before (line 1 only).
      expect(printedStyles(cut.text)).toBe(printedStyles(LEGACY));
    });
  }

  it('through the cell editor: Enter after "Close" shows no braces and keeps the print', async () => {
    const { host, cell } = await mount(steps(LEGACY));
    const field = findTableField(host, LEGACY);
    await selectTableField(field, '{b}Close'.length, '{b}Close'.length);
    await enter(field);
    expect(cell()).toBe('{b}Close{/b}\n{b} valve V1{/b}\nOpen valve V2');
    expect(findTableField(host, cell()).textContent).not.toMatch(/[{}]/);
    expect(printedStyles(cell())).toBe(printedStyles(LEGACY));
  });

  it('a pair across lines next to a {br} or link line is left on the plain cut (byte for byte)', () => {
    expect(splitFieldLineAt('{b}a{br}b\nx {b}cd{/b}\nc{/b}', '{b}a{br}b\nx {b}c'.length, '{b}a{br}b\nx {b}c'.length)).toBeNull();
  });
});

describe('S-D2: Enter in a bold run that holds sub/superscript, colour or size', () => {
  it('{b}x{sub}2{/sub}|y{/b}: y stays bold in the editor and in print', async () => {
    const v = '{b}x{sub}2{/sub}y{/b}';
    const { host, cell } = await mount(steps(v));
    await selectTableField(findTableField(host, v), '{b}x{sub}2{/sub}'.length, '{b}x{sub}2{/sub}'.length);
    await enter(findTableField(host, v));
    expect(cell()).toBe('{b}x{sub}2{/sub}{/b}\n{b}y{/b}');
    const now = findTableField(host, cell());
    expect(now.querySelector('strong sub')?.textContent).toBe('2');
    expect([...now.querySelectorAll('strong')].map((s) => s.textContent)).toEqual(['x2', 'y']);
    expect([...printed(cell()).querySelectorAll('strong')].map((s) => s.textContent)).toEqual(['x2', 'y']);
  });

  it('inside a superscript, and with colour / size marks: the cut carries them over', () => {
    const sup = splitFieldLineAt('{b}m{sup}23{/sup}{/b}', '{b}m{sup}2'.length, '{b}m{sup}2'.length)!;
    expect(printedStyles(sup.text)).toBe(printedStyles('{b}m{sup}23{/sup}{/b}'));
    expect(printed(sup.text).querySelectorAll('strong sup').length).toBe(2);
    const col = splitFieldLineAt('{b}{color:#C00000}ab{/color}{/b}', '{b}{color:#C00000}a'.length, '{b}{color:#C00000}a'.length)!;
    expect(col.text.split('\n')).toHaveLength(2);
    expect(col.text.split('\n').every((l) => /\{b\}/.test(l) && /color:#C00000/i.test(l))).toBe(true);
  });

  it('{br}, links and alerts stay on the plain cut', () => {
    expect(splitFieldLineAt('{b}a{br}b{/b}', 4, 4)).toBeNull();
    expect(splitFieldLineAt('[see](https://x.test) {b}ab{/b}', 26, 26)).toBeNull();
  });
});

describe('N-D2 / N-D3: spaces and {br} are not text to style', () => {
  it('Ctrl+B on a highlight of spaces only writes nothing', async () => {
    expect(toggleFieldStyle('a   b', 1, 4, 'b').text).toBe('a   b');
    const { host, state } = await mount(steps('a   b'));
    const field = findTableField(host, 'a   b');
    await selectTableField(field, 1, 4);
    await key(field, 'b');
    expect(state.changes).toBe(0);
  });

  it('a cell of only {br} has no text (Bold / Underline greyed out)', () => {
    expect(fieldHasText('{br}')).toBe(false);
    expect(fieldHasText(' {br} ')).toBe(false);
    expect(fieldHasText('a{br}')).toBe(true);
  });
});
