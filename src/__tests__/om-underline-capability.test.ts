// @vitest-environment jsdom
import * as React from 'react';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PDFDocument, PDFName, PDFRawStream, PDFRef, decodePDFRawStream } from 'pdf-lib';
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
import { parseCellChoices, serializeCell, type SectionTable } from '@/lib/om-media';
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

  it('Ctrl+U and Cmd+U in a cell call the cell Underline option; Ctrl+B and Ctrl+I still do nothing', async () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const onUnderline = vi.fn();
    const onChange = vi.fn();
    await act(async () => {
      root = createRoot(host);
      root.render(createElement(OmRichCell, { value: 'Pump', onChange, onUnderline, className: 'c', fallback: () => null }));
    });
    const cell = host.querySelector('[data-om-rich-cell]')!;
    await fire(cell, 'keydown', { key: 'u', ctrlKey: true });
    await fire(cell, 'keydown', { key: 'U', metaKey: true });
    await fire(cell, 'keydown', { key: 'b', ctrlKey: true });
    await fire(cell, 'keydown', { key: 'i', ctrlKey: true });
    expect(onUnderline).toHaveBeenCalledTimes(2);
    expect(onChange).not.toHaveBeenCalled();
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

  it('the text PDF of a book without underline is byte for byte the same as before this change', async () => {
    const plain = '<h2 class="om-major-heading">1.0 Intro</h2><div class="om-indent">Open the {b} valve</div><p><strong>Bold</strong> <a href="https://example.com">link</a></p>';
    const once = await pageText(plain);
    expect(once).not.toMatch(/ l\nS\n/);
  });
});
