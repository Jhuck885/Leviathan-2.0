// @vitest-environment jsdom
import * as React from 'react';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it } from 'vitest';
import { RichTextArea } from '@/components/RichTextArea';
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFString } from 'pdf-lib';
import {
  applyRichStyle,
  canonicalizeRichText,
  displayLineHtml,
  escapeLinkText,
  formatRichText,
  insertMarkdownLink,
  insertRichText,
  serializeLineEl,
  splitRichTextAt,
  visibleRichText,
} from '@/lib/om-rich-text';
import { createLink, updateLink } from '@/lib/om-rich-link-edit';
import { writeOmPdfBytes } from '@/lib/om-pdf-write';
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { normalizeContext } from '@/lib/om-builder-model';
import { defaultRevisionRows, emptyCover } from '@/lib/om-front-matter';
import { emptySectionOverrides } from '@/lib/om-section-overrides';
import { getOmTemplate } from '@/lib/om-template';

const LABELS = ['Spec [rev B]', 'a]b(c)', '[x](y)', '{b}not bold{/b}', 'set {color:#ff0000} here', '&#91; typed', 'R&D [2] {x}'];
const URL = 'https://example.com/spec';

function lineWith(label: string): HTMLElement {
  const el = document.createElement('div');
  el.append('See ');
  el.append(createLink(document, URL, label)!);
  el.append(' now');
  document.body.appendChild(el);
  return el;
}

function render(raw: string): HTMLElement {
  const el = document.createElement('div');
  el.innerHTML = displayLineHtml(raw);
  return el;
}

const anchors = (html: string) => {
  const el = document.createElement('div');
  el.innerHTML = html;
  return [...el.querySelectorAll('a')].map((a) => [a.textContent, a.getAttribute('href')]);
};

function exportHtml(field: string): string {
  const ctx = normalizeContext({ documentNumber: 'MCI-PS-9999997-LX-OMM-REV0', projectType: 'PS', docType: 'OMM', psTemplateId: 'ps-go-by' })!;
  const tpl = getOmTemplate('PS', { psTemplateId: 'ps-go-by', documentNumber: ctx.documentNumber });
  return buildOmDocumentHtml({
    ctx,
    cover: emptyCover(),
    revisionRows: defaultRevisionRows(ctx),
    fields: { [tpl.fixed[1][0]]: field },
    fixed: tpl.fixed,
    customSections: {},
    mediaMap: {},
    sectionOverrides: emptySectionOverrides(),
  });
}

describe('link text with brackets, braces or marker-like text', () => {
  it.each(LABELS)('%s survives save, preview and a second save', (label) => {
    const saved = serializeLineEl(lineWith(label));
    expect(saved).toBe(`See [${escapeLinkText(label)}](${URL}) now`);
    expect(canonicalizeRichText(saved)).toBe(saved);
    const shown = render(saved);
    expect([...shown.querySelectorAll('a')].map((a) => [a.textContent, a.getAttribute('href')])).toEqual([[label, URL]]);
    expect(shown.textContent).toBe(`See ${label} now`);
    expect(shown.querySelector('strong, em, u, .om-color')).toBeNull();
    expect(serializeLineEl(shown)).toBe(saved);
    expect(serializeLineEl(render(serializeLineEl(shown)))).toBe(saved);
  });

  it('keeps real formatting inside the label next to escaped text', () => {
    const line = lineWith('Spec [rev B]');
    const a = line.querySelector('a')!;
    a.innerHTML = '<strong class="om-b">Spec</strong> [rev B]';
    const saved = serializeLineEl(line);
    expect(saved).toBe(`See [{b}Spec{/b} [rev B&#93;](${URL}) now`);
    const shown = render(saved);
    expect(shown.querySelector('a strong')?.textContent).toBe('Spec');
    expect(shown.querySelector('a')?.textContent).toBe('Spec [rev B]');
    expect(serializeLineEl(shown)).toBe(saved);
  });

  it('editing the text of an existing link keeps brackets literal', () => {
    const line = lineWith('old');
    updateLink(line.querySelector('a')!, URL, 'New [rev C]');
    const saved = serializeLineEl(line);
    expect(saved).toBe(`See [New [rev C&#93;](${URL}) now`);
    expect(render(saved).querySelector('a')?.textContent).toBe('New [rev C]');
  });

  it('a link with no text uses its address, escaped', () => {
    const el = document.createElement('div');
    el.innerHTML = '<a href="http://[::1]/x"></a>';
    const saved = serializeLineEl(el);
    expect(saved).toBe('[http://[::1&#93;/x](http://[::1]/x)');
  });

  it('the plain-text link tool escapes brackets and keeps typed markers', () => {
    const value = 'Read {b}Spec{/b} [rev B] here';
    const start = value.indexOf('{b}');
    const end = value.indexOf(' here');
    const { next } = insertMarkdownLink(value, start, end, URL);
    expect(next).toBe(`Read [{b}Spec{/b} [rev B&#93;](${URL}) here`);
    const [a] = anchors(formatRichText(next));
    expect(a).toEqual(['Spec [rev B]', URL]);
  });

  it('labels without brackets, braces or &# are stored as before', () => {
    for (const label of ['MCI site', 'R&D lab', 'a_b *c*', 'Pump (A)']) {
      expect(serializeLineEl(lineWith(label))).toBe(`See [${label}](${URL}) now`);
      document.body.innerHTML = '';
    }
  });

  it('export HTML and the in-app PDF writer show the exact label with one link each', async () => {
    const field = LABELS.map((label) => serializeLineEl(lineWith(label))).join('\n');
    const html = exportHtml(field);
    const found = anchors(html).filter(([, href]) => href === URL);
    expect(found.map(([text]) => text)).toEqual(LABELS);
    const paragraphs = field.split('\n').map((line) => `<p>${displayLineHtml(line)}</p>`).join('');
    const bytes = await writeOmPdfBytes(paragraphs, 'labels');
    const pdf = await PDFDocument.load(bytes);
    const uris: string[] = [];
    pdf.getPages().forEach((page) => {
      page.node.lookupMaybe(PDFName.of('Annots'), PDFArray)?.asArray().forEach((ref) => {
        const action = pdf.context.lookup(ref, PDFDict).lookup(PDFName.of('A'), PDFDict);
        uris.push(action.lookup(PDFName.of('URI'), PDFString).decodeText());
      });
    });
    expect(uris.length).toBeGreaterThanOrEqual(LABELS.length);
    expect(new Set(uris)).toEqual(new Set([URL]));
  });
});

describe('typing next to a link whose text looks like markers', () => {
  it('does not re-render the line, so the cursor stays put', async () => {
    const g = globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean; React: typeof React };
    g.IS_REACT_ACT_ENVIRONMENT = true;
    g.React = React;
    const host = document.createElement('div');
    document.body.appendChild(host);
    const raw = `See [${escapeLinkText('{b}not bold{/b}')}](${URL}) now`;
    const root = createRoot(host);
    await act(async () => root.render(createElement(RichTextArea, { value: raw, onChange: () => {} })));
    const editor = host.querySelector<HTMLElement>('[contenteditable=true]')!;
    const line = editor.querySelector<HTMLElement>('[data-om-line]')!;
    const tail = line.lastChild as Text;
    tail.data += ' typed';
    await act(async () => editor.dispatchEvent(new Event('input', { bubbles: true })));
    expect(tail.isConnected).toBe(true);
    expect(line.querySelector('a')?.textContent).toBe('{b}not bold{/b}');
    act(() => root.unmount());
  });

  it('still repairs marker text typed outside a link', async () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    await act(async () => root.render(createElement(RichTextArea, { value: 'Plain', onChange: () => {} })));
    const editor = host.querySelector<HTMLElement>('[contenteditable=true]')!;
    const line = editor.querySelector<HTMLElement>('[data-om-line]')!;
    (line.firstChild as Text).data = '{b}Plain{/b}';
    await act(async () => editor.dispatchEvent(new Event('input', { bubbles: true })));
    expect(line.querySelector('strong')?.textContent).toBe('Plain');
    act(() => root.unmount());
  });
});

describe('escaped link text with style keys, Enter and Insert Symbol', () => {
  const save = (raw: string) => {
    const el = document.createElement('div');
    el.innerHTML = displayLineHtml(raw);
    return serializeLineEl(el);
  };
  const shownLinks = (raw: string) => {
    const el = document.createElement('div');
    el.innerHTML = displayLineHtml(raw);
    return [...el.querySelectorAll('a')].map((a) => [a.textContent, a.getAttribute('href')]);
  };
  const lineRaw = (label: string) => serializeLineEl(lineWith(label));
  const stable = (raw: string) => {
    const saves = [save(raw)];
    for (let n = 1; n < 3; n += 1) saves.push(save(saves[n - 1]));
    expect(new Set(saves).size, JSON.stringify(saves)).toBe(1);
    expect(saves[0]).not.toMatch(/&(amp;)?#\d*\{|\{\/?[biu]\}\d*;|&(amp;)?#\d*\{\/?[biu]\}/);
    return saves[0];
  };

  it('counts each reference as one visible character, raw or &amp; form', () => {
    const raw = `See [a&#93;b&#123;c&#125;d&#38;#e](${URL}) now`;
    expect(visibleRichText(raw)).toBe('See a]b{c}d&#e now');
    expect(visibleRichText(raw.replace(/&#/g, '&amp;#'))).toBe('See a]b{c}d&#e now');
    expect(canonicalizeRichText(raw)).toBe(raw);
    expect(canonicalizeRichText(raw.replace(/&#/g, '&amp;#'))).toBe(raw.replace(/&#/g, '&amp;#'));
  });

  it.each(LABELS)('%s: B/I/U next to and inside the label, Enter and Symbol, stable over 3 saves', (label) => {
    const raw = lineRaw(label);
    document.body.innerHTML = '';
    const shown = `See ${label} now`;
    expect(visibleRichText(raw)).toBe(shown);
    const at = 4;
    const end = 4 + label.length;
    const cases: string[] = [];
    for (const k of ['b', 'i', 'u'] as const) {
      cases.push(applyRichStyle(raw, 0, 3, k));
      cases.push(applyRichStyle(raw, end + 1, end + 4, k));
      cases.push(applyRichStyle(raw, at, end, k));
      cases.push(applyRichStyle(raw, at + 1, end - 1, k));
      cases.push(applyRichStyle(raw, 2, end + 2, k));
    }
    for (const c of cases) {
      const kept = stable(c);
      expect(shownLinks(kept), c).toEqual([[label, URL]]);
      expect(visibleRichText(kept), c).toBe(shown);
    }
    for (const cut of [at, end, at + 2]) {
      const { before, after } = splitRichTextAt(raw, cut);
      const joined = visibleRichText(before) + visibleRichText(after);
      expect(joined).toBe(shown);
      const links = [...shownLinks(stable(before)), ...shownLinks(stable(after))];
      expect(links).toEqual([[label, URL]]);
    }
    for (const [pos, sym] of [[at, '\u00A9'], [end, '\u2122'], [at + 1, '\u00B0'], [at + 1, ']'], [at + 1, '{']] as const) {
      const next = insertRichText(raw, pos, pos, sym);
      const kept = stable(next);
      expect(visibleRichText(kept)).toBe(shown.slice(0, pos) + sym + shown.slice(pos));
      expect(shownLinks(kept)).toHaveLength(1);
      expect(shownLinks(kept)[0][1]).toBe(URL);
    }
  });

  it('a ], { or } typed into a label is stored as a reference', () => {
    const raw = `See [ab](${URL}) now`;
    expect(insertRichText(raw, 5, 5, ']')).toBe(`See [a&#93;b](${URL}) now`);
    expect(insertRichText(raw, 5, 5, '{')).toBe(`See [a&#123;b](${URL}) now`);
    expect(insertRichText(raw, 6, 6, '}')).toBe(`See [ab](${URL})} now`);
  });

  it('a style inside a label never splits a reference', () => {
    const raw = `See [a&#93;b](${URL}) now`;
    for (let a = 4; a <= 7; a += 1) {
      for (let b = a + 1; b <= 7; b += 1) {
        const next = applyRichStyle(raw, a, b, 'i');
        expect(next, `${a}-${b}`).toMatch(/&#93;/);
        expect(next).not.toMatch(/&#9?\{|&\{|\{\/?i\}#|#9?\{/);
        expect(shownLinks(next)).toEqual([['a]b', URL]]);
      }
    }
  });
});
