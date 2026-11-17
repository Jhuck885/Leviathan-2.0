// @vitest-environment jsdom
import * as React from 'react';
import { act, createElement, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createHash } from 'crypto';
import { PDFDocument, PDFName, PDFRawStream, PDFRef, StandardFonts, decodePDFRawStream, type PDFFont } from 'pdf-lib';
import { RichTextArea } from '@/components/RichTextArea';
import { OmRichCell } from '@/components/OmRichCell';
import {
  canonicalizeRichText,
  displayLineHtml,
  formatRichText,
  isWrappedBold,
  isWrappedUnderline,
  serializeLineEl,
  toggleWrappedBold,
  toggleWrappedUnderline,
  unwrapBold,
  unwrapUnderline,
  wrapBoldIf,
  wrapUnderlineIf,
} from '@/lib/om-rich-text';
import { renderSectionTableHtml } from '@/lib/om-preview-media';
import { parseCellChoices, serializeCell, type SectionMedia, type SectionTable } from '@/lib/om-media';
import { SectionMediaControls } from '@/components/SectionMediaControls';
import { fieldValue, findTableField, setFieldSelection } from './rich-cell-helpers';
import { blocksFromHtmlForTests, writeOmPdfBytes } from '@/lib/om-pdf-write';
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { emptyCover, defaultRevisionRows } from '@/lib/om-front-matter';
import { emptySectionOverrides } from '@/lib/om-section-overrides';
import { getOmTemplate } from '@/lib/om-template';
import { initialOmFields, initialOmMedia } from '@/lib/om-defaults';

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

async function fire(el: Element, type: string, init: KeyboardEventInit | MouseEventInit = {}) {
  await act(async () => {
    el.dispatchEvent(type.startsWith('key') ? new KeyboardEvent(type, { bubbles: true, cancelable: true, ...init }) : new MouseEvent(type, { bubbles: true, cancelable: true, ...init }));
  });
}

function selectWords(el: HTMLElement, words: string) {
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const at = (n as Text).data.indexOf(words);
    if (at < 0) continue;
    const range = document.createRange();
    range.setStart(n, at);
    range.setEnd(n, at + words.length);
    const sel = window.getSelection()!;
    sel.removeAllRanges();
    sel.addRange(range);
    return;
  }
  throw new Error('not found: ' + words);
}

function textNodes(el: HTMLElement): Text[] {
  const out: Text[] = [];
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) out.push(n as Text);
  return out;
}
const firstText = (el: HTMLElement) => textNodes(el)[0];
const lastText = (el: HTMLElement) => textNodes(el)[textNodes(el).length - 1];

async function mountEditor(initial: string, props: Record<string, unknown> = {}) {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const state = { value: initial };
  await act(async () => {
    root = createRoot(host);
    root.render(createElement(RichTextArea, { value: initial, onChange: (v: string) => (state.value = v), ...props }));
  });
  const editor = host.querySelector<HTMLElement>('[contenteditable=true]')!;
  const line = () => editor.querySelector<HTMLElement>('[data-om-line]')!;
  return { host, editor, line, state };
}

function stable(raw: string) {
  for (let n = 0; n < 2; n += 1) {
    raw.split('\n').forEach((l) => {
      const el = document.createElement('div');
      el.innerHTML = displayLineHtml(l);
      expect(canonicalizeRichText(serializeLineEl(el)), l).toBe(l);
    });
  }
}

describe('Underline next to Bold: editors', () => {
  it('the Format menu lists Underline right after Bold, with Ctrl+U', async () => {
    const { host } = await mountEditor('Pump station');
    await fire(host.querySelector('button[aria-label="Format"]')!, 'mousedown');
    await fire(host.querySelector('button[aria-label="Format"]')!, 'click');
    const items = [...document.querySelectorAll('[role="menuitemcheckbox"], [role="menuitem"]')].map((el) => (el.textContent || '').replace(/\s+/g, ' ').trim());
    const b = items.findIndex((t) => /^B\s*Bold/.test(t));
    expect(b).toBeGreaterThanOrEqual(0);
    expect(items[b + 1]).toMatch(/Underline.*Ctrl\+U/);
    expect(items[b + 2]).toMatch(/Italic/);
  });

  it('Ctrl+U underlines the selected words in body text and the text reads back the same', async () => {
    const { editor, line, state } = await mountEditor('Open the {b}inlet{/b} valve slowly');
    selectWords(line(), 'valve');
    await fire(editor, 'keydown', { key: 'u', ctrlKey: true });
    expect(state.value).toBe('Open the {b}inlet{/b} {u}valve{/u} slowly');
    stable(state.value);
    selectWords(editor.querySelector<HTMLElement>('[data-om-line]')!, 'inlet');
    await fire(editor, 'keydown', { key: 'u', metaKey: true });
    expect(state.value).toContain('{u}');
    expect(state.value).toMatch(/inlet/);
  });

  it('a title with a Bold button gets an Underline button right beside it', async () => {
    const { host, line, state } = await mountEditor('PUMP STATION', { boldDefault: true });
    const bBtn = host.querySelector('button[aria-label="Bold"]')!;
    const uBtn = host.querySelector('button[aria-label="Underline"]')!;
    expect(bBtn).toBeTruthy();
    expect(bBtn.nextElementSibling).toBe(uBtn);
    expect(uBtn.className).toBe(bBtn.className.replace('font-bold', 'underline underline-offset-2').replace(/border-\[#1565A3\] bg-\[#EEF4FA\] text-\[#1565A3\]/, 'border-gray-300 bg-white text-gray-700 hover:border-mci-red hover:text-mci-red'));
    selectWords(line(), 'STATION');
    await fire(uBtn, 'mousedown');
    await fire(uBtn, 'click');
    expect(state.value).toContain('{u}STATION{/u}');
  });

  it('editors without a Bold button get no Underline button (it stays in the Format menu)', async () => {
    const { host } = await mountEditor('Body');
    expect(host.querySelector('button[aria-label="Bold"]')).toBeNull();
    expect(host.querySelector('button[aria-label="Underline"]')).toBeNull();
  });
});

describe('Underline next to Bold: table cells', () => {
  it('wraps the whole cell, inside a bold wrap, and each toggles alone', () => {
    expect(toggleWrappedUnderline('Pump 1')).toBe('{u}Pump 1{/u}');
    expect(toggleWrappedUnderline('{u}Pump 1{/u}')).toBe('Pump 1');
    const both = toggleWrappedUnderline('{b}Pump 1{/b}');
    expect(both).toBe('{b}{u}Pump 1{/u}{/b}');
    expect(isWrappedBold(both) && isWrappedUnderline(both)).toBe(true);
    expect(toggleWrappedBold(both)).toBe('{u}Pump 1{/u}');
    expect(toggleWrappedUnderline(both)).toBe('{b}Pump 1{/b}');
    expect(unwrapBold(unwrapUnderline(both))).toBe('Pump 1');
    expect(wrapBoldIf(wrapUnderlineIf('Pump 2', true), true)).toBe('{b}{u}Pump 2{/u}{/b}');
    expect(wrapUnderlineIf('Pump 2', false)).toBe('Pump 2');
    expect(isWrappedUnderline('a {u}b{/u}')).toBe(false);
  });

  it('a cell with choices keeps them through save and reload', () => {
    const cell = serializeCell(toggleWrappedUnderline('Valve'), [{ on: true, label: 'Open' }]);
    const back = JSON.parse(JSON.stringify({ cell })).cell;
    const parsed = parseCellChoices(back);
    expect(parsed.rest).toBe('{u}Valve{/u}');
    expect(parsed.choices).toEqual([{ on: true, label: 'Open' }]);
  });

  it('Ctrl+U / Cmd+U and Ctrl+B in a cell act on the selection, as in body text; a caret alone or Ctrl+I changes nothing', async () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const onChange = vi.fn();
    await act(async () => {
      root = createRoot(host);
      root.render(createElement(OmRichCell, { value: 'Pump station', onChange, className: 'c', fallback: () => null }));
    });
    const cell = host.querySelector<HTMLElement>('[data-om-rich-cell]')!;
    await fire(cell, 'keydown', { key: 'u', ctrlKey: true });
    await fire(cell, 'keydown', { key: 'b', ctrlKey: true });
    await fire(cell, 'keydown', { key: 'i', ctrlKey: true });
    expect(onChange).not.toHaveBeenCalled();
    await act(async () => setFieldSelection(cell, 0, 4));
    await fire(cell, 'keydown', { key: 'U', metaKey: true });
    expect(onChange).toHaveBeenLastCalledWith('{u}Pump{/u} station');
    await fire(cell, 'keydown', { key: 'b', ctrlKey: true });
    expect(onChange).toHaveBeenLastCalledWith('{b}{u}Pump{/u}{/b} station');
  });
});

describe('Underline prints', () => {
  it('escapes text inside the mark; an unclosed mark runs to the end of the line, as {b} does', () => {
    const html = formatRichText('{u}a < b & "c"{/u} {u}<script>x</script>{/u} {u}open');
    expect(html).toContain('<u class="om-u" style="text-decoration:underline;text-underline-offset:2px">a &lt; b &amp; ');
    expect(html).toContain('&lt;script&gt;');
    expect(html).not.toContain('<script>');
    expect(html).toContain('>open</u>');
    expect(formatRichText('x {b}open')).toContain('>open</strong>');
  });

  it('a link inside underlined words stays one link with its own style', () => {
    const html = formatRichText('{u}see [MCI](https://example.com/a){/u}', { linkColor: '#1565A3' });
    const el = document.createElement('div');
    el.innerHTML = html;
    expect(el.querySelectorAll('a')).toHaveLength(1);
    expect(el.querySelector('u.om-u a')).toBeTruthy();
  });

  it('a table cell with Bold and Underline prints both; other cells print as before', () => {
    const tbl = { id: 't', headers: ['Item', 'Note'], rows: [['{b}{u}Pump{/u}{/b}', 'plain'], ['{b}Bold only{/b}', '{u}Under{/u}']] } as SectionTable;
    const html = renderSectionTableHtml(tbl, '#1565A3');
    const el = document.createElement('div');
    el.innerHTML = html;
    const cells = [...el.querySelectorAll('tbody td')];
    expect(cells[0].querySelector('strong.om-b u.om-u')?.textContent).toBe('Pump');
    expect(cells[1].querySelector('u')).toBeNull();
    expect(cells[2].querySelector('u')).toBeNull();
    expect(cells[3].querySelector('u.om-u')?.textContent).toBe('Under');
    const without = renderSectionTableHtml({ ...tbl, rows: [['{b}Pump{/b}', 'plain'], ['{b}Bold only{/b}', 'Under']] } as SectionTable, '#1565A3');
    expect(html.replace(/<u class="om-u" style="text-decoration:underline;text-underline-offset:2px">|<\/u>/g, '').replace('{b}', '')).toBe(without);
  });

  type Ctx = Parameters<typeof buildOmDocumentHtml>[0]['ctx'];
  const ctxs: Record<string, Ctx> = {
    WET: { documentNumber: 'MCI-TRT-9999997-OMM-REV0', projectType: 'TRT', docType: 'OMM', wetTemplateId: 'plh-goby' } as Ctx,
    RO: { documentNumber: 'MCI-TRT-9999997-OMM-REV0', projectType: 'TRT', docType: 'OMM', wetTemplateId: 'ro-template' } as Ctx,
    PS: { documentNumber: 'MCI-PS-9999997-OMM-REV0', projectType: 'PS', docType: 'OMM', psTemplateId: 'ps-go-by' } as Ctx,
    FB: { documentNumber: 'MCI-FB-9999997-OMM-REV0', projectType: 'FB', docType: 'OMM' } as Ctx,
    CP: { documentNumber: 'MCI-CP-9999997-OMM-REV0', projectType: 'CP', docType: 'OMM' } as Ctx,
    ENG: { documentNumber: 'MCI-ENG-9999997-OMM-REV0', projectType: 'ENG', docType: 'OMM' } as Ctx,
    PCN: { documentNumber: 'MCI-PS-9999997-PCN-REV0', projectType: 'PS', docType: 'PCN' } as Ctx,
    WSP: { documentNumber: 'MCI-TRT-9999997-WSP-REV0', projectType: 'TRT', docType: 'WSP' } as Ctx,
  };
  const docHtml = (ctx: Ctx, mark: boolean, key: string) => {
    const tpl = getOmTemplate(ctx.projectType, { wetTemplateId: ctx.wetTemplateId, psTemplateId: ctx.psTemplateId, documentNumber: ctx.documentNumber });
    const fields = initialOmFields(ctx as never);
    fields[key] = `${fields[key]}\nCheck the {u}discharge valve{/u} first.`;
    if (!mark) fields[key] = fields[key].replace('{u}', '').replace('{/u}', '');
    return buildOmDocumentHtml({
      ctx,
      cover: emptyCover(),
      revisionRows: defaultRevisionRows(ctx),
      fields,
      fixed: tpl.fixed,
      customSections: {},
      mediaMap: initialOmMedia(ctx.projectType, null, false, ctx.psTemplateId, ctx.wetTemplateId, ctx.docType, ctx.documentNumber),
      sectionOverrides: emptySectionOverrides(),
    });
  };

  for (const [name, ctx] of Object.entries(ctxs)) {
    it(`${name}: section text with {u} prints underlined in the print HTML, the rest unchanged`, () => {
      // The first section field that prints (some stored fields belong to sections a book type leaves out).
      const keys = Object.keys(initialOmFields(ctx as never));
      const key = keys.find((k) => docHtml(ctx, true, k).includes('<u class="om-u"'));
      expect(key, 'a printed field').toBeTruthy();
      const on = docHtml(ctx, true, key!);
      const off = docHtml(ctx, false, key!);
      const el = document.createElement('div');
      el.innerHTML = on;
      expect([...el.querySelectorAll('u.om-u')].map((u) => u.textContent)).toEqual(['discharge valve']);
      expect(on.replace('<u class="om-u" style="text-decoration:underline;text-underline-offset:2px">discharge valve</u>', 'discharge valve')).toBe(off);
    });
  }

  async function pageText(html: string): Promise<string> {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-10-19T12:00:00Z'));
    try {
      const bytes = await writeOmPdfBytes(html, 'T', { loadSymbolFont: () => Promise.resolve(null) });
      const pdf = await PDFDocument.load(bytes);
      return pdf.getPages().map((page) => {
        const contents = page.node.get(PDFName.of('Contents'));
        const refs = contents instanceof PDFRef ? [contents] : (pdf.context.lookup(contents) as unknown as { asArray(): PDFRef[] }).asArray();
        return refs.map((r) => Buffer.from(decodePDFRawStream(pdf.context.lookup(r) as PDFRawStream).decode()).toString('latin1')).join('\n');
      }).join('\n');
    } finally {
      vi.useRealTimers();
    }
  }
  const strokes = (s: string) => (s.match(/ l\nS\n/g) || []).length;

  it('the text PDF draws a rule under underlined words in body text, a table cell and a title, and nothing else', async () => {
    const u = (t: string) => `<u class="om-u" style="text-decoration:underline">${t}</u>`;
    const plain = '<h2 class="om-major-heading">1.0 Intro</h2><div class="om-indent">Open the valve slowly</div><table><tr><td>Pump</td><td>Note</td></tr></table>';
    const marked = `<h2 class="om-major-heading">1.0 ${u('Intro')}</h2><div class="om-indent">Open the ${u('valve slowly')}</div><table><tr><td>${u('Pump')}</td><td>Note</td></tr></table>`;
    const blocks = blocksFromHtmlForTests(marked);
    const words = blocks.flatMap((b) => ('words' in b ? b.words : []));
    expect(words.filter((w) => w.under).map((w) => w.text)).toEqual(['Intro', 'valve', 'slowly', 'Pump']);
    expect(blocksFromHtmlForTests(plain).flatMap((b) => ('words' in b ? b.words : [])).some((w) => 'under' in w)).toBe(false);
    const a = await pageText(plain);
    const b = await pageText(marked);
    // One rule per run: "Intro", "valve slowly" (one run with its space), "Pump".
    expect(strokes(b) - strokes(a)).toBe(3);
    expect(b.replace(/[^\n]*\n[^\n]* l\nS\n/g, '').length).toBeGreaterThan(0);
  });

  it('the text PDF of text without underline draws no rules', async () => {
    const plain = '<h2 class="om-major-heading">1.0 Intro</h2><div class="om-indent">Open the {b} valve</div><p><strong>Bold</strong> <a href="https://example.com">link</a></p>';
    const once = await pageText(plain);
    expect(once).not.toMatch(/ l\nS\n/);
  });
});

describe('Underline written outside Bold in a cell ({u}{b}x{/b}{/u})', () => {
  const table = (cell: string): SectionTable => ({
    id: 'tu',
    title: 'Pumps',
    headers: ['Description', 'Value'],
    colWidths: [50, 50],
    rows: [['Model', 'XXX'], ['Valve', cell]],
    rowKinds: ['data', 'data'],
    variant: 'grid',
  });
  async function mountCell(cell: string) {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const state = { media: { images: [], alerts: [], tables: [table(cell)] } as unknown as SectionMedia };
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
    return { host, stored: () => state.media.tables[0].rows[1][1] };
  }
  async function cellItems(field: HTMLElement) {
    const btn = field.closest('td')!.querySelector<HTMLButtonElement>('button[aria-label="Cell options"]')!;
    await act(async () => btn.click());
    return [...document.querySelectorAll<HTMLElement>('[role^="menuitem"]')];
  }
  const item = (items: HTMLElement[], label: string) => items.find((b) => b.textContent?.replace('✓', '').trim() === label)!;

  it('reads as bold and underlined, in the canonical order', () => {
    const v = '{u}{b}Gate valve{/b}{/u}';
    expect(isWrappedBold(v) && isWrappedUnderline(v)).toBe(true);
    expect(unwrapBold(unwrapUnderline(v))).toBe('Gate valve');
    expect(toggleWrappedBold(v)).toBe('{u}Gate valve{/u}');
    expect(toggleWrappedUnderline(v)).toBe('{b}Gate valve{/b}');
    expect(wrapBoldIf(v, true)).toBe('{b}{u}Gate valve{/u}{/b}');
    expect(wrapUnderlineIf(v, true)).toBe('{b}{u}Gate valve{/u}{/b}');
    // Not one whole-text pair: left as it is.
    expect(isWrappedBold('{u}{b}a{/b} c {b}d{/b}{/u}')).toBe(false);
    expect(unwrapBold('{u}{b}a{/b} c {b}d{/b}{/u}')).toBe('{u}{b}a{/b} c {b}d{/b}{/u}');
  });

  it('typing in the cell keeps it bold and underlined', async () => {
    const { host, stored } = await mountCell('{u}{b}Gate valve{/b}{/u}');
    const el = findTableField(host, '{u}{b}Gate valve{/b}{/u}');
    expect(el).toBeTruthy();
    // Drawn as it prints (bold and underlined text), not by a whole-cell class.
    expect(el.querySelector('u strong')?.textContent).toBe('Gate valve');
    lastText(el).appendData(' 2');
    await act(async () => {
      el.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(stored()).toBe('{u}{b}Gate valve 2{/b}{/u}');
  });

  it('Cell options shows Bold and Underline ticked; Bold off keeps the underline, with no double wrap', async () => {
    const { host, stored } = await mountCell('{u}{b}Gate valve{/b}{/u}');
    const items = await cellItems(findTableField(host, '{u}{b}Gate valve{/b}{/u}'));
    expect(item(items, 'Bold').getAttribute('aria-checked') ?? item(items, 'Bold').textContent).toMatch(/true|✓/);
    expect(item(items, 'Underline').getAttribute('aria-checked') ?? item(items, 'Underline').textContent).toMatch(/true|✓/);
    await act(async () => item(items, 'Bold').click());
    expect(stored()).toBe('{u}Gate valve{/u}');
    await act(async () => item(await cellItems(findTableField(host, '{u}Gate valve{/u}')), 'Bold').click());
    expect(stored()).toBe('{b}{u}Gate valve{/u}{/b}');
  });

  it('Underline off (menu or Ctrl+U) keeps the bold', async () => {
    const menu = await mountCell('{u}{b}Gate valve{/b}{/u}');
    await act(async () => item(await cellItems(findTableField(menu.host, '{u}{b}Gate valve{/b}{/u}')), 'Underline').click());
    expect(menu.stored()).toBe('{b}Gate valve{/b}');
    act(() => root?.unmount());
    document.body.innerHTML = '';
    const key = await mountCell('{u}{b}Gate valve{/b}{/u}');
    const field = findTableField(key.host, '{u}{b}Gate valve{/b}{/u}');
    await act(async () => setFieldSelection(field, 0, '{u}{b}Gate valve{/b}{/u}'.length));
    await fire(field, 'keydown', { key: 'u', ctrlKey: true });
    expect(key.stored()).toBe('{b}Gate valve{/b}');
    expect(fieldValue(findTableField(key.host, '{b}Gate valve{/b}'))).toBe('{b}Gate valve{/b}');
  });
});

describe('Editing an underlined cell keeps bold pieces inside it', () => {
  const table = (cell: string): SectionTable => ({
    id: 'tp',
    title: 'Pumps',
    headers: ['Description', 'Value'],
    colWidths: [50, 50],
    rows: [['Model', 'XXX'], ['Valve', cell]],
    rowKinds: ['data', 'data'],
    variant: 'grid',
  });
  type Edit = (el: HTMLElement) => void;
  // Typing at the end or the start of the cell goes into the text there, inside its marks (as a browser types).
  const atEnd: Edit = (el) => lastText(el).appendData(' 2');
  const atStart: Edit = (el) => firstText(el).insertData(0, 'z ');
  async function mountCell(cell: string) {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const state = { media: { images: [], alerts: [], tables: [table(cell)] } as unknown as SectionMedia };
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
    return { host, stored: () => state.media.tables[0].rows[1][1] };
  }
  function unmount() {
    act(() => root?.unmount());
    root = null;
    document.body.innerHTML = '';
  }
  async function editCell(cell: string, shown: string, edit: Edit = atEnd) {
    const { host, stored } = await mountCell(cell);
    const el = findTableField(host, shown);
    expect(el, `field showing ${shown}`).toBeTruthy();
    edit(el);
    await act(async () => {
      el.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const out = stored();
    unmount();
    return out;
  }
  // Replace the first `from` in the cell's text with `to`.
  const change = (from: string, to: string): Edit => (el) => {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const t = n as Text;
      if (t.data.includes(from)) {
        t.data = t.data.replace(from, to);
        return;
      }
    }
    throw new Error(`no ${from} in ${el.innerHTML}`);
  };
  async function underlineOffOn(cell: string, how: 'menu' | 'key') {
    const seen: string[] = [];
    for (let n = 0; n < 2; n += 1) {
      const value = seen.length ? seen[0] : cell;
      const m = await mountCell(value);
      const el = findTableField(m.host, value);
      expect(el, `field showing ${value}`).toBeTruthy();
      if (how === 'key') {
        // Ctrl+U on the whole text selected, as in body text.
        await act(async () => setFieldSelection(el, 0, value.length));
        await fire(el, 'keydown', { key: 'u', ctrlKey: true });
      } else {
        await act(async () => el.closest('td')!.querySelector<HTMLButtonElement>('button[aria-label="Cell options"]')!.click());
        const item = [...document.querySelectorAll<HTMLElement>('[role^="menuitem"]')].find((b) => b.textContent?.replace('✓', '').trim() === 'Underline')!;
        await act(async () => item.click());
      }
      seen.push(m.stored());
      unmount();
    }
    return seen;
  }
  const prints = (raw: string) => formatRichText(raw, { keepBlankRuns: true });

  // The editor shows the stored text as it prints: the bold pieces drawn inside the underline.
  const CASES = [
    { cell: '{u}{b}a{/b}x{b}c{/b}{/u}', off: '{b}a{/b}x{b}c{/b}' },
    { cell: '{u}{b}a{/b}{b}c{/b}{/u}', off: '{b}a{/b}{b}c{/b}' },
  ];
  CASES.forEach(({ cell, off }) => {
    it(`${cell}: edits inside the first bold piece, at the start and at the end keep both pieces`, async () => {
      expect(await editCell(cell, cell, change('a', 'aa'))).toBe(cell.replace('a', 'aa'));
      expect(await editCell(cell, cell, atStart)).toBe(cell.replace('{b}a', '{b}z a'));
      expect(await editCell(cell, cell, atEnd)).toBe(cell.replace('c{/b}', 'c 2{/b}'));
      expect(await editCell(cell, cell, change('c', 'cc'))).toBe(cell.replace('c{/b}', 'cc{/b}'));
    });

    it(`${cell}: Underline off then on (menu and Ctrl+U) gives the cell back as it prints, bold pieces kept`, async () => {
      for (const how of ['menu', 'key'] as const) {
        const [first, back] = await underlineOffOn(cell, how);
        expect(prints(first)).toBe(prints(off));
        expect(prints(back)).toBe(prints(cell));
      }
    });
  });

  it('{u}{b}a{/b}x{b}c{/b}{/u}: an edit in the middle (x to y) keeps both pieces', async () => {
    expect(await editCell(CASES[0].cell, CASES[0].cell, change('x', 'y'))).toBe('{u}{b}a{/b}y{b}c{/b}{/u}');
  });

  it('the same pieces in a cell that is also bold as a whole keep their marks on edit', async () => {
    const cell = `{b}${CASES[0].cell}{/b}`;
    // A {b} inside a {b} is not drawn (it stays literal text in the editor); the edit keeps every mark.
    expect(await editCell(cell, cell, change('x', 'y'))).toBe('{b}{u}{b}a{/b}y{b}c{/b}{/u}{/b}');
  });

  it('bold-only, {b}{u}…{/u}{/b}, {u}{b}…{/b}{/u} and {u}-only cells edit as before, typed text inside the marks', async () => {
    expect(await editCell('{b}Gate valve{/b}', '{b}Gate valve{/b}')).toBe('{b}Gate valve 2{/b}');
    expect(await editCell('{b}{u}Gate valve{/u}{/b}', '{b}{u}Gate valve{/u}{/b}')).toBe('{b}{u}Gate valve 2{/u}{/b}');
    expect(await editCell('{u}{b}Gate valve{/b}{/u}', '{u}{b}Gate valve{/b}{/u}')).toBe('{u}{b}Gate valve 2{/b}{/u}');
    expect(await editCell('{u}Gate valve{/u}', '{u}Gate valve{/u}')).toBe('{u}Gate valve 2{/u}');
    expect(await editCell('{b}{u}Gate valve{/u}{/b}', '{b}{u}Gate valve{/u}{/b}', atStart)).toBe('{b}{u}z Gate valve{/u}{/b}');
    expect(await editCell('{u}Gate valve{/u}', '{u}Gate valve{/u}', atStart)).toBe('{u}z Gate valve{/u}');
  });

  it('main\'s Bold reading of two bold pieces with no underline is unchanged', () => {
    expect(isWrappedBold('{b}a{/b}x{b}c{/b}')).toBe(true);
    expect(toggleWrappedBold('{b}a{/b}x{b}c{/b}')).toBe('a{/b}x{b}c');
  });
});

describe('Text PDF: the underline sits exactly under the glyphs as drawn (kerning pairs AV, WA, To, Ty)', () => {
  type Txt = { bold: boolean; size: number; x: number; y: number; text: string };
  type Rule = { x0: number; x1: number; y: number };
  let fontsP: Promise<{ regular: PDFFont; bold: PDFFont }> | null = null;
  const fonts = () =>
    (fontsP ??= PDFDocument.create().then(async (d) => ({
      regular: await d.embedFont(StandardFonts.Helvetica),
      bold: await d.embedFont(StandardFonts.HelveticaBold),
    })));
  // Advance of a string drawn by one Tj: the glyph widths, no kerning.
  const drawnWidth = (f: PDFFont, s: string, size: number) => Array.from(s).reduce((w, c) => w + f.widthOfTextAtSize(c, size), 0);

  async function draw(html: string) {
    const bytes = await writeOmPdfBytes(html, 'T', { loadSymbolFont: () => Promise.resolve(null) });
    const pdf = await PDFDocument.load(bytes);
    const texts: Txt[] = [];
    const rules: Rule[] = [];
    pdf.getPages().forEach((page) => {
      const contents = page.node.get(PDFName.of('Contents'));
      const refs = contents instanceof PDFRef ? [contents] : (pdf.context.lookup(contents) as unknown as { asArray(): PDFRef[] }).asArray();
      const stream = refs.map((r) => Buffer.from(decodePDFRawStream(pdf.context.lookup(r) as PDFRawStream).decode()).toString('latin1')).join('\n');
      let font = { bold: false, size: 0 };
      let at = { x: 0, y: 0 };
      let start = { x: 0, y: 0 };
      let m: RegExpMatchArray | null;
      stream.split('\n').forEach((line) => {
        if ((m = line.match(/^\/(\S+) ([\d.]+) Tf$/))) font = { bold: m[1].startsWith('Helvetica-Bold'), size: Number(m[2]) };
        else if ((m = line.match(/^1 0 0 1 ([\d.-]+) ([\d.-]+) Tm$/))) at = { x: Number(m[1]), y: Number(m[2]) };
        else if ((m = line.match(/^<([0-9A-F]*)> Tj$/))) texts.push({ ...font, ...at, text: Buffer.from(m[1], 'hex').toString('latin1') });
        else if ((m = line.match(/^([\d.-]+) ([\d.-]+) m$/))) start = { x: Number(m[1]), y: Number(m[2]) };
        else if ((m = line.match(/^([\d.-]+) ([\d.-]+) l$/))) rules.push({ x0: start.x, x1: Number(m[1]), y: start.y });
      });
    });
    return { texts, rules };
  }

  // The x span of `part` in the drawn line holding it, and the rule drawn under that line.
  async function check(html: string, line: string, part: string) {
    const { texts, rules } = await draw(html);
    const t = texts.find((x) => x.text === line);
    expect(t, `line "${line}" in ${JSON.stringify(texts.map((x) => x.text))}`).toBeTruthy();
    const f = t!.bold ? (await fonts()).bold : (await fonts()).regular;
    const from = t!.text.indexOf(part);
    const x0 = t!.x + drawnWidth(f, t!.text.slice(0, from), t!.size);
    const x1 = t!.x + drawnWidth(f, t!.text.slice(0, from + part.length), t!.size);
    const under = rules.filter((r) => Math.abs(r.y - (t!.y - t!.size * 0.12)) < 0.01);
    expect(under).toHaveLength(1);
    expect(under[0].x0).toBeCloseTo(x0, 6);
    expect(under[0].x1).toBeCloseTo(x1, 6);
    return { texts, rules };
  }
  const u = (t: string) => `<u class="om-u">${t}</u>`;
  const H = '<h2 class="om-major-heading">1.0 Intro</h2>';

  it('body text', async () => {
    await check(`${H}<div class="om-indent">AVATAR ${u('WAVE Tower')} Yard</div>`, 'AVATAR WAVE Tower Yard', 'WAVE Tower');
    await check(`${H}<div class="om-indent">${u('To Ty. AVOW')}</div>`, 'To Ty. AVOW', 'To Ty. AVOW');
  });

  it('a run wrapped over several lines: each line from its first underlined glyph to its last', async () => {
    const run = Array.from({ length: 16 }, () => 'WAVE AVATAR').join(' ');
    const { texts, rules } = await draw(`${H}<div class="om-indent">AVATAR ${u(run)}</div>`);
    const body = texts.filter((t) => t.text.includes('AVATAR'));
    expect(body.length).toBeGreaterThanOrEqual(3);
    const f = (await fonts()).regular;
    body.forEach((t, n) => {
      const from = n ? 0 : t.text.indexOf('WAVE');
      const r = rules.find((x) => Math.abs(x.y - (t.y - t.size * 0.12)) < 0.01)!;
      expect(r.x0).toBeCloseTo(t.x + drawnWidth(f, t.text.slice(0, from), t.size), 6);
      expect(r.x1).toBeCloseTo(t.x + drawnWidth(f, t.text, t.size), 6);
    });
  });

  it('a table row', async () => {
    await check(`${H}<table><tr><td>Tower</td><td>AV ${u('WAY')}</td></tr></table>`, 'Tower | AV WAY', 'WAY');
  });

  it('a centred header row', async () => {
    const { texts } = await check(`${H}<table><tr><th>${u('WAVE')} Tower</th></tr><tr><td>AV</td></tr></table>`, 'WAVE Tower', 'WAVE');
    expect(texts.find((t) => t.text === 'WAVE Tower')!.x).toBeGreaterThan(100);
  });

  it('a heading and a caption', async () => {
    await check(`<h2 class="om-major-heading">${u('TOWER AVATAR')}</h2><div class="om-indent">x</div>`, 'TOWER AVATAR', 'TOWER AVATAR');
    await check(`${H}<p class="om-table-title">Figure 1 ${u('WAVE To')} AV</p><table><tr><td>a</td></tr></table>`, 'Figure 1 WAVE To AV', 'WAVE To');
  });

  it('text without underline is byte for byte what main writes, links included', async () => {
    // Heading, kerned body, sub/sup, bold, an external link and a cross-reference, a table with a header row,
    // a caption and a wrapped paragraph. Hashes are of the same input written by main at 352e8fe.
    const html = [
      '<h2 class="om-major-heading">1.0 AVATAR Tower</h2>',
      '<div class="om-indent">AVATAR WAVE To Ty. AVOW with H<sub>2</sub>O and <strong>Bold WAVE</strong> and a <a href="https://example.com/x">WAVE link</a> and a <a href="#s2">To AV xref</a> plus 5 °C ± 2 µm</div>',
      '<table><tr><th>WAVE Tower</th><th>AV Ty</th></tr><tr><td>Tower</td><td>AV WAY <a href="https://example.com/y">AVATAR</a></td></tr></table>',
      '<p class="om-table-title">Figure 1 WAVE To AV</p>',
      '<h3 id="s2">1.1 Tower AVATAR</h3>',
      `<div class="om-indent">${Array.from({ length: 14 }, () => 'AVATAR WAVE').join(' ')}</div>`,
    ].join('');
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-10-19T12:00:00Z'));
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    try {
      const sha = async (linkColor?: string) =>
        createHash('sha256').update(await writeOmPdfBytes(html, 'T', { loadSymbolFont: () => Promise.resolve(null), linkColor })).digest('hex');
      expect(await sha()).toBe('e0b1fb12528e255d45e5ec5855af17c23c4d3323b8904dbaafa3320e632b1b06');
      expect(await sha('#1565A3')).toBe('b16154881100471ee8a22078e2a825009a61d747d091e078c6402f11a34a0a92');
    } finally {
      vi.useRealTimers();
    }
  });
});
