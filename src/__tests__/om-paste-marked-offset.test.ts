// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { RichTextArea } from '@/components/RichTextArea';
import { visibleRichText } from '@/lib/om-rich-text';

// Paste into the body editor: the caret and selection are on-screen offsets, and the saved
// text holds markers, so the paste must land where the caret is on screen.

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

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
    root.render(createElement(RichTextArea, { value: initial, onChange: (v: string) => (state.value = v) }));
  });
  const editor = host.querySelector<HTMLElement>('[contenteditable=true]')!;
  const lines = () => [...editor.querySelectorAll<HTMLElement>('[data-om-line]')];
  return { editor, lines, state };
}

// The DOM point at an on-screen offset. At a boundary between two text nodes, 'end' picks the
// end of the earlier node (inside a mark that ends there), 'start' the start of the later one.
function pointAt(line: HTMLElement, offset: number, side: 'end' | 'start' = 'end'): { node: Node; offset: number } {
  const w = document.createTreeWalker(line, NodeFilter.SHOW_TEXT);
  const nodes: { node: Text; at: number }[] = [];
  let seen = 0;
  for (let n = w.nextNode() as Text | null; n; n = w.nextNode() as Text | null) {
    nodes.push({ node: n, at: seen });
    seen += n.data.length;
  }
  if (!nodes.length) return { node: line, offset: 0 };
  const hit =
    side === 'end'
      ? nodes.find((p) => offset <= p.at + p.node.data.length)
      : nodes.find((p) => offset < p.at + p.node.data.length) || nodes[nodes.length - 1];
  const p = hit || nodes[nodes.length - 1];
  return { node: p.node, offset: Math.min(p.node.data.length, Math.max(0, offset - p.at)) };
}

function select(a: HTMLElement, s: number, b: HTMLElement, e: number, side: 'end' | 'start' = 'end') {
  const p = pointAt(a, s, side);
  const q = pointAt(b, e, side);
  const r = document.createRange();
  r.setStart(p.node, p.offset);
  r.setEnd(q.node, q.offset);
  const sel = window.getSelection()!;
  sel.removeAllRanges();
  sel.addRange(r);
}

async function paste(editor: HTMLElement, text: string) {
  const ev = new Event('paste', { bubbles: true, cancelable: true });
  Object.defineProperty(ev, 'clipboardData', { value: { getData: (t: string) => (t === 'text/plain' ? text : '') } });
  await act(async () => {
    editor.dispatchEvent(ev);
  });
  expect(ev.defaultPrevented).toBe(true);
}

// The caret after the paste: line index and on-screen offset.
function caret(lines: HTMLElement[]): { line: number; at: number } {
  const r = window.getSelection()!.getRangeAt(0);
  const line = lines.findIndex((l) => l.contains(r.startContainer));
  const pre = document.createRange();
  pre.selectNodeContents(lines[line]);
  pre.setEnd(r.startContainer, r.startOffset);
  return { line, at: pre.toString().length };
}

async function pasteAt(initial: string, at: number, text: string, side: 'end' | 'start' = 'end') {
  const m = await mount(initial);
  const l = m.lines()[0];
  select(l, at, l, at, side);
  await paste(m.editor, text);
  return { value: m.state.value, caret: caret(m.lines()), lines: m.lines };
}

// Sub/sup become marks once that support is on main; until then the markers are plain text.
const SUBSUP_MARKS = visibleRichText('{sub}2{/sub}') === '2';

describe('paste into a line with marks lands at the on-screen caret', () => {
  it('reported repro: {b} line, End, paste " tail"', async () => {
    const r = await pasteAt('a{b}bb{/b} c', 5, ' tail');
    expect(r.value).toBe('a{b}bb{/b} c tail');
    expect(r.caret).toEqual({ line: 0, at: 10 });
  });

  it('reported repro: bold word mid-line, End, paste "!" (no literal "{!/b}")', async () => {
    const r = await pasteAt('{b}word{/b} end', 8, '!');
    expect(r.value).toBe('{b}word{/b} end!');
    expect(r.lines()[0].textContent).toBe('word end!');
  });

  it.each([
    ['b', '{b}', '{/b}'],
    ['i', '{i}', '{/i}'],
    ['u', '{u}', '{/u}'],
  ])('{%s}: before, at the start, inside, at the end and after the mark', async (_k, o, c) => {
    const line = `a${o}bb${c} c`;
    // on-screen "abb c": 0 line start, 1 before the mark, 2 inside, 3 mark end, 4 after the space, 5 line end
    const cases: [number, string][] = [
      [0, `Xa${o}bb${c} c`],
      [1, `aX${o}bb${c} c`],
      [2, `a${o}b${c}X${o}b${c} c`],
      [3, `a${o}bb${c}X c`],
      [4, `a${o}bb${c} Xc`],
      [5, `a${o}bb${c} cX`],
    ];
    for (const [at, want] of cases) {
      for (const side of ['end', 'start'] as const) {
        const r = await pasteAt(line, at, 'X', side);
        expect(r.value, `at ${at} (${side})`).toBe(want);
        expect(r.caret, `caret at ${at} (${side})`).toEqual({ line: 0, at: at + 1 });
        act(() => root?.unmount());
        root = null;
        document.body.innerHTML = '';
      }
    }
  });

  it('between two marks and inside nested marks', async () => {
    expect((await pasteAt('{b}x{/b}{i}y{/i} z', 1, 'MID')).value).toBe('{b}x{/b}MID{i}y{/i} z');
    expect((await pasteAt('{b}{i}bi{/i}{/b} z', 1, 'N')).value).toBe('{b}{i}b{/i}{/b}N{b}{i}i{/i}{/b} z');
    expect((await pasteAt('{b}{i}bi{/i}{/b} z', 2, 'N')).value).toBe('{b}{i}bi{/i}{/b}N z');
    expect((await pasteAt('p {u}{b}q{/b}r{/u} s', 3, 'N')).value).toBe('p {b}{u}q{/u}{/b}N{u}r{/u} s');
  });

  it('multi-character paste that itself holds markers keeps them', async () => {
    const r = await pasteAt('a{b}bb{/b} c', 5, ' and {i}more{/i}');
    expect(r.value).toBe('a{b}bb{/b} c and {i}more{/i}');
    expect(r.lines()[0].textContent).toBe('abb c and more');
    expect(r.caret).toEqual({ line: 0, at: 14 });
  });

  it('a selection that spans a mark boundary is replaced by the paste', async () => {
    const m = await mount('one {b}bold{/b} two');
    const l = m.lines()[0];
    select(l, 2, l, 6); // "e bo"
    await paste(m.editor, 'Z');
    expect(m.state.value).toBe('onZ{b}ld{/b} two');
    expect(caret(m.lines())).toEqual({ line: 0, at: 3 });
  });

  it('a selection from inside a mark to inside another is replaced', async () => {
    const m = await mount('{i}abc{/i} mid {u}def{/u}');
    const l = m.lines()[0];
    select(l, 1, l, 10); // "bc mid de"
    await paste(m.editor, '-');
    expect(m.state.value).toBe('{i}a{/i}-{u}f{/u}');
  });

  it('multi-line paste at a mark end splits the line at the on-screen caret', async () => {
    const m = await mount('first\na{b}bb{/b} c\nlast');
    const l = m.lines()[1];
    select(l, 3, l, 3);
    await paste(m.editor, 'X\nmiddle\nY');
    expect(m.state.value).toBe('first\na{b}bb{/b}X\nmiddle\nY c\nlast');
    expect(caret(m.lines())).toEqual({ line: 3, at: 1 });
  });

  it('multi-line paste over a selection across two marked lines', async () => {
    const m = await mount('a{b}bc{/b}\n{i}de{/i}f\ng');
    const ls = m.lines();
    select(ls[0], 2, ls[1], 1); // "c" .. "d"
    await paste(m.editor, '1\n2');
    expect(m.state.value).toBe('a{b}b{/b}1\n2{i}e{/i}f\ng');
    expect(caret(m.lines())).toEqual({ line: 1, at: 1 });
  });

  it('centred line: paste at the line start goes after the alignment and keeps it', async () => {
    const r = await pasteAt('{align:center}c{b}d{/b}', 0, 'X');
    expect(r.value).toBe('{align:center}Xc{b}d{/b}');
    const r2 = await pasteAt('{align:right}c{b}d{/b} e', 2, 'Y');
    expect(r2.value).toBe('{align:right}c{b}d{/b}Y e');
  });

  it('paste at the start of an indented marked line keeps the indent', async () => {
    const r = await pasteAt('    {b}x{/b} y', 0, 'P');
    expect(r.value).toBe('    P{b}x{/b} y');
  });

  it('sub/sup lines: after, before, inside and at the line ends', async () => {
    const line = 'H{sub}23{/sub}O ft{sup}2{/sup} z';
    const m = await mount(line);
    const shown = m.lines()[0].textContent || '';
    act(() => root?.unmount());
    root = null;
    document.body.innerHTML = '';
    const end = shown.length;
    expect((await pasteAt(line, end, ' tail')).value).toBe(line + ' tail');
    expect((await pasteAt(line, 0, 'S ')).value).toBe('S ' + line);
    // right after the sub mark, before "O"
    const afterSub = shown.indexOf('O');
    expect((await pasteAt(line, afterSub, 'X')).value).toBe('H{sub}23{/sub}XO ft{sup}2{/sup} z');
    // between "2" and "3" inside the sub mark
    const inSub = shown.indexOf('3');
    expect((await pasteAt(line, inSub, 'X')).value).toBe(
      SUBSUP_MARKS ? 'H{sub}2{/sub}X{sub}3{/sub}O ft{sup}2{/sup} z' : 'H{sub}2X3{/sub}O ft{sup}2{/sup} z'
    );
    // right before " z", after the sup mark
    const afterSup = shown.lastIndexOf(' z');
    expect((await pasteAt(line, afterSup, 'Y')).value).toBe('H{sub}23{/sub}O ft{sup}2{/sup}Y z');
  });
});

describe('plain lines paste exactly as before', () => {
  // The previous handler, which is right whenever on-screen and saved text are the same.
  const before = (raw: string, s: number, e: number, p: string) => raw.slice(0, s) + p + raw.slice(e);
  const PLAIN = [
    'plain text line',
    'a {subject} {supply} {x} [x] (y) back\\slash',
    'see {xref:s5_11} now',
    'tabs\tand  spaces  ',
    'emoji \u{1F600} and \u00b0C \u2264 5',
    '',
  ];
  it.each(PLAIN)('every offset and selection: %j', async (raw) => {
    const n = raw.length;
    const spots: [number, number][] = [];
    for (let s = 0; s <= n; s++) for (const e of [s, Math.min(n, s + 3), n]) spots.push([s, e]);
    for (const [s, e] of spots) {
      if (/[\ud800-\udfff]/.test(raw[s - 1] || '') && /[\udc00-\udfff]/.test(raw[s] || '')) continue;
      if (/[\udc00-\udfff]/.test(raw[e] || '')) continue;
      for (const p of ['Q', 'two words', 'x\ny', 'a\n\n    b']) {
        const m = await mount(raw);
        const l = m.lines()[0];
        select(l, s, l, e);
        await paste(m.editor, p);
        expect(m.state.value, `${s}-${e} ${JSON.stringify(p)}`).toBe(before(raw, s, e, p));
        const parts = p.split('\n');
        const want = parts.length === 1 ? { line: 0, at: s + p.length } : { line: parts.length - 1, at: parts[parts.length - 1].trimStart().length };
        expect(caret(m.lines()), `caret ${s}-${e} ${JSON.stringify(p)}`).toEqual(want);
        act(() => root?.unmount());
        root = null;
        document.body.innerHTML = '';
      }
    }
  });

  it('paste with no selection appends to the last line, as before', async () => {
    const m = await mount('one\na{b}b{/b}');
    window.getSelection()!.removeAllRanges();
    await paste(m.editor, ' end');
    expect(m.state.value).toBe('one\na{b}b{/b} end');
  });
});
