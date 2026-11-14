// @vitest-environment jsdom
import * as React from 'react';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RichTextArea } from '@/components/RichTextArea';
import { applyMultiLineFontColor } from '@/lib/om-font-color-apply';
import {
  applyRichStyle,
  canonicalizeRichText,
  displayLineHtml,
  insertRichText,
  serializeLineEl,
  splitRichTextAt,
  stripRichMarkers,
  visibleRichText,
} from '@/lib/om-rich-text';

const g = globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean; React: typeof React };
g.IS_REACT_ACT_ENVIRONMENT = true;
g.React = React;

let root: Root | null = null;
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

async function mount(initial: string) {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const state = { value: initial };
  await act(async () => {
    root = createRoot(host);
    root.render(createElement(RichTextArea, { value: initial, onChange: (v: string) => (state.value = v) }));
  });
  const editor = host.querySelector<HTMLElement>('[contenteditable=true]')!;
  const lines = () => [...editor.querySelectorAll<HTMLElement>('[data-om-line]')];
  return { host, editor, lines, state };
}

// A start point opens the next text node; an end point closes the node before it.
function point(el: HTMLElement, offset: number, atEnd: boolean): { node: Text; offset: number } {
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) nodes.push(node as Text);
  let seen = 0;
  for (const node of nodes) {
    const len = node.data.length;
    if (atEnd ? offset <= seen + len : offset < seen + len) return { node, offset: offset - seen };
    seen += len;
  }
  const last = nodes[nodes.length - 1];
  return { node: last, offset: last.data.length };
}

// Selects visible characters [start, end) of a line.
function selectText(el: HTMLElement, start: number, end: number) {
  const a = point(el, start, start === end);
  const b = point(el, end, true);
  const range = document.createRange();
  range.setStart(a.node, a.offset);
  range.setEnd(b.node, b.offset);
  const sel = window.getSelection()!;
  sel.removeAllRanges();
  sel.addRange(range);
}

function selectWords(el: HTMLElement, words: string) {
  const at = (el.textContent || '').indexOf(words);
  expect(at, words).toBeGreaterThanOrEqual(0);
  selectText(el, at, at + words.length);
}

async function fire(el: HTMLElement, type: string, init: KeyboardEventInit | MouseEventInit = {}) {
  await act(async () => {
    el.dispatchEvent(type.startsWith('key') ? new KeyboardEvent(type, { bubbles: true, ...init }) : new MouseEvent(type, { bubbles: true, ...init }));
  });
}

async function press(editor: HTMLElement, key: string, ctrl = true) {
  await fire(editor, 'keydown', { key, ctrlKey: ctrl });
}

// Two saves: the stored text is rendered and read back twice, and must not change.
function expectStable(raw: string) {
  for (let n = 0; n < 2; n += 1) {
    raw.split('\n').forEach((line) => {
      const el = document.createElement('div');
      el.innerHTML = displayLineHtml(line);
      expect(canonicalizeRichText(serializeLineEl(el)), line).toBe(line);
    });
  }
}

function links(raw: string): string[] {
  const el = document.createElement('div');
  el.innerHTML = raw.split('\n').map((line) => displayLineHtml(line)).join('<br>');
  return [...el.querySelectorAll('a')].map((a) => `${a.textContent} -> ${a.getAttribute('href')}`);
}

const URL28 = 'https://example.com/om28?a=1&b=2';
const LINE28 = `{b}Bold lead [MCI site](${URL28}){/b} italic tail`;

describe('style keys next to a link only change the style', () => {
  it('Ctrl+I, Ctrl+B and Ctrl+U on words after a link leave the link alone', async () => {
    const out: Record<string, string> = {};
    for (const key of ['i', 'b', 'u']) {
      const { editor, lines, state } = await mount(LINE28);
      selectWords(lines()[0], 'italic tail');
      await press(editor, key);
      out[key] = state.value;
      expect(links(state.value)).toEqual([`MCI site -> ${URL28}`]);
      expectStable(state.value);
      act(() => root?.unmount());
      root = null;
      document.body.innerHTML = '';
    }
    expect(out).toEqual({
      i: `{b}Bold lead [MCI site](${URL28}){/b} {i}italic tail{/i}`,
      b: `{b}Bold lead [MCI site](${URL28}){/b} {b}italic tail{/b}`,
      u: `{b}Bold lead [MCI site](${URL28}){/b} {u}italic tail{/u}`,
    });
  });

  it('a color on words after a link leaves the link alone', () => {
    const host = document.createElement('div');
    host.innerHTML = `<div data-om-line="1">${displayLineHtml(LINE28)}</div>`;
    document.body.appendChild(host);
    const line = host.querySelector<HTMLElement>('[data-om-line]')!;
    selectWords(line, 'italic tail');
    applyMultiLineFontColor('#C00000', host, null);
    const raw = canonicalizeRichText(serializeLineEl(line));
    expect(raw).toBe(`{b}Bold lead [MCI site](${URL28}){/b} {color:#C00000}italic tail{/color}`);
    expect(links(raw)).toEqual([`MCI site -> ${URL28}`]);
    expectStable(raw);
  });

  it('styling part of a link label keeps one link with the same address', async () => {
    const { editor, lines, state } = await mount(`See [MCI site](${URL28}) now`);
    selectWords(lines()[0], 'site');
    await press(editor, 'i');
    expect(state.value).toBe(`See [MCI {i}site{/i}](${URL28}) now`);
    expect(links(state.value)).toEqual([`MCI site -> ${URL28}`]);
    expectStable(state.value);
  });

  it('styling a whole label keeps the markers around the link, and toggles back', async () => {
    const { editor, lines, state } = await mount(`See [MCI site](${URL28}) now`);
    selectWords(lines()[0], 'MCI site');
    await press(editor, 'b');
    expect(state.value).toBe(`See {b}[MCI site](${URL28}){/b} now`);
    expectStable(state.value);
    selectWords(lines()[0], 'MCI site');
    await press(editor, 'b');
    expect(state.value).toBe(`See [MCI site](${URL28}) now`);
  });

  it('styling across a link styles the label and the words around it', async () => {
    const { editor, lines, state } = await mount(`See [MCI site](${URL28}) now`);
    selectWords(lines()[0], 'e MCI site n');
    await press(editor, 'u');
    expect(state.value).toBe(`Se{u}e [MCI site](${URL28}) n{/u}ow`);
    expect(links(state.value)).toEqual([`MCI site -> ${URL28}`]);
    expectStable(state.value);
  });

  it('starting or ending inside a label never puts a marker in the address', () => {
    const raw = `See [MCI site](${URL28}) now`;
    const shown = visibleRichText(raw);
    const a = shown.indexOf('site');
    const b = shown.indexOf('now') + 2;
    const next = applyRichStyle(raw, a, b, 'i');
    expect(next).toBe(`See [MCI {i}site{/i}](${URL28}){i} no{/i}w`);
    expect(links(next)).toEqual([`MCI site -> ${URL28}`]);
    expectStable(next);
  });

  it('a style over part of a bare address leaves the address unchanged', () => {
    const raw = 'Go to https://example.com/om today';
    const next = applyRichStyle(raw, 6, 14, 'i');
    expect(next).toBe(raw);
    expect(applyRichStyle(raw, 0, raw.length, 'i')).toBe(`{i}${raw}{/i}`);
  });

  it('the 28 repro sequence keeps every address, adds no empty link and splits nothing', async () => {
    const { editor, lines, state } = await mount(
      '{b}Bold lead{/b} MCI site italic tail\nE2E28 marker links: service desk and support line end.'
    );
    const answers = [URL28, 'mailto:service@example.com?subject=E2E28', 'tel:+1-555-123-0028'];
    vi.spyOn(window, 'prompt').mockImplementation(() => answers.shift() ?? null);
    selectWords(lines()[0], 'MCI site');
    await fire(editor, 'mouseup');
    await press(editor, 'k');
    selectWords(lines()[0], 'italic tail');
    await fire(editor, 'mouseup');
    await press(editor, 'i');
    selectWords(lines()[1], 'service desk');
    await fire(editor, 'mouseup');
    await press(editor, 'k');
    await press(editor, 'i');
    selectWords(lines()[1], 'support line');
    await fire(editor, 'mouseup');
    await press(editor, 'k');
    await press(editor, 'b');
    expect(links(state.value)).toEqual([
      `MCI site -> ${URL28}`,
      'service desk -> mailto:service@example.com?subject=E2E28',
      'support line -> tel:+1-555-123-0028',
    ]);
    expect(state.value).not.toMatch(/\[\]|%7B|\{\/?[biu]\}[^[\]]*\]\(|\]\([^)]*\{/);
    expect(state.value).toBe(
      `{b}Bold lead{/b} [MCI site](${URL28}) {i}italic tail{/i}\n` +
        'E2E28 marker links: {i}[service desk](mailto:service@example.com?subject=E2E28){/i} and ' +
        '{b}[support line](tel:+1-555-123-0028){/b} end.'
    );
    expectStable(state.value);
  });
});


async function pickSymbol(host: HTMLElement, name: string) {
  const trigger = host.querySelector<HTMLButtonElement>('[data-testid=format-menu-trigger]')!;
  await fire(trigger, 'mousedown');
  await act(async () => trigger.click());
  const symbols = document.querySelector('button[data-submenu=symbols]') as HTMLButtonElement;
  expect(symbols).not.toBeNull();
  expect(symbols.getAttribute('aria-disabled')).not.toBe('true');
  await act(async () => symbols.click());
  const fly = document.querySelector('[data-testid=format-symbols-flyout]');
  expect(fly).not.toBeNull();
  const btn = [...(fly?.querySelectorAll('button') || [])].find((b) => b.getAttribute('aria-label') === name)!;
  await act(async () => btn.click());
}

describe('Enter and Insert Symbol next to a link', () => {
  const LINE = 'See [site](https://example.com/a) now and [desk](tel:+1-555-123-4567) end';

  it('Enter between two links splits at the cursor and keeps both links', async () => {
    const { editor, lines, state } = await mount(LINE);
    const at = (lines()[0].textContent || '').indexOf(' and');
    selectText(lines()[0], at, at);
    await press(editor, 'Enter', false);
    expect(state.value).toBe('See [site](https://example.com/a) now\n and [desk](tel:+1-555-123-4567) end');
    expectStable(state.value);
  });

  it('Enter inside a label moves the break to the nearer end of the link', () => {
    expect(splitRichTextAt(LINE, 5)).toEqual({ before: 'See ', after: '[site](https://example.com/a) now and [desk](tel:+1-555-123-4567) end' });
    expect(splitRichTextAt(LINE, 7)).toEqual({ before: 'See [site](https://example.com/a)', after: ' now and [desk](tel:+1-555-123-4567) end' });
  });

  it('a symbol after a link goes after it, and one inside a label joins the label', async () => {
    const { host, lines, state } = await mount('Visit [MCI site](https://example.com) today');
    const end = (lines()[0].textContent || '').indexOf(' today');
    selectText(lines()[0], end, end);
    await pickSymbol(host, 'Copyright');
    expect(state.value).toBe('Visit [MCI site](https://example.com)\u00A9 today');
    selectText(lines()[0], 9, 9);
    await pickSymbol(host, 'Trademark');
    expect(state.value).toBe('Visit [MCI\u2122 site](https://example.com)\u00A9 today');
    expectStable(state.value);
  });

  it('insertRichText matches the old split-and-join result on text without links', () => {
    const raw = '{b}Bold{/b} and {i}more{/i}';
    expect(insertRichText(raw, 2, 6, '\u00B0')).toBe(splitRichTextAt(raw, 2).before + '\u00B0' + splitRichTextAt(raw, 6).after);
  });
});

describe('Ctrl+K with the cursor off a line', () => {
  it('ignores an older selection and links on the nearest line, not the last one', async () => {
    const { editor, lines, state } = await mount('One\nTwo\nThree');
    selectWords(lines()[2], 'Three');
    await fire(editor, 'mouseup');
    const range = document.createRange();
    range.setStart(editor, 1);
    range.collapse(true);
    window.getSelection()!.removeAllRanges();
    window.getSelection()!.addRange(range);
    await fire(editor, 'keyup', { key: 'ArrowUp' });
    const answers = ['https://example.com/n', 'near'];
    vi.spyOn(window, 'prompt').mockImplementation(() => answers.shift() ?? null);
    await press(editor, 'k');
    expect(state.value).toBe('One[near](https://example.com/n)\nTwo\nThree');
  });

  it('before the first line, puts the link at the start of the first line', async () => {
    const { editor, state } = await mount('One\nTwo');
    const range = document.createRange();
    range.setStart(editor, 0);
    range.collapse(true);
    window.getSelection()!.removeAllRanges();
    window.getSelection()!.addRange(range);
    await fire(editor, 'keyup', { key: 'Home' });
    const answers = ['https://example.com/f', 'first'];
    vi.spyOn(window, 'prompt').mockImplementation(() => answers.shift() ?? null);
    await press(editor, 'k');
    expect(state.value).toBe('[first](https://example.com/f)One\nTwo');
  });
});

// Outputs recorded from main before this change, for text without links.
const UNCHANGED = [
  {
    "raw": "{b}Bold{/b} plain {i}ital{/i}",
    "i": "{b}Bo{/b}{b}{i}ld{/i}{/b}{i} plain ital{/i}",
    "color": "{b}B{/b}{b}{color:#00468B}old{/color}{/b}{color:#00468B} plain {/color}{i}{color:#00468B}ital{/color}{/i}",
    "split": {
      "before": "{b}Bold{/b} ",
      "after": "plain {i}ital{/i}"
    },
    "strip": "Bold plain ital",
    "canon": "{b}Bold{/b} plain {i}ital{/i}"
  },
  {
    "raw": "{color:#c00}red {b}both{/b}{/color} tail",
    "i": "{color:#CC0000}re{/color}{i}{color:#CC0000}d {/color}{/i}{b}{i}{color:#CC0000}both{/color}{/i}{/b}{i} ta{/i}il",
    "color": "{color:#CC0000}r{/color}{color:#00468B}ed {/color}{b}{color:#00468B}both{/color}{/b}{color:#00468B} tail{/color}",
    "split": {
      "before": "{color:#CC0000}red {/color}{b}{color:#CC0000}b{/color}{/b}",
      "after": "{b}{color:#CC0000}oth{/color}{/b} tail"
    },
    "strip": "red both tail",
    "canon": "{color:#CC0000}red {/color}{b}{color:#CC0000}both{/color}{/b} tail"
  },
  {
    "raw": "{size:18}big{/size} and {u}under{/u}",
    "i": "{size:18}bi{/size}{size:18}{i}g{/i}{/size}{i} and {/i}{i}{u}und{/u}{/i}{u}er{/u}",
    "color": "{size:18}b{/size}{size:18}{color:#00468B}ig{/color}{/size}{color:#00468B} and {/color}{u}{color:#00468B}under{/color}{/u}",
    "split": {
      "before": "{size:18}big{/size} a",
      "after": "nd {u}under{/u}"
    },
    "strip": "big and under",
    "canon": "{size:18}big{/size} and {u}under{/u}"
  },
  {
    "raw": "x_y *z* (a) {b}b",
    "i": "x_{i}y *z* (a){/i} {b}b{/b}",
    "color": "x{color:#00468B}_y *z* (a) {/color}{b}{color:#00468B}b{/color}{/b}",
    "split": {
      "before": "x_y *",
      "after": "z* (a) {b}b{/b}"
    },
    "strip": "x_y *z* (a) b",
    "canon": "x_y *z* (a) {b}b{/b}"
  }
];

describe('text without links', () => {
  it('styles, splits, strips and canonicalizes exactly as before', () => {
    for (const c of UNCHANGED) {
      const len = stripRichMarkers(c.raw).length;
      expect(applyRichStyle(c.raw, 2, len - 2, 'i'), c.raw).toBe(c.i);
      expect(applyRichStyle(c.raw, 1, len, 'color', '#00468b'), c.raw).toBe(c.color);
      expect(splitRichTextAt(c.raw, 5), c.raw).toEqual(c.split);
      expect(stripRichMarkers(c.raw), c.raw).toBe(c.strip);
      expect(visibleRichText(c.raw), c.raw).toBe(c.strip);
      expect(canonicalizeRichText(c.raw), c.raw).toBe(c.canon);
    }
  });
});

describe('style keys, Enter and Symbol on escaped link text in the editor', () => {
  const RAW = 'See [Spec [rev B&#93; &#123;x&#125;](https://example.com/spec) now';

  it('Ctrl+I on part of the label keeps every reference whole', async () => {
    const { editor, lines, state } = await mount(RAW);
    selectWords(lines()[0], 'rev B] {x');
    await press(editor, 'i');
    expect(state.value).toBe('See [Spec [{i}rev B&#93; &#123;x{/i}&#125;](https://example.com/spec) now');
    expect(links(state.value)).toEqual(['Spec [rev B] {x} -> https://example.com/spec']);
    expectStable(state.value);
  });

  it('Enter after the link and a symbol inside it', async () => {
    const { host, editor, lines, state } = await mount(RAW);
    const at = (lines()[0].textContent || '').indexOf(' {x}');
    selectText(lines()[0], at, at);
    await pickSymbol(host, 'Copyright');
    expect(state.value).toBe('See [Spec [rev B&#93;\u00A9 &#123;x&#125;](https://example.com/spec) now');
    const end = (lines()[0].textContent || '').indexOf(' now');
    selectText(lines()[0], end, end);
    await press(editor, 'Enter', false);
    expect(state.value).toBe('See [Spec [rev B&#93;\u00A9 &#123;x&#125;](https://example.com/spec)\n now');
    expectStable(state.value);
  });
});
