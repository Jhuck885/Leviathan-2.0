// @vitest-environment jsdom
import * as React from 'react';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RichTextArea } from '@/components/RichTextArea';
import { displayLineHtml, formatRichText, serializeLineEl } from '@/lib/om-rich-text';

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
  return { editor, lines, state };
}

function textNode(el: HTMLElement): Text {
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  return walker.nextNode() as Text;
}

function select(node: Text, start: number, end: number) {
  const range = document.createRange();
  range.setStart(node, start);
  range.setEnd(node, end);
  const sel = window.getSelection()!;
  sel.removeAllRanges();
  sel.addRange(range);
}

async function fire(el: HTMLElement, type: string, init: KeyboardEventInit | MouseEventInit = {}) {
  await act(async () => {
    el.dispatchEvent(type.startsWith('key') ? new KeyboardEvent(type, { bubbles: true, ...init }) : new MouseEvent(type, { bubbles: true, ...init }));
  });
}

async function ctrlK(editor: HTMLElement) {
  await fire(editor, 'keydown', { key: 'k', ctrlKey: true });
}

describe('Ctrl+K in the rich text editor', () => {
  it('with only a cursor, inserts a new link at the cursor and ignores an older selection', async () => {
    const { editor, lines, state } = await mount('First line\nSecond');
    select(textNode(lines()[0]), 0, 5);
    await fire(editor, 'mouseup');
    select(textNode(lines()[1]), 3, 3);
    await fire(editor, 'keyup', { key: 'ArrowRight' });
    const answers = ['https://example.com/x', 'site'];
    const prompt = vi.spyOn(window, 'prompt').mockImplementation(() => answers.shift() ?? null);
    await ctrlK(editor);
    expect(prompt).toHaveBeenCalledTimes(2);
    // The text offered is the address without its scheme.
    expect(prompt.mock.calls[1][1]).toBe('example.com/x');
    expect(state.value).toBe('First line\nSec[site](https://example.com/x)ond');
  });

  it('with only a cursor, uses the URL without its scheme as the text when the text prompt is left as offered', async () => {
    const { editor, lines, state } = await mount('Call us');
    select(textNode(lines()[0]), 7, 7);
    await fire(editor, 'keyup', { key: 'End' });
    vi.spyOn(window, 'prompt').mockImplementation((_m, d) => (String(_m).startsWith('Enter URL') ? 'tel:+1-555-123-4567' : d ?? null));
    await ctrlK(editor);
    expect(state.value).toBe('Call us[+1-555-123-4567](tel:+1-555-123-4567)');
  });

  it('with the cursor on the editor itself rather than a line, still saves the link inside a line', async () => {
    const { editor, state } = await mount('');
    const range = document.createRange();
    range.setStart(editor, 0);
    range.collapse(true);
    window.getSelection()!.removeAllRanges();
    window.getSelection()!.addRange(range);
    await fire(editor, 'keyup', { key: 'End' });
    const answers = ['https://example.com/e', 'site'];
    vi.spyOn(window, 'prompt').mockImplementation(() => answers.shift() ?? null);
    await ctrlK(editor);
    expect(state.value).toBe('[site](https://example.com/e)');
    expect(editor.querySelectorAll('[data-om-line] a')).toHaveLength(1);
    expect(editor.querySelectorAll(':scope > a')).toHaveLength(0);
  });

  it('with only a cursor, cancelling the link-text prompt inserts nothing', async () => {
    const { editor, lines, state } = await mount('Call now');
    select(textNode(lines()[0]), 5, 5);
    await fire(editor, 'keyup', { key: 'ArrowLeft' });
    const answers: (string | null)[] = ['tel:+1-555-123-4567', null];
    const prompt = vi.spyOn(window, 'prompt').mockImplementation(() => answers.shift() ?? null);
    await ctrlK(editor);
    expect(prompt).toHaveBeenCalledTimes(2);
    expect(state.value).toBe('Call now');
    expect(editor.querySelector('a')).toBeNull();
  });

  it('with a selection, links the selected words as before', async () => {
    const { editor, lines, state } = await mount('First line\nSecond');
    select(textNode(lines()[1]), 0, 6);
    await fire(editor, 'mouseup');
    const prompt = vi.spyOn(window, 'prompt').mockImplementation(() => 'mailto:service@example.com');
    await ctrlK(editor);
    expect(prompt).toHaveBeenCalledTimes(1);
    expect(state.value).toBe('First line\n[Second](mailto:service@example.com)');
  });
});

function lineOf(raw: string): HTMLElement {
  const el = document.createElement('div');
  el.innerHTML = displayLineHtml(raw);
  document.body.appendChild(el);
  return el;
}

describe('link text is literal apart from explicit markers', () => {
  it('keeps underscores and asterisks in non-URL link text', () => {
    for (const raw of ['[e2e_bare_link](https://example.com/a)', 'See [Bold bare https://example.com/e2e_bare_link](https://example.com/e2e_bare_link)', '[a*b*c](tel:123)']) {
      const line = lineOf(raw);
      expect(line.querySelector('em'), raw).toBeNull();
      expect(formatRichText(raw)).not.toContain('<em');
    }
    expect(lineOf('[e2e_bare_link](https://example.com/a)').querySelector('a')!.textContent).toBe('e2e_bare_link');
  });

  it('still applies {i} and {b} around or inside a link, and _emphasis_ outside it', () => {
    const inside = lineOf('[{i}x_y{/i} and {b}z{/b}](https://example.com/a)');
    expect(inside.querySelector('a em')!.textContent).toBe('x_y');
    expect(inside.querySelector('a strong')!.textContent).toBe('z');
    const around = lineOf('{i}see [a_b](https://example.com/a) now{/i}');
    expect(around.querySelector('em a')!.textContent).toBe('a_b');
    expect(lineOf('_note_ [a_b](https://example.com/a)').querySelectorAll('em')).toHaveLength(1);
  });

  it('round-trips across two saves', () => {
    for (const [raw, link] of [
      ['Mail [e2e_bare_link](mailto:service@example.com) and _note_', '[e2e_bare_link](mailto:service@example.com)'],
      ['{b}Bold [a_b*c*](https://example.com/a_b){/b} after', '[a_b*c*](https://example.com/a_b)'],
      ['[{i}x_y{/i}](tel:+1-555-123-4567)', '[{i}x_y{/i}](tel:+1-555-123-4567)'],
    ]) {
      const once = serializeLineEl(lineOf(raw));
      const twice = serializeLineEl(lineOf(once));
      expect(twice, raw).toBe(once);
      expect(lineOf(twice).innerHTML, raw).toBe(lineOf(once).innerHTML);
      expect(once, raw).toContain(link);
    }
  });
});
