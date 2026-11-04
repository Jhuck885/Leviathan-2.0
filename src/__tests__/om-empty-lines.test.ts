// @vitest-environment jsdom
/**
 * Empty lines (several Enter presses in a row) must survive cell serialize/parse,
 * body rich-text Enter, and print formatting. Cells + body keep consecutive empties;
 * safety callouts still collapse blank runs.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { RichTextArea } from '@/components/RichTextArea';
import { parseCellChoices, serializeCell } from '@/lib/om-media';
import { formatRichText, keepFieldText } from '@/lib/om-rich-text';
import { renderSafetyAlertHtml } from '@/lib/om-safety';
import { blocksFromHtmlForTests } from '@/lib/om-pdf-write';
import { renderSectionTableHtml } from '@/lib/om-preview-media';
import type { SectionTable } from '@/lib/om-media';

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

describe('formatRichText blank runs (SG CLEAR)', () => {
  const PARA =
    '<div class="om-blank" style="height:4px;margin:0;padding:0;line-height:0;"></div>';
  const LINE =
    '<div class="om-blank om-blank-line" style="height:1.2em;margin:0;padding:0;line-height:1.2;"></div>';

  it('body blank runs keep 2 and 3 empties (first 4px, extras 1.2em)', () => {
    // Body path now passes keepBlankRuns (om-document-html bodyPara).
    const one = formatRichText('A\n\nB', { keepBlankRuns: true });
    const two = formatRichText('A\n\n\nB', { keepBlankRuns: true });
    const three = formatRichText('A\n\n\n\nB', { keepBlankRuns: true });
    expect(one).toContain(PARA);
    expect(one).not.toContain('om-blank-line');
    expect((one.match(/om-blank/g) || []).length).toBe(1);
    expect(two).toContain(PARA);
    expect(two).toContain(LINE);
    expect((two.match(/om-blank-line/g) || []).length).toBe(1);
    expect(three.split(PARA).length - 1).toBe(1);
    expect((three.match(/om-blank-line/g) || []).length).toBe(2);
  });

  it('single body gap stays byte-identical to the existing 4px om-blank', () => {
    // First blank only — same markup as pre-#172 / cells-only single gap.
    const body = formatRichText('A\n\nB', { keepBlankRuns: true });
    const collapsed = formatRichText('A\n\nB');
    expect(body).toBe(collapsed);
    expect(body).toContain(PARA);
    expect(body).not.toContain('om-blank-line');
  });

  it('safety callouts still collapse blank runs (default path)', () => {
    // om-safety renderSafetyAlertHtml uses formatRichText without keepBlankRuns.
    const one = formatRichText('A\n\nB');
    const two = formatRichText('A\n\n\nB');
    const three = formatRichText('A\n\n\n\nB');
    expect(one).toContain(PARA);
    expect(one).not.toContain('om-blank-line');
    expect((one.match(/om-blank/g) || []).length).toBe(1);
    expect(two).toBe(one);
    expect(three).toBe(one);
  });

  it('cell with 2 empty lines: one 4px spacer + one 1.2em line (Designer)', () => {
    // 3 Enters between text → 2 empty lines. keepBlankRuns from cell render path.
    const html = formatRichText('Line one\n\n\nLine two', { keepBlankRuns: true });
    expect(html).toContain(PARA);
    expect(html).toContain(LINE);
    expect((html.match(/om-blank-line/g) || []).length).toBe(1);
    expect(html.indexOf(PARA)).toBeLessThan(html.indexOf(LINE));
  });

  it('cell with 3 empty lines: one 4px spacer + two 1.2em lines (Designer)', () => {
    const html = formatRichText('A\n\n\n\nB', { keepBlankRuns: true });
    expect(html.split(PARA).length - 1).toBe(1);
    expect((html.match(/om-blank-line/g) || []).length).toBe(2);
  });

  it('trailing-only Enters in a cell print nothing extra', () => {
    // keepFieldText strips trailing newlines (#146 guard); cell path too.
    expect(formatRichText('Line one\n\n\n', { keepBlankRuns: true })).not.toContain('om-blank');
    expect(formatRichText('\n\n\n', { keepBlankRuns: true })).toBe('');
    expect(keepFieldText('Line one\n\n\n')).toBe('Line one');
  });

  it('single empty line with keepBlankRuns stays the existing 4px om-blank', () => {
    const html = formatRichText('A\n\nB', { keepBlankRuns: true });
    expect(html).toContain(PARA);
    expect(html).not.toContain('om-blank-line');
    expect((html.match(/om-blank/g) || []).length).toBe(1);
  });
});

describe('om-pdf-write maps om-blank spacers to matching gaps', () => {
  it('cell keepBlankRuns: first blank → 4pt gap; additional → line gap', () => {
    const html = formatRichText('A\n\n\nB', { keepBlankRuns: true });
    const blocks = blocksFromHtmlForTests(html);
    const gaps = blocks.filter((b) => b.kind === 'gap');
    expect(gaps).toHaveLength(2);
    expect(gaps[0]).toEqual({ kind: 'gap' });
    expect(gaps[1]).toEqual({ kind: 'gap', line: true });
  });

  it('callout/default collapse: single 4pt gap only', () => {
    const html = formatRichText('A\n\n\nB');
    const gaps = blocksFromHtmlForTests(html).filter((b) => b.kind === 'gap');
    expect(gaps).toEqual([{ kind: 'gap' }]);
  });

  it('body keepBlankRuns: first blank → 4pt gap; additional → line gap', () => {
    const html = formatRichText('A\n\n\nB', { keepBlankRuns: true });
    const gaps = blocksFromHtmlForTests(html).filter((b) => b.kind === 'gap');
    expect(gaps).toHaveLength(2);
    expect(gaps[0]).toEqual({ kind: 'gap' });
    expect(gaps[1]).toEqual({ kind: 'gap', line: true });
  });
});


describe('om-preview-media cell path passes keepBlankRuns', () => {
  it('table cell with 2 empty lines emits 4px + 1.2em spacers', () => {
    const tbl = {
      id: 't1',
      title: 'Probe',
      headers: ['Cause'],
      rows: [['Line one\n\n\nLine two']],
      colWidths: [100],
    } as SectionTable;
    const html = renderSectionTableHtml(tbl, '#00468B');
    expect(html).toContain('om-blank-line');
    expect(html).toContain('height:4px');
    expect(html).toContain('height:1.2em');
    expect((html.match(/om-blank-line/g) || []).length).toBe(1);
  });

  it('table cell trailing-only Enters print no blank spacers', () => {
    const tbl = {
      id: 't2',
      title: 'Probe',
      headers: ['Cause'],
      rows: [['Line one\n\n\n']],
      colWidths: [100],
    } as SectionTable;
    const html = renderSectionTableHtml(tbl, '#00468B');
    expect(html).not.toContain('om-blank');
  });
});

describe('safety callout HTML still collapses (om-safety)', () => {
  it('renderSafetyAlertHtml collapses consecutive empties in the message', () => {
    const html = renderSafetyAlertHtml({
      id: 'a1',
      type: 'WARNING',
      message: 'Stay clear\n\n\nOf moving parts',
    });
    expect(html).toContain('om-blank');
    expect(html).not.toContain('om-blank-line');
    expect((html.match(/om-blank/g) || []).length).toBe(1);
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
