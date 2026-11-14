// @vitest-environment jsdom
// Sub/superscript and the brand link colour in the page-before title (#82 titles with #80 marks), and the typing
// fixes around a just-closed mark: an IME composition there goes after the mark; moving the caret away first
// lets the next character continue the mark as the browser does.
import { afterEach, describe, expect, it } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { PDFDict, PDFDocument, PDFName, PDFRawStream, PDFRef, StandardFonts, decodePDFRawStream } from 'pdf-lib';
import { writeOmPdfBytes } from '@/lib/om-pdf-write';
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { emptyCover, defaultRevisionRows } from '@/lib/om-front-matter';
import { emptySectionOverrides } from '@/lib/om-section-overrides';
import { getOmTemplate } from '@/lib/om-template';
import { initialOmFields, initialOmMedia } from '@/lib/om-defaults';
import { plainTitleReadsAsRich, visibleRichText } from '@/lib/om-rich-text';
import { SoloPageCard } from '@/components/OmBuilderCanvas';
import { RichTextArea } from '@/components/RichTextArea';
import type { CustomSection } from '@/components/OmSectionInsert';
import { atRevisionDate } from './fixtures/revision-date';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Ctx = Parameters<typeof buildOmDocumentHtml>[0]['ctx'];
const CTX: Record<'trt' | 'ps', Ctx> = {
  trt: { documentNumber: 'MCI-TRT-9999997-OMM-REV0', projectType: 'TRT', docType: 'OMM', wetTemplateId: 'plh-goby' } as Ctx,
  ps: { documentNumber: 'MCI-PS-9999997-OMM-REV0', projectType: 'PS', docType: 'OMM', psTemplateId: 'ps-go-by' } as Ctx,
};
const page = (over: Partial<CustomSection> = {}): CustomSection => ({
  id: 'pgnotice', sectionNum: '0', title: 'IMPORTANT NOTICE', content: 'Read this first.', level: 1, page: true, insertAfter: 'front', ...over,
});
const html = (ctx: Ctx, pages: CustomSection[]) => {
  const tpl = getOmTemplate(ctx.projectType, { wetTemplateId: ctx.wetTemplateId, psTemplateId: ctx.psTemplateId, documentNumber: ctx.documentNumber });
  return atRevisionDate(() =>
    buildOmDocumentHtml({
      ctx,
      cover: emptyCover(),
      revisionRows: defaultRevisionRows(ctx),
      fields: initialOmFields(ctx as never),
      fixed: tpl.fixed,
      customSections: pages.length ? { 0: pages } : {},
      mediaMap: initialOmMedia(ctx.projectType, null, false, ctx.psTemplateId, ctx.wetTemplateId, ctx.docType, ctx.documentNumber),
      sectionOverrides: emptySectionOverrides(),
    })
  );
};
const titleP = (doc: string) => new DOMParser().parseFromString(doc, 'text/html').querySelector<HTMLElement>('.om-solo-page > p');
const body = (doc: string) => doc.slice(doc.indexOf('<div class="om-body"'));
const WET_INK = '0.12157 0.34510 0.64706';
const BLACK_INK = '0.07000 0.07000 0.07000';

async function drawn(bytes: Uint8Array) {
  const pdf = await PDFDocument.load(bytes);
  const out: { font: string; size: number; ink: string; x: number; y: number; text: string }[] = [];
  pdf.getPages().forEach((p) => {
    const contents = p.node.get(PDFName.of('Contents'));
    const refs = contents instanceof PDFRef ? [contents] : (pdf.context.lookup(contents) as unknown as { asArray(): PDFRef[] }).asArray();
    refs.forEach((r) => {
      const ops = Buffer.from(decodePDFRawStream(pdf.context.lookup(r) as PDFRawStream).decode()).toString('latin1');
      for (const m of ops.matchAll(/([\d. ]+?) rg\s*\/(\S+) ([\d.]+) Tf\s*[\d.]+ TL\s*1 0 0 1 ([\d.-]+) ([\d.-]+) Tm\s*<([0-9A-Fa-f]*)> Tj/g)) {
        out.push({ font: m[2].replace(/-\d+$/, ''), size: Number(m[3]), ink: m[1].split(' ').map((v) => Number(v).toFixed(5)).join(' '), x: Number(m[4]), y: Number(m[5]), text: Buffer.from(m[6], 'hex').toString('latin1') });
      }
    });
  });
  return out;
}
async function linkRects(bytes: Uint8Array) {
  const pdf = await PDFDocument.load(bytes);
  return pdf.getPages().flatMap((p) => {
    const a = p.node.Annots();
    return a
      ? a.asArray().map((r) => {
          const d = pdf.context.lookup(r, PDFDict);
          const act = d.get(PDFName.of('A')) as PDFDict | undefined;
          return { rect: (d.get(PDFName.of('Rect')) as unknown as { asArray(): { asNumber(): number }[] }).asArray().map((n) => n.asNumber()), uri: act ? String(act.get(PDFName.of('URI'))) : null };
        })
      : [];
  });
}
const widthsAt = async () => {
  const pdf = await PDFDocument.create();
  const f = { Helvetica: await pdf.embedFont(StandardFonts.Helvetica), 'Helvetica-Bold': await pdf.embedFont(StandardFonts.HelveticaBold) };
  return (text: string, font: string, size: number) => Array.from(text).reduce((w, c) => w + f[font as keyof typeof f].widthOfTextAtSize(c, size), 0);
};
// The title is drawn bold and centred at 10.5pt (print's 14px); sub/superscript at 70% of it.
const T = 10.5;
const S = T * 0.7;
const titleRun = (d: Awaited<ReturnType<typeof drawn>>, first: string) => {
  const at = d.findIndex((x) => x.text.startsWith(first));
  const end = d.findIndex((x, i) => i > at && /^Read this first/.test(x.text));
  return d.slice(at, end);
};

const RICH = 'H{sub}2{/sub}O ft{sup}2{/sup} [Spec](https://example.com/s)';

describe('page-before title: sub/superscript and links in print HTML', () => {
  it('a bold-by-default title prints its sub/superscript marks, and its link in the brand link colour (WET #1F58A5, Flowtronex #00468B)', () => {
    for (const [ctx, blue] of [[CTX.trt, '#1F58A5'], [CTX.ps, '#00468B']] as const) {
      const p = titleP(html(ctx, [page({ titleRich: RICH, title: visibleRichText(RICH) })]))!;
      expect(p.className).toBe('om-solo-title');
      expect(p.textContent).toBe('H2O ft2 Spec');
      expect(p.querySelector('sub.om-sub')!.textContent).toBe('2');
      expect(p.querySelector('sup.om-sup')!.textContent).toBe('2');
      expect(p.innerHTML).not.toMatch(/\{\/?su[bp]\}/);
      expect(p.querySelector('a.om-link')!.getAttribute('style')).toContain(`color:${blue} !important`);
    }
  });

  it('a title with part of it set regular keeps its sub/superscript inside and outside the bold marks', () => {
    const p = titleP(html(CTX.trt, [page({ titleRich: '{b}H{/b}{sub}2{/sub}O {b}ft{sup}2{/sup}{/b}', title: 'H2O ft2', titleBoldMarks: true })]))!;
    expect(p.className).toBe('om-solo-title om-solo-marks');
    expect(p.querySelector('sub.om-sub')!.closest('strong')).toBeNull();
    expect(p.querySelector('sup.om-sup')!.closest('strong.om-b')!.textContent).toBe('ft2');
  });

  it('the plain title is the visible text; an old plain title with typed marker text stays plain and literal', () => {
    expect(visibleRichText(RICH)).toBe('H2O ft2 Spec');
    expect(plainTitleReadsAsRich('H{sub}2{/sub}O')).toBe(false);
    const p = titleP(html(CTX.trt, [page({ title: 'H{sub}2{/sub}O' })]))!;
    expect(p.textContent).toBe('H{sub}2{/sub}O');
    expect(p.querySelector('sub')).toBeNull();
  });
});

describe('page-before title: sub/superscript and links in the text PDF', () => {
  it('bold by default: sub/superscript at 70% and their own baseline, the link in WET blue with its link area', async () => {
    const bytes = await writeOmPdfBytes(body(html(CTX.trt, [page({ titleRich: RICH, title: visibleRichText(RICH) })])), 'T', { linkColor: '#1F58A5' });
    const run = titleRun(await drawn(bytes), 'H');
    expect(run.map((x) => [x.text, x.font, x.size, x.ink])).toEqual([
      ['H', 'Helvetica-Bold', T, BLACK_INK],
      ['2', 'Helvetica-Bold', S, BLACK_INK],
      ['O ft', 'Helvetica-Bold', T, BLACK_INK],
      ['2', 'Helvetica-Bold', S, BLACK_INK],
      [' ', 'Helvetica-Bold', T, BLACK_INK],
      ['Spec', 'Helvetica-Bold', T, WET_INK],
    ]);
    const base = run[0].y;
    expect(run[1].y - base).toBeCloseTo(-0.15 * T, 3);
    expect(run[3].y - base).toBeCloseTo(0.35 * T, 3);
    expect((await linkRects(bytes)).map((l) => l.uri)).toContain('(https://example.com/s)');
  });

  it('part regular: each piece in its weight, sub/superscript at 70% and their own baseline, end to end; the link keeps its colour and area', async () => {
    const titleRich = '{b}H{/b}{sub}2{/sub}O {b}ft{sup}2{/sup}{/b} [Spec](https://example.com/s)';
    const bytes = await writeOmPdfBytes(body(html(CTX.trt, [page({ titleRich, title: visibleRichText(titleRich), titleBoldMarks: true })])), 'T', { linkColor: '#1F58A5' });
    const run = titleRun(await drawn(bytes), 'H');
    expect(run.map((x) => [x.text, x.font, x.size, x.ink])).toEqual([
      ['H', 'Helvetica-Bold', T, BLACK_INK],
      ['2', 'Helvetica', S, BLACK_INK],
      ['O ', 'Helvetica', T, BLACK_INK],
      ['ft', 'Helvetica-Bold', T, BLACK_INK],
      ['2', 'Helvetica-Bold', S, BLACK_INK],
      [' ', 'Helvetica-Bold', T, BLACK_INK],
      ['Spec', 'Helvetica', T, WET_INK],
    ]);
    const base = run[0].y;
    run.forEach((x, i) => expect(x.y - base).toBeCloseTo([0, -0.15 * T, 0, 0, 0.35 * T, 0, 0][i], 3));
    const w = await widthsAt();
    for (let i = 1; i < run.length; i += 1) expect(run[i].x).toBeCloseTo(run[i - 1].x + w(run[i - 1].text, run[i - 1].font, run[i - 1].size), 3);
    const link = (await linkRects(bytes)).find((l) => l.uri === '(https://example.com/s)')!;
    expect(link.rect[0]).toBeCloseTo(run[6].x, 3);
    expect(link.rect[2]).toBeCloseTo(run[6].x + w('Spec', 'Helvetica', T), 3);
    // Centred: the line's drawn width sits in the middle of the 504pt text width.
    const end = run[6].x + w('Spec', 'Helvetica', T);
    expect((run[0].x + end) / 2).toBeCloseTo(306, 3);
  });

  it('part regular without sub/superscript: pieces end to end on one line, centred', async () => {
    const titleRich = '{b}IMPOR{/b}TANT {b}NOTICE{/b}';
    const bytes = await writeOmPdfBytes(body(html(CTX.trt, [page({ titleRich, title: 'IMPORTANT NOTICE', titleBoldMarks: true })])), 'T', { linkColor: '#1F58A5' });
    const run = titleRun(await drawn(bytes), 'IMPOR');
    expect(run.map((x) => [x.text, x.font, x.size])).toEqual([
      ['IMPOR', 'Helvetica-Bold', T],
      ['TANT ', 'Helvetica', T],
      ['NOTICE', 'Helvetica-Bold', T],
    ]);
    expect(new Set(run.map((x) => x.y)).size).toBe(1);
    const w = await widthsAt();
    for (let i = 1; i < run.length; i += 1) expect(run[i].x).toBeCloseTo(run[i - 1].x + w(run[i - 1].text, run[i - 1].font, T), 3);
    expect((run[0].x + run[2].x + w('NOTICE', 'Helvetica-Bold', T)) / 2).toBeCloseTo(306, 3);
  });
});

let root: Root | null = null;
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = '';
});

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
const selectionChanged = () => act(async () => void document.dispatchEvent(new Event('selectionchange')));

describe('builder: the page-before title has x\u2082 / x\u00B2', () => {
  const mount = async (p: CustomSection, onPatch: (patch: Partial<CustomSection>) => void) => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    await act(async () => {
      root = createRoot(host);
      root.render(createElement(SoloPageCard, { page: p, media: { images: [], tables: [], alerts: [] }, projectType: 'TRT', onMediaChange: () => {}, onPatch, onRemove: () => {}, onAddBeside: () => {} } as never));
    });
    return host;
  };

  it('x\u2082 on a selection in the title stores {sub}; Bold off then keeps it', async () => {
    const patches: Partial<CustomSection>[] = [];
    const host = await mount(page({ title: 'H2O' }), (x) => patches.push(x));
    const ed = host.querySelectorAll<HTMLElement>('[contenteditable="true"]')[0];
    await act(async () => ed.focus());
    await act(async () => void ed.dispatchEvent(new FocusEvent('focusin', { bubbles: true })));
    const slot = host.querySelector<HTMLElement>('[data-om-toolbar-slot]')!;
    expect(slot.querySelector('[data-testid="format-menu-trigger"]')).not.toBeNull();
    expect(slot.querySelector('button[aria-label="Bold"]')).not.toBeNull();
    selectIn(ed, 1, 2);
    await fire(ed, 'mouseup');
    const trigger = slot.querySelector<HTMLButtonElement>('[data-testid="format-menu-trigger"]')!;
    await fire(trigger, 'mousedown');
    await act(async () => trigger.click());
    const sub = document.querySelector<HTMLButtonElement>('[data-format-id="sub"]')!;
    expect(sub).not.toBeNull();
    expect(document.querySelector('[data-format-id="sup"]')).not.toBeNull();
    await fire(sub, 'click');
    expect(patches.at(-1)).toMatchObject({ titleRich: 'H{sub}2{/sub}O', title: 'H2O' });
    selectIn(ed, 0, 1);
    await fire(ed, 'mouseup');
    await fire(slot.querySelector<HTMLButtonElement>('button[aria-label="Bold"]')!, 'click');
    const last = patches.at(-1)!;
    expect(last.titleBoldMarks).toBe(true);
    expect(last.titleRich).toMatch(/\{sub\}2\{\/sub\}/);
    expect(visibleRichText(String(last.titleRich))).toBe('H2O');
  });
});

// Types like a browser: beforeinput, then (unless cancelled) the text goes in at the caret, then input.
// Like Chrome, a caret at the end of a mark types into the mark.
async function typeKeys(editor: HTMLElement, text: string) {
  for (const ch of text) {
    await fire(editor, 'keydown', { key: ch });
    const before = new InputEvent('beforeinput', { inputType: 'insertText', data: ch, bubbles: true, cancelable: true });
    await act(async () => void editor.dispatchEvent(before));
    if (!before.defaultPrevented) insertAtCaret(ch);
    await act(async () => void editor.dispatchEvent(new InputEvent('input', { inputType: 'insertText', data: ch, bubbles: true })));
    await fire(editor, 'keyup', { key: ch });
  }
}
function insertAtCaret(text: string) {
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
  }
  (node as Text).insertData(at, text);
  const c = document.createRange();
  c.setStart(node, at + text.length);
  c.collapse(true);
  sel.removeAllRanges();
  sel.addRange(c);
}
// An IME composition: compositionstart, the composed text inserted where the caret then is, compositionend, input.
async function compose(editor: HTMLElement, text: string) {
  await act(async () => void editor.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true, data: '' })));
  await act(async () => void editor.dispatchEvent(new InputEvent('beforeinput', { inputType: 'insertCompositionText', data: text, bubbles: true })));
  insertAtCaret(text);
  await act(async () => void editor.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: text })));
  await act(async () => void editor.dispatchEvent(new InputEvent('input', { inputType: 'insertCompositionText', data: text, bubbles: true })));
}
// As Chrome does: the composition goes into the mark that ends at the caret, even after the caret was moved past it.
async function composeInsideMark(editor: HTMLElement, text: string, tag: string) {
  await act(async () => void editor.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true, data: '' })));
  const mark = [...editor.querySelectorAll(tag)].pop()!;
  const last = mark.lastChild as Text;
  const r = document.createRange();
  r.setStart(last, last.data.length);
  r.collapse(true);
  window.getSelection()!.removeAllRanges();
  window.getSelection()!.addRange(r);
  insertAtCaret(text);
  await act(async () => void editor.dispatchEvent(new InputEvent('input', { inputType: 'insertCompositionText', data: text, bubbles: true })));
  await act(async () => void editor.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: text })));
}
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
  return { editor, line, state };
}

describe('typing after a just-typed closing marker', () => {
  it('an IME composition right after {/sup} goes after the superscript (SuperGrok r3 S1)', async () => {
    const { editor, line, state } = await mountEditor('I1 ');
    selectIn(line(), 3, 3);
    await typeKeys(editor, 'x{sup}2{/sup}');
    expect(line().querySelector('sup')?.textContent).toBe('2');
    await compose(editor, '\u65E5\u672C');
    await typeKeys(editor, ' z');
    expect(state.value).toBe('I1 x{sup}2{/sup}\u65E5\u672C z');
    expect(line().querySelector('sup')?.textContent).toBe('2');
  });

  it('a browser that composes inside the superscript anyway has the composed text moved after it at compositionend', async () => {
    const { editor, line, state } = await mountEditor('I1 ');
    selectIn(line(), 3, 3);
    await typeKeys(editor, 'x{sup}2{/sup}');
    await composeInsideMark(editor, '\u65E5\u672C', 'sup');
    expect(line().querySelector('sup')?.textContent).toBe('2');
    await typeKeys(editor, ' z');
    expect(state.value).toBe('I1 x{sup}2{/sup}\u65E5\u672C z');
  });

  it('an IME composition on a plain line or inside a mark is left to the browser', async () => {
    const a = await mountEditor('P ');
    selectIn(a.line(), 2, 2);
    await compose(a.editor, '\u65E5');
    expect(a.state.value).toBe('P \u65E5');
    act(() => root?.unmount());
    root = null;
    const b = await mountEditor('{b}bold{/b}');
    selectIn(b.line(), 4, 4);
    await compose(b.editor, '\u65E5');
    expect(b.state.value).toBe('{b}bold\u65E5{/b}');
  });

  it.each([
    ['Left then Right', async (line: HTMLElement) => { selectIn(line, 3, 3); await selectionChanged(); selectIn(line, 4, 4); await selectionChanged(); }],
    ['Left then Right keys with one late selectionchange (as Chrome coalesces it)', async (line: HTMLElement, editor: HTMLElement) => { await fire(editor, 'keydown', { key: 'ArrowLeft' }); selectIn(line, 3, 3); await fire(editor, 'keydown', { key: 'ArrowRight' }); selectIn(line, 4, 4); await selectionChanged(); }],
    ['Home then End', async (line: HTMLElement) => { selectIn(line, 0, 0); await selectionChanged(); selectIn(line, 4, 4); await selectionChanged(); }],
    ['a click at the same place', async (line: HTMLElement, editor: HTMLElement) => { await fire(editor, 'mousedown'); selectIn(line, 4, 4); await fire(editor, 'mouseup'); }],
    ['blur and back', async (line: HTMLElement, editor: HTMLElement) => { await act(async () => void editor.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))); selectIn(line, 4, 4); }],
  ])('after %s, the next character continues the bold, as the browser does (SuperGrok r3 N1)', async (_name, move) => {
    const { editor, line, state } = await mountEditor('T ');
    selectIn(line(), 2, 2);
    await typeKeys(editor, '{b}bo{/b}');
    expect(state.value).toBe('T {b}bo{/b}');
    await move(line(), editor);
    await typeKeys(editor, 'Z');
    expect(state.value).toBe('T {b}boZ{/b}');
  });

  it('without moving, the next character still goes after the mark', async () => {
    const { editor, line, state } = await mountEditor('T ');
    selectIn(line(), 2, 2);
    await typeKeys(editor, '{b}bo{/b}');
    await selectionChanged();
    await typeKeys(editor, 'Z');
    expect(state.value).toBe('T {b}bo{/b}Z');
  });
});
