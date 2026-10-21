// @vitest-environment jsdom
import * as React from 'react';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFRawStream, PDFString, decodePDFRawStream } from 'pdf-lib';
import { RichTextArea } from '@/components/RichTextArea';
import { displayLineHtml, formatRichText, linkDisplayText, serializeLineEl } from '@/lib/om-rich-text';
import { createLink, updateLink } from '@/lib/om-rich-link-edit';
import { writeOmPdfBytes } from '@/lib/om-pdf-write';
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { emptyCover, defaultRevisionRows } from '@/lib/om-front-matter';
import { emptySectionOverrides } from '@/lib/om-section-overrides';
import { getOmTemplate } from '@/lib/om-template';
import { WET_DEEP_BLUE } from '@/lib/brand-logos';

const g = globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean; React: typeof React };
g.IS_REACT_ACT_ENVIRONMENT = true;
g.React = React;

// Stored labels as the link dialog wrote them before (the address with its scheme), and one already clean.
const STORED = [
  '\u2022 Email: [mailto:Support@motorcontrols.com](mailto:Support@motorcontrols.com)',
  '\u2022 Phone: [tel:+1-555-010-0199](tel:+1-555-010-0199)',
  '\u2022 Web: [https://www.motorcontrols.com/support](https://www.motorcontrols.com/support)',
  '\u2022 Old site: [http://motorcontrols.com/wet](http://motorcontrols.com/wet)',
  '\u2022 Parts: [PartsRFQ@motorcontrols.com](mailto:PartsRFQ@motorcontrols.com)',
];
const SHOWN = ['Support@motorcontrols.com', '+1-555-010-0199', 'www.motorcontrols.com/support', 'motorcontrols.com/wet', 'PartsRFQ@motorcontrols.com'];
const HREFS = [
  'mailto:Support@motorcontrols.com',
  'tel:+1-555-010-0199',
  'https://www.motorcontrols.com/support',
  'http://motorcontrols.com/wet',
  'mailto:PartsRFQ@motorcontrols.com',
];

const anchorsOf = (html: string) => {
  const d = document.createElement('div');
  d.innerHTML = html;
  return [...d.querySelectorAll('a')];
};

describe('linkDisplayText', () => {
  it.each([
    ['mailto:Support@motorcontrols.com', 'Support@motorcontrols.com'],
    ['MAILTO:Support@motorcontrols.com', 'Support@motorcontrols.com'],
    ['mailto:a@b.co?subject=Order%20123', 'a@b.co'],
    ['tel:+1 555 010 0199', '+1 555 010 0199'],
    ['TEL:+15550100199', '+15550100199'],
    ['https://example.com/a/b?x=1', 'example.com/a/b?x=1'],
    ['HTTP://example.com', 'example.com'],
    ['{b}mailto:a@b.co{/b}', '{b}a@b.co{/b}'],
    ['<span style="color:#C41230">https://a.com/p</span>', '<span style="color:#C41230">a.com/p</span>'],
  ])('%s shows as %s', (label, shown) => {
    expect(linkDisplayText(label)).toBe(shown);
  });

  it.each([
    'Support@motorcontrols.com',
    'Tel: 555 0100',
    'Email: mailto:a@b.co',
    'mailto: a@b.co',
    'https://',
    'https:// example.com',
    'contact the factory',
    'ftp://example.com',
    'the http protocol',
    '',
  ])('leaves %j as it is', (label) => {
    expect(linkDisplayText(label)).toBe(label);
  });
});

describe('links show no scheme in the builder, preview and print HTML; the href keeps it', () => {
  it('builder line (editor render)', () => {
    STORED.forEach((raw, i) => {
      const [a] = anchorsOf(displayLineHtml(raw));
      expect(a.textContent, raw).toBe(SHOWN[i]);
      expect(a.getAttribute('href')).toBe(HREFS[i]);
    });
  });

  it('print / preview HTML (formatRichText), WET deep blue kept', () => {
    const html = formatRichText(STORED.join('\n'), { linkColor: WET_DEEP_BLUE });
    const as = anchorsOf(html);
    expect(as.map((a) => a.textContent)).toEqual(SHOWN);
    expect(as.map((a) => a.getAttribute('href'))).toEqual(HREFS);
    as.forEach((a) => expect(a.getAttribute('style')).toContain(`color:${WET_DEEP_BLUE} !important`));
    expect(html).not.toMatch(/>(mailto:|tel:|https?:\/\/)/i);
  });

  it('a bare web address is a link shown without its scheme', () => {
    const [a] = anchorsOf(formatRichText('See https://example.com/x_y. Then more.'));
    expect(a.textContent).toBe('example.com/x_y');
    expect(a.getAttribute('href')).toBe('https://example.com/x_y');
  });

  it('scheme-like text that is not link text is left as it is', () => {
    const raw = 'Use the http protocol, mailto: forms and tel: lines; Tel: 555 0100. [Tel: 555 0100](tel:5550100)';
    const html = formatRichText(raw);
    const d = document.createElement('div');
    d.innerHTML = html;
    expect(d.textContent).toBe(raw.replace('[Tel: 555 0100](tel:5550100)', 'Tel: 555 0100'));
    expect(anchorsOf(html).map((a) => a.getAttribute('href'))).toEqual(['tel:5550100']);
  });

  it('the stored text is not rewritten by rendering', () => {
    const raw = STORED.join('\n');
    formatRichText(raw);
    displayLineHtml(STORED[0]);
    expect(STORED.join('\n')).toBe(raw);
  });
});

type Ctx = Parameters<typeof buildOmDocumentHtml>[0]['ctx'];

function bookHtml(projectType: 'TRT' | 'PS', text: string): string {
  const ctx = (
    projectType === 'TRT'
      ? { documentNumber: 'MCI-TRT-9999997-OMM-REV0', projectType, projectNumber: '9999997', docType: 'OMM', wetTemplateId: 'plh-goby' }
      : { documentNumber: 'MCI-PS-9999997-OMM-REV0', projectType, projectNumber: '9999997', docType: 'OMM' }
  ) as Ctx;
  const tpl = getOmTemplate(projectType, { wetTemplateId: ctx.wetTemplateId, documentNumber: ctx.documentNumber });
  return buildOmDocumentHtml({
    ctx,
    cover: emptyCover(),
    revisionRows: defaultRevisionRows(ctx),
    fields: { s1_2: text },
    fixed: tpl.fixed,
    customSections: {},
    mediaMap: {},
    sectionOverrides: emptySectionOverrides(),
  });
}

async function textPdf(html: string, linkColor?: string) {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-10-21T12:00:00Z'));
  try {
    const bytes = await writeOmPdfBytes(html, 'T', { loadSymbolFont: () => Promise.resolve(null), linkColor });
    const pdf = await PDFDocument.load(bytes);
    const uris: string[] = [];
    let text = '';
    pdf.getPages().forEach((page) => {
      page.node.lookupMaybe(PDFName.of('Annots'), PDFArray)?.asArray().forEach((ref) => {
        const a = pdf.context.lookup(ref, PDFDict).lookupMaybe(PDFName.of('A'), PDFDict);
        if (a) uris.push(a.lookup(PDFName.of('URI'), PDFString).decodeText());
      });
      const c = page.node.Contents();
      const refs = c instanceof PDFArray ? c.asArray() : [page.node.get(PDFName.of('Contents'))];
      refs.forEach((r) => {
        const ops = Buffer.from(decodePDFRawStream(pdf.context.lookup(r) as PDFRawStream).decode()).toString('latin1');
        for (const m of ops.matchAll(/<([0-9A-Fa-f]*)> Tj/g)) text += Buffer.from(m[1], 'hex').toString('latin1');
        text += '\n';
      });
    });
    return { uris, text };
  } finally {
    vi.useRealTimers();
  }
}

describe('links show no scheme in the print HTML and the backup text PDF; each stays a clickable scheme link', () => {
  it.each(['TRT', 'PS'] as const)('%s book', async (type) => {
    const html = bookHtml(type, STORED.join('\n'));
    const as = anchorsOf(html).filter((a) => a.classList.contains('om-link'));
    expect(as.map((a) => a.textContent)).toEqual(SHOWN);
    expect(as.map((a) => a.getAttribute('href'))).toEqual(HREFS);
    if (type === 'TRT') as.forEach((a) => expect(a.getAttribute('style')).toContain(WET_DEEP_BLUE));
    const { uris, text } = await textPdf(html, type === 'TRT' ? WET_DEEP_BLUE : undefined);
    expect(uris).toEqual(HREFS.map((h) => (h.startsWith('http') ? new URL(h).href : h)));
    SHOWN.forEach((s) => expect(text).toContain(s));
    expect(text).not.toMatch(/mailto:|tel:|https?:\/\//i);
  });
});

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

function select(node: Node, start: number, end: number) {
  const range = document.createRange();
  range.setStart(node, start);
  range.setEnd(node, end);
  const sel = window.getSelection()!;
  sel.removeAllRanges();
  sel.addRange(range);
}

const firstText = (el: HTMLElement) => document.createTreeWalker(el, NodeFilter.SHOW_TEXT).nextNode() as Text;

async function fire(el: HTMLElement, type: string, init: KeyboardEventInit | MouseEventInit = {}) {
  await act(async () => {
    el.dispatchEvent(type.startsWith('key') ? new KeyboardEvent(type, { bubbles: true, ...init }) : new MouseEvent(type, { bubbles: true, ...init }));
  });
}

describe('Ctrl+K link dialog stores the text without the scheme', () => {
  it.each([
    ['mailto:Support@motorcontrols.com', 'Support@motorcontrols.com'],
    ['tel:+1-555-010-0199', '+1-555-010-0199'],
    ['https://www.motorcontrols.com/support', 'www.motorcontrols.com/support'],
  ])('cursor only, text prompt left as offered: %s', async (url, shown) => {
    const { editor, lines, state } = await mount('Email: ');
    select(firstText(lines()[0]), 7, 7);
    await fire(editor, 'keyup', { key: 'End' });
    const prompt = vi.spyOn(window, 'prompt').mockImplementation((m, d) => (String(m).startsWith('Enter URL') ? url : d ?? null));
    await fire(editor, 'keydown', { key: 'k', ctrlKey: true });
    expect(prompt.mock.calls[1][1]).toBe(shown);
    expect(state.value).toBe(`Email: [${shown}](${url})`);
    const [a] = anchorsOf(displayLineHtml(state.value));
    expect(a.textContent).toBe(shown);
    expect(a.getAttribute('href')).toBe(url);
  });

  it('cursor only, empty text answer: the address without its scheme', async () => {
    const { editor, lines, state } = await mount('Email: ');
    select(firstText(lines()[0]), 7, 7);
    await fire(editor, 'keyup', { key: 'End' });
    vi.spyOn(window, 'prompt').mockImplementation((m) => (String(m).startsWith('Enter URL') ? 'mailto:a@b.co' : ''));
    await fire(editor, 'keydown', { key: 'k', ctrlKey: true });
    expect(state.value).toBe('Email: [a@b.co](mailto:a@b.co)');
  });

  it('selected text that is an address with a scheme: text offered and stored without it', async () => {
    const { editor, lines, state } = await mount('Email: mailto:a@b.co now');
    select(firstText(lines()[0]), 7, 20);
    await fire(editor, 'mouseup');
    const prompt = vi.spyOn(window, 'prompt').mockImplementation((_m, d) => d ?? null);
    await fire(editor, 'keydown', { key: 'k', ctrlKey: true });
    expect(prompt.mock.calls[0][1]).toBe('mailto:a@b.co');
    expect(prompt.mock.calls[1][1]).toBe('a@b.co');
    expect(state.value).toBe('Email: [a@b.co](mailto:a@b.co) now');
  });

  it('text typed with a scheme is stored without it', () => {
    const a = createLink(document, 'mailto:a@b.co', 'mailto:a@b.co')!;
    expect(a.textContent).toBe('a@b.co');
    expect(a.getAttribute('href')).toBe('mailto:a@b.co');
    expect(createLink(document, 'tel:5550100', 'Call us')!.textContent).toBe('Call us');
    expect(updateLink(a, 'https://a.com/p', 'https://a.com/p')).toBe(true);
    expect(a.textContent).toBe('a.com/p');
    expect(a.getAttribute('href')).toBe('https://a.com/p');
  });

  it('editing an old link offers its text without the scheme, and saving stores it clean', async () => {
    const { editor, lines, state } = await mount('Email: [mailto:a@b.co](mailto:a@b.co)');
    const link = lines()[0].querySelector('a')!;
    expect(link.textContent).toBe('a@b.co');
    select(firstText(link), 1, 1);
    await fire(editor, 'keyup', { key: 'ArrowRight' });
    const prompt = vi.spyOn(window, 'prompt').mockImplementation((_m, d) => d ?? null);
    await fire(editor, 'keydown', { key: 'k', ctrlKey: true });
    expect(prompt.mock.calls[1][1]).toBe('a@b.co');
    expect(state.value).toBe('Email: [a@b.co](mailto:a@b.co)');
    expect(serializeLineEl(lines()[0])).toBe('Email: [a@b.co](mailto:a@b.co)');
  });
});
