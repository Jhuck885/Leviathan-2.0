// @vitest-environment jsdom
import * as React from 'react';
import { act, createElement, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PDFDocument, PDFName, PDFRawStream, PDFRef, decodePDFRawStream } from 'pdf-lib';
import { RichTextArea } from '@/components/RichTextArea';
import { SectionMediaControls } from '@/components/SectionMediaControls';
import {
  applyRichStyle,
  canonicalizeRichText,
  displayLineHtml,
  fieldScriptAt,
  formatInlineMarks,
  formatRichText,
  formatScriptMarks,
  parseRichRuns,
  scriptForKey,
  serializeLineEl,
  SCRIPT_TITLE,
  stripRichMarkers,
  stripScriptMarks,
  toggleFieldScript,
  visibleRichText,
} from '@/lib/om-rich-text';
import { writeOmPdfBytes } from '@/lib/om-pdf-write';
import { renderSectionTableHtml } from '@/lib/om-preview-media';
import { renderOneFigureHtml } from '@/lib/om-figure-html';

const renderFigureHtml = (img: { id: string; dataUrl?: string; caption?: string }, n: number) =>
  renderOneFigureHtml('s', img, new Map([[`s::${img.id}`, n]]));
import { searchSectionText } from '@/lib/om-section-text';
import type { SectionMedia, SectionTable } from '@/lib/om-media';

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

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const H2O2 = 'H{sub}2{/sub}O{sub}2{/sub}';
const USE_CASES: [string, string][] = [
  [H2O2, 'H2O2'],
  ['KMnO{sub}4{/sub}', 'KMnO4'],
  ['Na{sub}2{/sub}S{sub}2{/sub}O{sub}5{/sub}', 'Na2S2O5'],
  ['ft{sup}2{/sup}', 'ft2'],
  ['in{sup}2{/sup}', 'in2'],
  ['70 \u00B0F', '70 \u00B0F'],
];

describe('sub/superscript marks: stored text', () => {
  it('parses {sub}/{sup} into runs and writes them back unchanged', () => {
    USE_CASES.forEach(([raw]) => expect(canonicalizeRichText(raw)).toBe(raw));
    expect(parseRichRuns('H{sub}2{/sub}O')).toEqual([
      { text: 'H', b: false, i: false, u: false, color: null, size: null },
      { text: '2', b: false, i: false, u: false, color: null, size: null, script: 'sub' },
      { text: 'O', b: false, i: false, u: false, color: null, size: null },
    ]);
    expect(parseRichRuns('ft{SUP}2{/SUP}')[1]).toMatchObject({ text: '2', script: 'sup' });
  });

  it('keeps the other marks open around a sub/superscript and never nests the two', () => {
    expect(canonicalizeRichText('{b}KMnO{sub}4{/sub}{/b}')).toBe('{b}KMnO{sub}4{/sub}{/b}');
    expect(canonicalizeRichText('{sub}a{sup}b{/sup}c{/sub}')).toBe('{sub}a{/sub}{sup}b{/sup}{sub}c{/sub}');
    expect(canonicalizeRichText('{color:#C41230}H{sub}2{/sub}{/color}')).toBe('{color:#C41230}H{sub}2{/sub}{/color}');
    // A mark that starts where another one ends.
    expect(canonicalizeRichText('{b}H{/b}{sub}2{/sub}')).toBe('{b}H{/b}{sub}2{/sub}');
    expect(canonicalizeRichText('{sub}2{/sub}{i}x{/i}')).toBe('{sub}2{/sub}{i}x{/i}');
  });

  it('reads and searches as the plain characters', () => {
    USE_CASES.forEach(([raw, plain]) => {
      expect(visibleRichText(raw)).toBe(plain);
      expect(stripRichMarkers(raw)).toBe(plain);
    });
    expect(stripRichMarkers('[H{sub}2{/sub}O](https://example.com/a)')).toBe('[H2O](https://example.com/a)');
    const hits = searchSectionText([{ key: 's', major: 1, sectionNum: '1.1', title: 'Chem', level: 2, body: `Dose ${H2O2} slowly` } as never], 'H2O2');
    expect(hits.map((h) => h.snippet)).toEqual(['Dose H2O2 slowly']);
  });

  it('x\u2082 / x\u00B2 on a selection: on, off again, and the other one switches it', () => {
    const on = applyRichStyle('H2O2', 1, 2, 'sub');
    expect(on).toBe('H{sub}2{/sub}O2');
    expect(applyRichStyle(on, 1, 2, 'sub')).toBe('H2O2');
    expect(applyRichStyle(on, 1, 2, 'sup')).toBe('H{sup}2{/sup}O2');
    // A mixed selection turns all of it on.
    expect(applyRichStyle(on, 1, 4, 'sub')).toBe('H{sub}2O2{/sub}');
    expect(applyRichStyle('{b}ft2{/b}', 2, 3, 'sup')).toBe('{b}ft{sup}2{/sup}{/b}');
  });
});

describe('sub/superscript marks: rendering', () => {
  it('draws <sub>/<sup> in body text, preview and print, without changing line height', () => {
    const html = formatRichText(`${H2O2} per ft{sup}2{/sup}`);
    expect(html).toContain('H<sub class="om-sub" style="font-size:70%;line-height:0;position:relative;vertical-align:baseline;bottom:-0.25em">2</sub>O');
    expect(html).toContain('ft<sup class="om-sup" style="font-size:70%;line-height:0;position:relative;vertical-align:baseline;top:-0.5em">2</sup>');
    expect(html).not.toContain('{sub}');
    expect(html).not.toContain('{/sup}');
  });

  it('draws them in header and title rows, captions and table titles', () => {
    expect(formatInlineMarks('Area (ft{sup}2{/sup})')).toContain('ft<sup class="om-sup"');
    expect(formatScriptMarks('KMnO{sub}4{/sub} &amp; in{sup}2{/sup} {b}x{/b}')).toBe(
      'KMnO<sub class="om-sub" style="font-size:70%;line-height:0;position:relative;vertical-align:baseline;bottom:-0.25em">4</sub> &amp; in<sup class="om-sup" style="font-size:70%;line-height:0;position:relative;vertical-align:baseline;top:-0.5em">2</sup> {b}x{/b}'
    );
    // A stray mark is dropped, not printed.
    expect(formatScriptMarks('a{sub}b')).toBe('ab');
    expect(stripScriptMarks('Tank {sub}A{/sub}')).toBe('Tank A');
    const tbl = renderSectionTableHtml(
      { id: 't', title: `Dosing ${H2O2}`, headers: ['Area (ft{sup}2{/sup})', 'Chem'], colWidths: [50, 50], rows: [['Title {sub}T{/sub}', ''], ['12 in{sup}2{/sup}', 'KMnO{sub}4{/sub}']], rowKinds: ['title', 'data'], variant: 'grid' } as SectionTable,
      '#1F58A5'
    );
    expect(tbl).toContain('Dosing H<sub class="om-sub"');
    expect(tbl).toContain('ft<sup class="om-sup"');
    expect(tbl).toContain('Title <sub class="om-sub"');
    expect(tbl).toContain('in<sup class="om-sup"');
    expect(tbl).toContain('KMnO<sub class="om-sub"');
    const fig = renderFigureHtml({ id: 'f', dataUrl: 'data:image/png;base64,AAAA', caption: `Tank of ${H2O2}` }, 3);
    expect(fig).toContain('alt="Tank of H2O2"');
    expect(fig).toContain('Figure \u2013 3 Tank of H<sub class="om-sub"');
  });

  it('editor lines show them and read them back as the same marks', () => {
    USE_CASES.forEach(([raw]) => {
      const el = document.createElement('div');
      el.innerHTML = displayLineHtml(raw);
      expect(serializeLineEl(el)).toBe(raw);
    });
    const el = document.createElement('div');
    el.innerHTML = displayLineHtml('[H{sub}2{/sub}O](https://example.com/a)');
    expect(el.querySelector('a.om-link sub.om-sub')?.textContent).toBe('2');
    expect(canonicalizeRichText(serializeLineEl(el))).toBe('[H{sub}2{/sub}O](https://example.com/a)');
    // Pasted browser markup (<sub>/<sup> with no class) reads the same way.
    const pasted = document.createElement('div');
    pasted.innerHTML = 'ft<sup>2</sup> H<sub>2</sub>O';
    expect(serializeLineEl(pasted)).toBe('ft{sup}2{/sup} H{sub}2{/sub}O');
  });
});

describe('sub/superscript marks: plain fields (table cells, headers, titles, captions)', () => {
  it('wraps the selection, unwraps it, switches it, and puts the selection back', () => {
    const on = toggleFieldScript('H2O2', 1, 2, 'sub');
    expect(on).toEqual({ text: 'H{sub}2{/sub}O2', start: 6, end: 7 });
    expect(toggleFieldScript(on.text, on.start, on.end, 'sub')).toEqual({ text: 'H2O2', start: 1, end: 2 });
    expect(toggleFieldScript(on.text, on.start, on.end, 'sup')).toEqual({ text: 'H{sup}2{/sup}O2', start: 6, end: 7 });
    // Selecting the marks too acts on the same text.
    expect(toggleFieldScript(on.text, 1, 13, 'sub').text).toBe('H2O2');
  });

  it('a caret in marked text acts on that run; elsewhere it opens an empty pair to type into', () => {
    expect(toggleFieldScript('H{sub}2{/sub}O', 7, 7, 'sub')).toEqual({ text: 'H2O', start: 1, end: 2 });
    expect(toggleFieldScript('ft', 2, 2, 'sup')).toEqual({ text: 'ft{sup}{/sup}', start: 7, end: 7 });
  });

  it('never nests: a selection across marked and plain text becomes one run', () => {
    expect(toggleFieldScript('Na{sub}2{/sub}S2O5', 2, 18, 'sub').text).toBe('Na{sub}2S2O5{/sub}');
    expect(toggleFieldScript('{sub}ab{/sub}', 6, 7, 'sup').text).toBe('{sub}a{/sub}{sup}b{/sup}');
  });

  it('reports which one is in force at the caret or across the selection', () => {
    expect(fieldScriptAt('H{sub}2{/sub}O', 7, 7)).toBe('sub');
    expect(fieldScriptAt('H{sub}2{/sub}O', 1, 1)).toBeNull();
    expect(fieldScriptAt('ft{sup}2{/sup}', 7, 8)).toBe('sup');
    expect(fieldScriptAt('H{sub}2{/sub}O', 0, 14)).toBeNull();
  });

  it('shortcuts are Ctrl+, and Ctrl+. and never Chrome zoom', () => {
    const k = (key: string, more: Partial<KeyboardEventInit> = {}) =>
      scriptForKey({ key, ctrlKey: true, metaKey: false, altKey: false, shiftKey: false, ...more });
    expect(k(',')).toBe('sub');
    expect(k('.')).toBe('sup');
    expect(k('=')).toBeNull();
    expect(k('+', { shiftKey: true })).toBeNull();
    expect(k('=', { shiftKey: true })).toBeNull();
    expect(scriptForKey({ key: ',', ctrlKey: false, metaKey: false, altKey: false, shiftKey: false })).toBeNull();
    // AltGr arrives as Ctrl+Alt on Windows keyboards: never a shortcut, with Ctrl or Cmd.
    expect(k(',', { altKey: true })).toBeNull();
    expect(k('.', { altKey: true })).toBeNull();
    expect(scriptForKey({ key: '.', ctrlKey: false, metaKey: true, altKey: true, shiftKey: false })).toBeNull();
    expect(scriptForKey({ key: '.', ctrlKey: false, metaKey: true, altKey: false, shiftKey: false })).toBe('sup');
    expect(SCRIPT_TITLE.sub).toContain('Ctrl+,');
    expect(SCRIPT_TITLE.sup).toContain('Ctrl+.');
  });
});

describe('sub/superscript marks: stray markers', () => {
  it('a {sub} or {sup} marker with no partner never shows as text', () => {
    for (const raw of ['a{/sub}b', '{/SUB}a{/sup}b']) {
      expect(displayLineHtml(raw)).toBe('ab');
      expect(formatRichText(raw)).not.toMatch(/\{\/?su[bp]\}/i);
    }
  });
});

async function writePdf(html: string) {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-10-21T12:00:00Z'));
  try {
    return await writeOmPdfBytes(html, 'T', { loadSymbolFont: () => Promise.resolve(null) });
  } finally {
    vi.useRealTimers();
  }
}

/** Text drawing operations of page 1: font size, text position and the string. */
async function textOps(bytes: Uint8Array): Promise<{ size: number; x: number; y: number; text: string }[]> {
  const pdf = await PDFDocument.load(bytes);
  const page = pdf.getPages()[0];
  const contents = page.node.get(PDFName.of('Contents'));
  const refs = contents instanceof PDFRef ? [contents] : (pdf.context.lookup(contents) as unknown as { asArray(): PDFRef[] }).asArray();
  const out: { size: number; x: number; y: number; text: string }[] = [];
  refs.forEach((r) => {
    const ops = Buffer.from(decodePDFRawStream(pdf.context.lookup(r) as PDFRawStream).decode()).toString('latin1');
    for (const m of ops.matchAll(/\/\S+ ([\d.]+) Tf[\s\S]*?1 0 0 1 ([\d.]+) ([\d.]+) Tm\s*<([0-9A-Fa-f]*)> Tj/g)) {
      out.push({ size: Number(m[1]), x: Number(m[2]), y: Number(m[3]), text: Buffer.from(m[4], 'hex').toString('latin1').replace(/\x96/g, '\u2013') });
    }
  });
  return out;
}

describe('sub/superscript marks: backup text PDF', () => {
  it('draws each mark at 70% size, lowered or raised, right after the text before it', async () => {
    const ops = await textOps(await writePdf(formatRichText(`${H2O2} per ft{sup}2{/sup} at 70 \u00B0F`)));
    expect(ops.map((o) => o.text).join('')).toBe('H2O2 per ft2 at 70 \u00B0F');
    const base = ops[0].y;
    const [h, two, o] = ops;
    expect(h).toMatchObject({ text: 'H', size: 12 });
    expect(two.text).toBe('2');
    expect(two.size).toBeCloseTo(12 * 0.7, 10);
    expect(two.y).toBeCloseTo(base - 1.8, 5);
    // No gap and no overlap: the 2 starts where the H ends (Helvetica H = 8.664 at 12pt).
    expect(two.x).toBeCloseTo(h.x + 8.664, 5);
    expect(o.x).toBeCloseTo(two.x + 4.6704, 5);
    const sup = ops.find((op) => op.text === '2' && op.y > base)!;
    expect(sup.size).toBeCloseTo(12 * 0.7, 10);
    expect(sup.y).toBeCloseTo(base + 4.2, 5);
    // cp1252: the degree sign is still the WinAnsi byte.
    expect(ops[ops.length - 1].text).toBe(' at 70 \u00B0F');
  });

  it('prints table cells, header rows, table titles and figure captions with them', async () => {
    const tbl = renderSectionTableHtml(
      { id: 't', title: `Dosing ${H2O2}`, headers: ['Area (ft{sup}2{/sup})', 'Chem'], colWidths: [50, 50], rows: [['12 in{sup}2{/sup}', 'Na{sub}2{/sub}S{sub}2{/sub}O{sub}5{/sub}']], variant: 'grid' } as SectionTable,
      '#1F58A5'
    );
    const fig = renderFigureHtml({ id: 'f', dataUrl: PNG, caption: 'KMnO{sub}4{/sub} feed' }, 1);
    const ops = await textOps(await writePdf(tbl + fig));
    const lines = new Map<number, string>();
    ops.forEach((op) => {
      const key = [...lines.keys()].find((y) => Math.abs(y - op.y) < 5) ?? op.y;
      lines.set(key, (lines.get(key) || '') + op.text);
    });
    expect([...lines.values()]).toEqual(['Dosing H2O2', 'Area (ft2) | Chem', '12 in2 | Na2S2O5', 'Figure \u2013 1 KMnO4 feed']);
    expect(ops.filter((op) => Math.abs(op.size - 12 * 0.7) < 1e-9).map((op) => op.text).join('')).toBe('2222225' + '4');
  });

  it('places the mark after the text as drawn (no kerning), so they do not overlap in a viewer', async () => {
    // Helvetica kerns "To" by -1.44pt at 12pt, but drawText does not kern: T 7.332 + o 6.672.
    const ops = await textOps(await writePdf(formatRichText('To{sub}2{/sub}')));
    expect(ops[0]).toMatchObject({ text: 'To', x: 54 });
    expect(ops[1].x).toBeCloseTo(54 + 7.332 + 6.672, 5);
  });

  it('a line with no marks is drawn as one string, as before', async () => {
    const ops = await textOps(await writePdf(formatRichText('Dose H2O2 per ft\u00B2')));
    expect(ops).toHaveLength(1);
    expect(ops[0]).toMatchObject({ size: 12, text: 'Dose H2O2 per ft\u00B2' });
  });

  it('WET link colour on a marked line: linked pieces in the link colour, same glyphs, sizes and positions', async () => {
    const body = `<p>Dose H<sub class="om-sub">2</sub>O per <a href="https://example.com/m">ft<sup class="om-sup">2</sup> guide</a> end</p>`;
    const plain = await writeOmPdfBytes(body, 'T', { loadSymbolFont: () => Promise.resolve(null) });
    const blue = await writeOmPdfBytes(body, 'T', { loadSymbolFont: () => Promise.resolve(null), linkColor: '#1F58A5' });
    const glyphs = async (bytes: Uint8Array) =>
      // per glyph, so the split into pieces does not matter
      (await textOps(bytes)).flatMap((o) => Array.from(o.text).map((c) => ({ c, y: o.y.toFixed(3), size: o.size })));
    const flat = (g: { c: string; y: string; size: number }[]) => g.map((x) => `${x.c}@${x.y}/${x.size}`).join('');
    expect(flat(await glyphs(blue))).toBe(flat(await glyphs(plain)));
    const inks = async (bytes: Uint8Array) => {
      const pdf = await PDFDocument.load(bytes);
      const contents = pdf.getPages()[0].node.get(PDFName.of('Contents'));
      const refs = contents instanceof PDFRef ? [contents] : (pdf.context.lookup(contents) as unknown as { asArray(): PDFRef[] }).asArray();
      const out: { rgb: string; text: string }[] = [];
      refs.forEach((r) => {
        const ops = Buffer.from(decodePDFRawStream(pdf.context.lookup(r) as PDFRawStream).decode()).toString('latin1');
        for (const m of ops.matchAll(/([\d.]+) ([\d.]+) ([\d.]+) rg[\s\S]*?<([0-9A-Fa-f]*)> Tj/g)) {
          out.push({ rgb: [m[1], m[2], m[3]].map((n) => Math.round(Number(n) * 255)).join(','), text: Buffer.from(m[4], 'hex').toString('latin1') });
        }
      });
      return out;
    };
    const b = await inks(blue);
    const DEEP = '31,88,165';
    expect(b.filter((x) => x.rgb === DEEP).map((x) => x.text).join('')).toBe('ft2 guide ');
    expect(b.filter((x) => x.rgb !== DEEP).map((x) => x.text).join('')).toBe('Dose H2O per end');
    expect((await inks(plain)).some((x) => x.rgb === DEEP)).toBe(false);
  });

  it('a marked line shows link text without the scheme (#81), in the WET link colour', async () => {
    const raw = 'H{sub}2{/sub}O see [https://example.com/guide](https://example.com/guide) or [mailto:a@b.co](mailto:a@b.co) per ft{sup}2{/sup}';
    const bytes = await writeOmPdfBytes(formatRichText(raw), 'T', { loadSymbolFont: () => Promise.resolve(null), linkColor: '#1F58A5' });
    const ops = await textOps(bytes);
    expect(ops.map((o) => o.text).join('')).toBe('H2O see example.com/guide or a@b.co per ft2');
    const pdf = await PDFDocument.load(bytes);
    const contents = pdf.getPages()[0].node.get(PDFName.of('Contents'));
    const refs = contents instanceof PDFRef ? [contents] : (pdf.context.lookup(contents) as unknown as { asArray(): PDFRef[] }).asArray();
    const blue: string[] = [];
    refs.forEach((r) => {
      const src = Buffer.from(decodePDFRawStream(pdf.context.lookup(r) as PDFRawStream).decode()).toString('latin1');
      for (const m of src.matchAll(/0\.12\d* 0\.34\d* 0\.64\d* rg[\s\S]*?<([0-9A-Fa-f]*)> Tj/g)) blue.push(Buffer.from(m[1], 'hex').toString('latin1'));
    });
    expect(blue.join('')).toBe('example.com/guide a@b.co ');
    const uris = (pdf.getPages()[0].node.Annots()?.asArray() || []).map((a) => String((pdf.context.lookup(a) as unknown as { get(n: PDFName): unknown }).get(PDFName.of('A'))));
    expect(uris.some((u) => u.includes('https://example.com/guide'))).toBe(true);
    expect(uris.some((u) => u.includes('mailto:a@b.co'))).toBe(true);
  });

  it('wraps a long marked line inside the margins', async () => {
    const long = Array.from({ length: 40 }, () => H2O2).join(' ');
    const ops = await textOps(await writePdf(formatRichText(long)));
    const ys = [...new Set(ops.filter((o) => o.size === 12).map((o) => o.y))];
    expect(ys.length).toBeGreaterThan(1);
    const right = Math.max(...ops.map((o) => o.x + (Math.abs(o.size - 12 * 0.7) < 1e-9 ? 4.6704 : 0)));
    expect(right).toBeLessThanOrEqual(612 - 54);
  });

  it('wraps a marked line by its drawn width, with marks at their smaller size', async () => {
    // 18 x x2222 words: ~644pt wide at full size, ~501pt as drawn (2 at 8.4pt), inside the 504pt column.
    const ops = await textOps(await writePdf(formatRichText(Array.from({ length: 18 }, () => 'x{sub}2222{/sub}').join(' '))));
    expect(new Set(ops.filter((o) => o.size === 12).map((o) => o.y)).size).toBe(1);
  });

  it('a link on a marked line covers its text as drawn, without kerning', async () => {
    const bytes = await writePdf('<p>H<sub class="om-sub">2</sub>O <a href="https://example.com/to">To To</a> end</p>');
    const pdf = await PDFDocument.load(bytes);
    const annots = pdf.getPages()[0].node.Annots()!;
    const rect = (pdf.context.lookup(annots.get(0)) as unknown as { get(n: PDFName): { asArray(): { asNumber(): number }[] } })
      .get(PDFName.of('Rect'))
      .asArray()
      .map((n) => n.asNumber());
    // H 8.664 + 2 at 8.4pt 4.6704 + O 9.336 + space 3.336 after the 54pt margin (12pt body)
    expect(rect[0]).toBeCloseTo(54 + 8.664 + 4.6704 + 9.336 + 3.336, 3);
    // T 7.332 + o 6.672 + space 3.336 + T 7.332 + o 6.672, unkerned (scaled from 10pt 26.12)
    expect(rect[2] - rect[0]).toBeCloseTo(31.344, 3);
  });
});

// ---- editor UI ----

async function mountEditor(initial: string) {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const state = { value: initial };
  await act(async () => {
    root = createRoot(host);
    root.render(createElement(RichTextArea, { value: initial, onChange: (v: string) => (state.value = v) }));
  });
  const editor = host.querySelector<HTMLElement>('[contenteditable=true]')!;
  const line = () => editor.querySelector<HTMLElement>('[data-om-line]')!;
  const button = (kind: 'sub' | 'sup') => host.querySelector<HTMLButtonElement>(`button[data-script-button=${kind}]`)!;
  return { host, editor, line, state, button };
}

function selectIn(el: HTMLElement, start: number, end: number) {
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  for (let n = walker.nextNode(); n; n = walker.nextNode()) nodes.push(n as Text);
  const at = (offset: number, isEnd: boolean) => {
    let seen = 0;
    for (const node of nodes) {
      const len = node.data.length;
      if (isEnd ? offset <= seen + len : offset < seen + len) return { node, offset: offset - seen };
      seen += len;
    }
    const last = nodes[nodes.length - 1];
    return { node: last, offset: last.data.length };
  };
  const a = at(start, start === end);
  const b = at(end, true);
  const r = document.createRange();
  r.setStart(a.node, a.offset);
  r.setEnd(b.node, b.offset);
  const sel = window.getSelection()!;
  sel.removeAllRanges();
  sel.addRange(r);
}

async function fire(el: Element, type: string, init: KeyboardEventInit | MouseEventInit = {}) {
  await act(async () => {
    el.dispatchEvent(type.startsWith('key') ? new KeyboardEvent(type, { bubbles: true, cancelable: true, ...init }) : new MouseEvent(type, { bubbles: true, cancelable: true, ...init }));
  });
}

// Pressed toggle: 1px #1565A3 border, #EEF4FA fill, #1565A3 glyph (style guide). Never the red danger look.
function expectPressedLook(b: HTMLElement) {
  const c = b.className.split(/\s+/);
  expect(c).toEqual(expect.arrayContaining(['border', 'border-[#1565A3]', 'bg-[#EEF4FA]', 'text-[#1565A3]']));
  expect(b.className).not.toMatch(/red|bg-white|border-gray-300/);
}
function expectIdleLook(b: HTMLElement) {
  expect(b.className).not.toMatch(/red|#1565A3|#EEF4FA/);
}

describe('sub/superscript: text toolbar', () => {
  it('has x\u2082 and x\u00B2 buttons with tooltips naming the shortcut', async () => {
    const { button } = await mountEditor('H2O');
    expect(button('sub').title).toBe(SCRIPT_TITLE.sub);
    expect(button('sup').title).toBe(SCRIPT_TITLE.sup);
    expect(button('sub').getAttribute('aria-pressed')).toBe('false');
  });

  it('x\u2082 makes the selection subscript, lights up, x\u00B2 switches it, x\u00B2 again turns it off', async () => {
    const { line, state, button, editor } = await mountEditor('H2O2');
    selectIn(line(), 1, 2);
    await fire(editor, 'mouseup');
    await fire(button('sub'), 'mousedown');
    await fire(button('sub'), 'click');
    expect(state.value).toBe('H{sub}2{/sub}O2');
    expect(line().querySelector('sub.om-sub')?.textContent).toBe('2');
    expect(button('sub').getAttribute('aria-pressed')).toBe('true');
    expect(button('sup').getAttribute('aria-pressed')).toBe('false');
    expectPressedLook(button('sub'));
    expect(button('sup').className).not.toContain('#1565A3');
    await fire(button('sup'), 'mousedown');
    await fire(button('sup'), 'click');
    expect(state.value).toBe('H{sup}2{/sup}O2');
    expect(button('sup').getAttribute('aria-pressed')).toBe('true');
    expectPressedLook(button('sup'));
    await fire(button('sup'), 'mousedown');
    await fire(button('sup'), 'click');
    expect(state.value).toBe('H2O2');
    expect(button('sup').getAttribute('aria-pressed')).toBe('false');
  });

  it('lights up when the selection sits inside one subscript text node (double-click, Shift+Arrow)', async () => {
    const { line, button, editor } = await mountEditor('KMnO{sub}4{/sub} ft{sup}2{/sup}');
    const four = line().querySelector('sub')!.firstChild as Text;
    const r = document.createRange();
    r.setStart(four, 0);
    r.setEnd(four, 1);
    window.getSelection()!.removeAllRanges();
    window.getSelection()!.addRange(r);
    await fire(editor, 'keyup', { key: 'ArrowRight', shiftKey: true });
    expect(button('sub').getAttribute('aria-pressed')).toBe('true');
    expect(button('sup').getAttribute('aria-pressed')).toBe('false');
    const two = line().querySelector('sup')!.firstChild as Text;
    r.setStart(two, 0);
    r.setEnd(two, 1);
    await fire(editor, 'mouseup');
    expect(button('sup').getAttribute('aria-pressed')).toBe('true');
    expect(button('sub').getAttribute('aria-pressed')).toBe('false');
  });

  it('Ctrl+, and Ctrl+. toggle them from the keyboard; Ctrl+= does nothing', async () => {
    const { line, state, editor } = await mountEditor('ft2 KMnO4');
    selectIn(line(), 2, 3);
    await fire(editor, 'keydown', { key: '.', ctrlKey: true });
    expect(state.value).toBe('ft{sup}2{/sup} KMnO4');
    selectIn(line(), 8, 9);
    await fire(editor, 'keydown', { key: ',', ctrlKey: true });
    expect(state.value).toBe('ft{sup}2{/sup} KMnO{sub}4{/sub}');
    selectIn(line(), 0, 2);
    await fire(editor, 'keydown', { key: '=', ctrlKey: true });
    expect(state.value).toBe('ft{sup}2{/sup} KMnO{sub}4{/sub}');
  });

  it('the Format menu has Subscript and Superscript too', async () => {
    const { host, line, state } = await mountEditor('in2');
    selectIn(line(), 2, 3);
    const format = host.querySelector<HTMLSelectElement>('select[aria-label=Format]')!;
    await fire(format, 'mousedown');
    await act(async () => {
      format.value = 'sup';
      format.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(state.value).toBe('in{sup}2{/sup}');
  });
});

const table = (): SectionTable => ({
  id: 'tA',
  title: 'Dosing H2O2',
  headers: ['Area ft2', 'Chem'],
  colWidths: [50, 50],
  rows: [['Title T1', ''], ['12 in2', 'KMnO4']],
  rowKinds: ['title', 'data'],
  variant: 'grid',
});

async function mountTable(tbl: SectionTable = table()) {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const state: { media: SectionMedia } = { media: { images: [{ id: 'im', dataUrl: '', caption: 'Tank H2O' }], alerts: [], tables: [tbl] } as SectionMedia };
  function Harness() {
    const [media, setMedia] = useState(state.media);
    return createElement(SectionMediaControls, {
      media,
      onChange: (next: SectionMedia) => {
        state.media = next;
        setMedia(next);
      },
    });
  }
  await act(async () => {
    root = createRoot(host);
    root.render(createElement(Harness));
  });
  const cellButton = (kind: 'sub' | 'sup') => host.querySelector<HTMLButtonElement>(`button[data-cell-script=${kind}]`)!;
  return { host, state, cellButton };
}

async function selectField(el: HTMLInputElement | HTMLTextAreaElement, start: number, end: number) {
  await act(async () => {
    el.focus();
    el.setSelectionRange(start, end);
    el.dispatchEvent(new Event('select', { bubbles: true }));
  });
}

describe('sub/superscript: table cell controls', () => {
  it('x\u2082 / x\u00B2 act on the last cell, header, title row or table title clicked', async () => {
    const { host, state, cellButton } = await mountTable();
    const tbl = () => state.media.tables[0];
    const data = [...host.querySelectorAll<HTMLTextAreaElement>('table textarea')].find((t) => t.value === 'KMnO4')!;
    await selectField(data, 4, 5);
    expect(cellButton('sub').title).toContain('Ctrl+,');
    expect(cellButton('sup').title).toContain('Ctrl+.');
    await fire(cellButton('sub'), 'click');
    expect(tbl().rows[1][1]).toBe('KMnO{sub}4{/sub}');
    expect(cellButton('sub').getAttribute('aria-pressed')).toBe('true');
    await fire(cellButton('sup'), 'click');
    expect(tbl().rows[1][1]).toBe('KMnO{sup}4{/sup}');
    await fire(cellButton('sup'), 'click');
    expect(tbl().rows[1][1]).toBe('KMnO4');

    const header = [...host.querySelectorAll<HTMLInputElement>('th input[type=text]')].find((i) => i.value === 'Area ft2')!;
    await selectField(header, 7, 8);
    await fire(cellButton('sup'), 'click');
    expect(tbl().headers[0]).toBe('Area ft{sup}2{/sup}');

    const titleRow = [...host.querySelectorAll<HTMLInputElement>('input[type=text]')].find((i) => i.value === 'Title T1')!;
    await selectField(titleRow, 7, 8);
    await fire(cellButton('sub'), 'click');
    expect(tbl().rows[0][0]).toBe('Title T{sub}1{/sub}');

    const title = [...host.querySelectorAll<HTMLInputElement>('input[type=text]')].find((i) => i.value === 'Dosing H2O2')!;
    await selectField(title, 8, 9);
    await fire(cellButton('sub'), 'click');
    expect(tbl().title).toBe('Dosing H{sub}2{/sub}O2');
  });

  it('Ctrl+, / Ctrl+. work inside a cell', async () => {
    const { host, state } = await mountTable();
    const cell = [...host.querySelectorAll<HTMLTextAreaElement>('table textarea')].find((t) => t.value === '12 in2')!;
    await selectField(cell, 5, 6);
    await fire(cell, 'keydown', { key: '.', ctrlKey: true });
    expect(state.media.tables[0].rows[1][0]).toBe('12 in{sup}2{/sup}');
  });

  it('x\u2082 / x\u00B2 are disabled, with the reason as the tooltip, until a cell or title of this table is clicked', async () => {
    const { host, cellButton, state } = await mountTable();
    const hint = 'Select text in a cell or the title of this table first.';
    for (const kind of ['sub', 'sup'] as const) {
      expect(cellButton(kind).disabled).toBe(true);
      expect(cellButton(kind).title).toBe('');
      expect(cellButton(kind).getAttribute('aria-pressed')).toBe('false');
    }
    // the reason is the group's styled tooltip (muted 11 px #4A4A4A help text)
    const group = cellButton('sub').closest<HTMLElement>('[data-cell-script-group]')!;
    expect(group.dataset.tip).toBe(hint);
    expect(group.className).toContain('after:content-[attr(data-tip)]');
    expect(group.className).toContain('after:text-[11px]');
    expect(group.className).toContain('after:text-[#4A4A4A]');
    // it opens leftwards from the buttons, so the table box (overflow-x-auto) does not cut it off on the right
    expect(group.className).toContain('after:right-0');
    expect(group.className).not.toContain('after:left-0');
    await fire(cellButton('sub'), 'click');
    expect(state.media.tables[0]).toEqual(table());
    // no inline hint text any more
    expect(host.textContent).not.toContain(hint);
    const data = [...host.querySelectorAll<HTMLTextAreaElement>('table textarea')].find((t) => t.value === 'KMnO4')!;
    await selectField(data, 0, 0);
    for (const kind of ['sub', 'sup'] as const) {
      expect(cellButton(kind).disabled).toBe(false);
      expect(cellButton(kind).title).toBe(`${SCRIPT_TITLE[kind]}, in the last cell or title of this table you clicked`);
    }
    expect(group.dataset.tip).toBeUndefined();
    expect(group.className).not.toContain('after:content');
    expect(host.textContent).not.toContain(hint);
  });

  it('the table title alone enables x\u2082 / x\u00B2 too', async () => {
    const { host, cellButton } = await mountTable();
    const title = [...host.querySelectorAll<HTMLInputElement>('input[type=text]')].find((i) => i.value === 'Dosing H2O2')!;
    await selectField(title, 0, 0);
    expect(cellButton('sub').disabled).toBe(false);
    expect(cellButton('sup').disabled).toBe(false);
  });

  it('a lit cell x\u2082 uses the action-blue pressed look, not red', async () => {
    const { host, cellButton } = await mountTable();
    const data = [...host.querySelectorAll<HTMLTextAreaElement>('table textarea')].find((t) => t.value === 'KMnO4')!;
    await selectField(data, 4, 5);
    await fire(cellButton('sub'), 'click');
    expect(cellButton('sub').getAttribute('aria-pressed')).toBe('true');
    expectPressedLook(cellButton('sub'));
    expectIdleLook(cellButton('sup'));
  });

  it('figure captions have their own x\u2082 / x\u00B2', async () => {
    const { host, state } = await mountTable();
    const caption = [...host.querySelectorAll<HTMLInputElement>('input[type=text]')].find((i) => i.value === 'Tank H2O')!;
    await selectField(caption, 6, 7);
    const sub = caption.parentElement!.querySelector<HTMLButtonElement>('button[data-field-script=sub]')!;
    expect(sub.title).toBe(SCRIPT_TITLE.sub);
    await fire(sub, 'click');
    expect(state.media.images[0].caption).toBe('Tank H{sub}2{/sub}O');
    expect(sub.getAttribute('aria-pressed')).toBe('true');
    expectPressedLook(sub);
    await fire(caption, 'keydown', { key: ',', ctrlKey: true });
    expect(state.media.images[0].caption).toBe('Tank H2O');
  });

  it('Attachment Index tables have no x\u2082 / x\u00B2 and ignore the shortcuts (their text prints plain)', async () => {
    const toc: SectionTable = { ...table(), variant: 'toc', rowKinds: undefined, rows: [['12 in2', 'KMnO4']] };
    const { host, state, cellButton } = await mountTable(toc);
    expect(cellButton('sub')).toBeNull();
    expect(cellButton('sup')).toBeNull();
    expect(host.querySelector('[data-cell-script-group]')).toBeNull();
    const cell = [...host.querySelectorAll<HTMLTextAreaElement | HTMLInputElement>('table textarea, table input[type=text]')].find((t) => t.value === 'KMnO4')!;
    await selectField(cell, 4, 5);
    const ev = new KeyboardEvent('keydown', { key: ',', ctrlKey: true, bubbles: true, cancelable: true });
    await act(async () => {
      cell.dispatchEvent(ev);
    });
    expect(ev.defaultPrevented).toBe(false);
    const title = [...host.querySelectorAll<HTMLInputElement>('input[type=text]')].find((i) => i.value === 'Dosing H2O2')!;
    await selectField(title, 6, 7);
    await fire(title, 'keydown', { key: '.', ctrlKey: true });
    expect(state.media.tables[0]).toEqual(toc);
  });
});

describe('sub/superscript: marker text typed in the body', () => {
  it('turns typed {sub}/{sup} marker text into the marks, as with {b}', async () => {
    const { editor, line } = await mountEditor('Plain');
    (line().firstChild as Text).data = 'H{sub}2{/sub}O ft{sup}2{/sup}';
    await act(async () => editor.dispatchEvent(new Event('input', { bubbles: true })));
    expect(line().querySelector('sub')?.textContent).toBe('2');
    expect(line().querySelector('sup')?.textContent).toBe('2');
    expect(line().textContent).toBe('H2O ft2');
  });
});

// Types like a browser: beforeinput, then (unless cancelled) the text goes in at the caret and
// input fires. Like Chrome, a caret at the end of a mark or at the start of the text after it
// types into the mark.
async function typeKeys(editor: HTMLElement, text: string) {
  for (const ch of text) {
    await fire(editor, 'keydown', { key: ch });
    const before = new InputEvent('beforeinput', { inputType: 'insertText', data: ch, bubbles: true, cancelable: true });
    await act(async () => {
      editor.dispatchEvent(before);
    });
    if (!before.defaultPrevented) {
      const sel = window.getSelection()!;
      const r = sel.getRangeAt(0);
      let node: Node = r.startContainer;
      let at = r.startOffset;
      if (node.nodeType !== Node.TEXT_NODE) {
        let prev: Node | null = node.childNodes[at - 1] || null;
        while (prev && prev.nodeType !== Node.TEXT_NODE && prev.lastChild) prev = prev.lastChild;
        if (prev && prev.nodeType === Node.TEXT_NODE) {
          node = prev;
          at = (prev as Text).data.length;
        } else {
          const t = document.createTextNode('');
          node.insertBefore(t, node.childNodes[at] || null);
          node = t;
          at = 0;
        }
      } else if (at === 0) {
        const w = document.createTreeWalker(editor.querySelector('[data-om-line]')!, NodeFilter.SHOW_TEXT);
        let prev: Text | null = null;
        for (let n = w.nextNode(); n && n !== node; n = w.nextNode()) prev = n as Text;
        if (prev && prev.parentElement !== node.parentElement) {
          node = prev;
          at = prev.data.length;
        }
      }
      (node as Text).insertData(at, ch);
      const c = document.createRange();
      c.setStart(node, at + ch.length);
      c.collapse(true);
      sel.removeAllRanges();
      sel.addRange(c);
      await act(async () => {
        editor.dispatchEvent(new InputEvent('input', { inputType: 'insertText', data: ch, bubbles: true }));
      });
    }
    await fire(editor, 'keyup', { key: ch });
  }
}

describe('sub/superscript: marker text typed key by key', () => {
  it.each([
    ['{supply}', 'T {supply}', 'T {supply}'],
    ['{subject}', 'T {subject}', 'T {subject}'],
    ['{sub', 'T {sub', 'T {sub'],
    ['{bold} {item}', 'T {bold} {item}', 'T {bold} {item}'],
  ])('leaves %s as typed, in order', async (typed, shown, stored) => {
    const { editor, line, state } = await mountEditor('T ');
    selectIn(line(), 2, 2);
    await typeKeys(editor, typed);
    expect(line().textContent).toBe(shown);
    expect(state.value).toBe(stored);
  });

  it('turns x{sup}2{/sup} y into x, superscript 2, then " y" outside the superscript', async () => {
    const { editor, line, state } = await mountEditor('T ');
    selectIn(line(), 2, 2);
    await typeKeys(editor, 'x{sup}2{/sup} y');
    expect(line().textContent).toBe('T x2 y');
    expect(line().querySelector('sup')?.textContent).toBe('2');
    expect(state.value).toBe('T x{sup}2{/sup} y');
  });

  it('does the same for H{sub}2{/sub}O and {b}x{/b} z, and in the middle of a line', async () => {
    const a = await mountEditor('T  end');
    selectIn(a.line(), 2, 2);
    await typeKeys(a.editor, 'H{sub}2{/sub}O');
    expect(a.line().textContent).toBe('T H2O end');
    expect(a.state.value).toBe('T H{sub}2{/sub}O end');
    act(() => root?.unmount());
    root = null;
    const b = await mountEditor('T ');
    selectIn(b.line(), 2, 2);
    await typeKeys(b.editor, '{b}x{/b} z');
    expect(b.line().querySelector('strong')?.textContent).toBe('x');
    expect(b.state.value).toBe('T {b}x{/b} z');
  });
});

describe('sub/superscript: markers that form when an inner marker is dropped', () => {
  it('x{sub{/size}}y prints as xy (the {sub} left after {/size} is dropped is stripped too)', () => {
    const d = document.createElement('div');
    d.innerHTML = formatRichText('x{sub{/size}}y');
    expect(d.textContent).toBe('xy');
  });
});

describe('sub/superscript: Attachment Index text pasted with markers', () => {
  it('prints the title and names plain; unmarked index tables are unchanged', () => {
    const base: SectionTable = { id: 'tI', title: 'Index', headers: ['Name', 'Page'], colWidths: [70, 30], rows: [['Dosing H2O', '3']], variant: 'toc' };
    const plain = renderSectionTableHtml(base, '#1F58A5');
    const marked = renderSectionTableHtml({ ...base, title: 'Ind{sup}e{/sup}x', rows: [['Dosing H{sub}2{/sub}O', '3']] }, '#1F58A5');
    expect(marked).toBe(plain);
    expect(marked).not.toMatch(/\{\/?su[bp]\}/);
  });
});
