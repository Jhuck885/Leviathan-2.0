// @vitest-environment jsdom
/**
 * Empty lines (several Enter presses in a row) must survive cell serialize/parse,
 * body rich-text Enter, and print formatting. Fails on main where serializeCell and
 * parseCellChoices strip trailing newlines and formatRichText collapses blank runs.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { RichTextArea } from '@/components/RichTextArea';
import { parseCellChoices, serializeCell } from '@/lib/om-media';
import { formatRichText, keepFieldText } from '@/lib/om-rich-text';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('cell serialize/parse keeps consecutive empty lines', () => {
  it('round-trips trailing Enter presses with no checkbox choices', () => {
    const typed = 'Possible cause\n\n\n';
    const stored = serializeCell(typed, []);
    expect(stored).toBe(typed);
    expect(parseCellChoices(stored).rest).toBe(typed);
  });

  it('round-trips empty lines between text', () => {
    const typed = 'Cause A\n\n\nCause B';
    const stored = serializeCell(typed, []);
    expect(stored).toBe(typed);
    expect(parseCellChoices(stored).rest).toBe(typed);
  });

  it('still separates checkbox choices from the body', () => {
    const stored = serializeCell('Body line\n\n', [{ on: true, label: 'Done' }]);
    expect(stored).toBe('Body line\n{check:on}Done');
    const parsed = parseCellChoices(stored);
    expect(parsed.choices).toEqual([{ on: true, label: 'Done' }]);
    expect(parsed.rest).toBe('Body line');
  });
});

describe('formatRichText keeps consecutive empty lines', () => {
  it('emits one om-blank per empty line between text', () => {
    const one = formatRichText('A\n\nB');
    const two = formatRichText('A\n\n\nB');
    const three = formatRichText('A\n\n\n\nB');
    const blanks = (html: string) => (html.match(/om-blank/g) || []).length;
    expect(blanks(one)).toBe(1);
    expect(blanks(two)).toBe(2);
    expect(blanks(three)).toBe(3);
  });

  it('single empty line between text is unchanged (print freeze parity)', () => {
    const html = formatRichText('A\n\nB');
    expect(html).toContain('om-blank');
    expect((html.match(/om-blank/g) || []).length).toBe(1);
    expect(html).toContain('>A<');
    expect(html).toContain('>B<');
  });

  it('keepFieldText still strips trailing newlines (print freeze parity)', () => {
    expect(keepFieldText('A\n\n\n')).toBe('A');
  });

  it('formatRichText still prints consecutive empties that sit between text', () => {
    // Trailing-only empties are stripped by keepFieldText; internal ones print.
    expect((formatRichText('A\n\n\nB').match(/om-blank/g) || []).length).toBe(2);
  });
});

describe('RichTextArea Enter on an empty line', () => {
  let root: Root | null = null;
  afterEach(() => {
    act(() => root?.unmount());
    root = null;
    document.body.innerHTML = '';
  });

  async function mount(initial: string) {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const state = { value: initial };
    await act(async () => {
      root = createRoot(host);
      root.render(
        createElement(RichTextArea, {
          value: initial,
          onChange: (v: string) => {
            state.value = v;
          },
        })
      );
    });
    const editor = host.querySelector<HTMLElement>('[contenteditable=true]')!;
    const lines = () => [...editor.querySelectorAll<HTMLElement>('[data-om-line]')];
    return { editor, lines, state, host };
  }

  function placeCaretOn(line: HTMLElement) {
    const sel = window.getSelection()!;
    const r = document.createRange();
    r.selectNodeContents(line);
    r.collapse(true);
    sel.removeAllRanges();
    sel.addRange(r);
  }

  async function pressEnter(editor: HTMLElement) {
    await act(async () => {
      editor.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
      );
    });
  }

  it('allows several empty lines in a row from Enter', async () => {
    const { editor, lines, state } = await mount('First line');
    expect(lines()).toHaveLength(1);
    placeCaretOn(lines()[0]);
    // Move caret to end
    const sel = window.getSelection()!;
    const r = document.createRange();
    r.selectNodeContents(lines()[0]);
    r.collapse(false);
    sel.removeAllRanges();
    sel.addRange(r);

    await pressEnter(editor);
    expect(lines().length).toBeGreaterThanOrEqual(2);
    placeCaretOn(lines()[lines().length - 1]);
    await pressEnter(editor);
    placeCaretOn(lines()[lines().length - 1]);
    await pressEnter(editor);

    // Three Enter presses after text → text + 3 empty lines = 4 lines, value has 3 newlines after text
    expect(lines().length).toBe(4);
    expect(state.value).toBe('First line\n\n\n');
  });
});
