// @vitest-environment jsdom
// WET books: links in the backup text PDF and in the builder editor are WET deep blue (#1F58A5).
// Flowtronex (PS) books keep the editor's #00468B and an unchanged text PDF.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { PDFArray, PDFDocument, PDFName, PDFRawStream, StandardFonts, decodePDFRawStream } from 'pdf-lib';

const saved = vi.hoisted(() => ({ bytes: [] as Uint8Array[] }));
vi.mock('@/lib/om-pdf-write', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/om-pdf-write')>()),
  downloadPdfBytes: vi.fn((bytes: Uint8Array) => saved.bytes.push(bytes)),
}));

import { writeOmPdfBytes } from '@/lib/om-pdf-write';
import { exportOmPdf } from '@/lib/om-pdf-export';
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { emptyCover, defaultRevisionRows } from '@/lib/om-front-matter';
import { emptySectionOverrides } from '@/lib/om-section-overrides';
import { getOmTemplate } from '@/lib/om-template';
import { OmBuilderCanvas } from '@/components/OmBuilderCanvas';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const WET = { documentNumber: 'MCI-TRT-9999997-OMM-REV0', projectType: 'TRT', projectNumber: '9999997', docType: 'OMM', wetTemplateId: 'plh-goby' };
const FTX = { documentNumber: 'MCI-PS-9999997-OMM-REV0', projectType: 'PS', projectNumber: '9999997', docType: 'OMM', psTemplateId: 'ps-go-by' };
type Book = typeof WET | typeof FTX;

const tplOf = (c: Book) => getOmTemplate(c.projectType, c as never);

/** Every field has body text; the first one also has a link and a cross-reference to the second. */
function fieldsOf(c: Book): Record<string, string> {
  const tpl = tplOf(c);
  const fields = Object.fromEntries(tpl.fixed.map(([id]) => [id, 'Body ' + id]));
  fields[tpl.fixed[0][0]] = `Body link [manual](https://example.com/body) and see {xref:${tpl.fixed[1][0]}} here.`;
  return fields;
}

function docHtml(c: Book): string {
  const tpl = tplOf(c);
  return buildOmDocumentHtml({
    ctx: c as never,
    cover: emptyCover(),
    revisionRows: defaultRevisionRows(c as never),
    fields: fieldsOf(c),
    fixed: tpl.fixed,
    customSections: {},
    mediaMap: {},
    sectionOverrides: emptySectionOverrides(),
  });
}

const DEEP: [number, number, number] = [31 / 255, 88 / 255, 165 / 255];
const GREY: [number, number, number] = [0.07, 0.07, 0.07];

/** Each drawn string with the fill colour it was drawn in. */
async function drawn(bytes: Uint8Array) {
  const pdf = await PDFDocument.load(bytes);
  const out: { s: string; raw: string; rgb: number[] }[] = [];
  pdf.getPages().forEach((page) => {
    const contents = page.node.Contents();
    const refs = contents instanceof PDFArray ? contents.asArray() : [page.node.get(PDFName.of('Contents'))];
    refs.forEach((r) => {
      const ops = Buffer.from(decodePDFRawStream(pdf.context.lookup(r) as PDFRawStream).decode()).toString('latin1');
      let rgb: number[] = [];
      for (const m of ops.matchAll(/([\d.]+) ([\d.]+) ([\d.]+) rg|<([0-9A-Fa-f]*)> Tj/g)) {
        if (m[4] === undefined) rgb = [Number(m[1]), Number(m[2]), Number(m[3])];
        else {
          const raw = Buffer.from(m[4], 'hex').toString('latin1');
          out.push({ s: raw.trim(), raw, rgb });
        }
      }
    });
  });
  return out;
}


/**
 * Where every glyph lands: page, baseline and x of each Helvetica character (the run's x plus the unkerned
 * widths before it, as a text-showing operator advances), and of each symbol-font run as a whole.
 */
async function glyphsOf(bytes: Uint8Array) {
  const pdf = await PDFDocument.load(bytes);
  const scratch = await PDFDocument.create();
  const helv = { regular: await scratch.embedFont(StandardFonts.Helvetica), bold: await scratch.embedFont(StandardFonts.HelveticaBold) };
  const out: string[] = [];
  pdf.getPages().forEach((page, p) => {
    const contents = page.node.Contents();
    const refs = contents instanceof PDFArray ? contents.asArray() : [page.node.get(PDFName.of('Contents'))];
    refs.forEach((r) => {
      const ops = Buffer.from(decodePDFRawStream(pdf.context.lookup(r) as PDFRawStream).decode()).toString('latin1');
      let font = '';
      let size = 0;
      let x = 0;
      let y = 0;
      for (const m of ops.matchAll(/\/(\S+) ([\d.]+) Tf|1 0 0 1 ([\d.-]+) ([\d.-]+) Tm|<([0-9A-Fa-f]*)> Tj/g)) {
        if (m[1] !== undefined) [font, size] = [m[1], Number(m[2])];
        else if (m[3] !== undefined) [x, y] = [Number(m[3]), Number(m[4])];
        else if (!font.startsWith('Helvetica')) out.push(`${p} ${y} ${x.toFixed(2)} ${font.replace(/-\d+$/, '')} <${m[5]}>`);
        else {
          const f = font.startsWith('Helvetica-Bold') ? helv.bold : helv.regular;
          let at = x;
          for (const c of Buffer.from(m[5], 'hex').toString('latin1')) {
            if (c !== ' ') out.push(`${p} ${y} ${at.toFixed(2)} ${c}`);
            at += f.widthOfTextAtSize(c, size);
          }
        }
      }
    });
  });
  return out;
}

const near = (a: number[], b: number[]) => a.length === 3 && a.every((v, i) => Math.abs(v - b[i]) < 0.002);

async function textPdfOf(c: Book): Promise<Uint8Array> {
  saved.bytes = [];
  vi.stubGlobal('window', { open: () => null, location: { origin: 'https://example.test' } });
  await expect(exportOmPdf(docHtml(c), 'x.pdf', undefined, c.projectType, undefined)).rejects.toThrow(/Pop-up blocked/);
  expect(saved.bytes).toHaveLength(1);
  return saved.bytes[0];
}

describe('backup text PDF links', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-10-21T12:00:00Z'));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('WET: link and cross-reference words are drawn in WET deep blue, the rest of the line in the text grey', async () => {
    const xrefText = new DOMParser().parseFromString(docHtml(WET), 'text/html').querySelector('a.om-xref')!.textContent!.trim();
    const d = await drawn(await textPdfOf(WET));
    const link = d.filter((x) => x.s === 'manual');
    expect(link.length).toBeGreaterThan(0);
    link.forEach((x) => expect(near(x.rgb, DEEP), JSON.stringify(x)).toBe(true));
    const xref = d.filter((x) => x.s === xrefText);
    expect(xref.length).toBeGreaterThan(0);
    xref.forEach((x) => expect(near(x.rgb, DEEP), JSON.stringify(x)).toBe(true));
    for (const plain of ['Body link', 'and see', 'here.']) {
      const p = d.filter((x) => x.s === plain);
      expect(p.length, plain).toBeGreaterThan(0);
      p.forEach((x) => expect(near(x.rgb, GREY), JSON.stringify(x)).toBe(true));
    }
    expect(d.filter((x) => near(x.rgb, DEEP)).every((x) => x.s === 'manual' || x.s === xrefText)).toBe(true);
    // The runs keep the spaces between them, so copied or extracted text reads as one line.
    const at = d.findIndex((x) => x.s === 'Body link');
    expect(d.slice(at, at + 5).map((x) => x.raw).join('')).toBe(`Body link manual and see ${xrefText} here.`);
  });

  it('WET: the link colour moves no glyph (kerning pairs, symbol runs and wrapped links land where the line without it puts them)', async () => {
    const long = 'Lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor incididunt ut labore et dolore magna aliqua ';
    const html = [
      '<p>AV To <a href="https://example.com/s">Start</a> the AWAY Yoke, then end <a href="https://example.com/x">x</a>.</p>',
      '<p>Wave AV To <a class="om-xref" href="#om-x-s2">VAT Type</a>; WAY <a href="https://example.com/t">Today AV</a> end</p>',
      `<p>Unicode café \u2192 arrow \u2713 <a href="https://example.com/u">Ünïcode link</a> done \u2190 AV.</p>`,
      `<p>${long}${long}Lorem ipsum dolor sit amet consectetur adipiscing elit sed <a href="https://example.com/w">a link whose text Will Wrap Across The Line end of the page</a> after AVA wrap.</p>`,
      '<h2><span id="om-x-s2"></span>Heading AV To</h2>',
    ].join('');
    const font = readFileSync(path.join(__dirname, '..', '..', 'public', 'fonts', 'dejavu', 'DejaVuSans.ttf'));
    const loadSymbolFont = async () => new Uint8Array(font);
    const plain = await writeOmPdfBytes(html, 'x', { loadSymbolFont });
    const blue = await writeOmPdfBytes(html, 'x', { loadSymbolFont, linkColor: '#1F58A5' });
    // The fixture really splits lines into coloured runs, with a symbol-font run on a linked line.
    expect((await drawn(blue)).filter((x) => near(x.rgb, DEEP)).map((x) => x.s)).toEqual(
      expect.arrayContaining(['Start', 'x.', 'VAT Type;', 'Today AV', 'Ünïcode link', 'a link whose text Will Wrap', 'Across The Line end of the page']),
    );
    const [a, b] = [await glyphsOf(plain), await glyphsOf(blue)];
    expect(a.filter((g) => g.includes('DejaVuSans'))).toHaveLength(3);
    expect(b).toEqual(a);
    // And the drawn text, spaces included, reads the same.
    const text = async (bytes: Uint8Array) => (await drawn(bytes)).map((x) => x.raw).join('').replace(/\s+/g, ' ');
    expect(await text(blue)).toBe(await text(plain));
  });

  it('Flowtronex: the text PDF is unchanged (byte-identical to the writer without a link colour, links in the text grey)', async () => {
    const bytes = await textPdfOf(FTX);
    const plain = await writeOmPdfBytes(docHtml(FTX), 'x');
    expect(Buffer.from(bytes).equals(Buffer.from(plain))).toBe(true);
    const d = await drawn(bytes);
    const line = d.find((x) => x.s.startsWith('Body link manual and see'));
    expect(line).toBeTruthy();
    expect(near(line!.rgb, GREY)).toBe(true);
    expect(d.some((x) => near(x.rgb, DEEP))).toBe(false);
  });
});

// jsdom does not resolve var(); resolve it as the browser does, from the element's ancestors.
const hex = (c: string) => {
  const m = /^rgb\((\d+),\s*(\d+),\s*(\d+)\)$/.exec(c.trim());
  return (m ? '#' + m.slice(1).map((n) => Number(n).toString(16).padStart(2, '0')).join('') : c.trim()).toUpperCase();
};
function resolveColor(el: Element, declared: string): string {
  const m = /^var\((--[\w-]+),\s*([^)]+)\)/.exec(declared.trim());
  if (!m) return hex(declared);
  for (let e: Element | null = el; e; e = e.parentElement) {
    const v = (e as HTMLElement).style?.getPropertyValue(m[1]);
    if (v) return hex(v);
  }
  return hex(m[2]);
}

const CHIP_COLOR = /\.om-xref-chip\s*\{[^}]*?\bcolor:\s*([^;]+);/.exec(readFileSync(path.join(__dirname, '..', 'app', 'globals.css'), 'utf8'))![1];

describe('builder editor links', () => {
  let host: HTMLDivElement;
  let root: Root;
  beforeEach(() => {
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  async function mount(c: Book) {
    const noop = () => {};
    const tpl = tplOf(c);
    const nums = tpl.fixed.map(([, , num]) => String(num));
    const props = {
      ctx: c, fields: { ...tpl.emptyFieldMap(), ...fieldsOf(c) }, setField: noop, customSections: {}, setCustomSections: noop,
      mediaMap: {}, onMediaChange: noop, cover: emptyCover(), setCover: noop, revisionRows: [], setRevisionRows: noop,
      sectionOverrides: emptySectionOverrides(), setSectionOverrides: noop, setCtx: noop,
      handleDocumentNumberChange: noop, handleAddSection: noop, handleDeleteCustom: noop, handleMoveCustom: noop, canMove: () => false,
      extraMajors: [], openMajors: Object.fromEntries(Array.from({ length: 20 }, (_, i) => [i + 1, true])),
      openSubs: Object.fromEntries(nums.map((n) => [n, true])), setOpenMajors: noop, setOpenSubs: noop,
      toggleMajor: noop, toggleSub: noop, hideIds: noop, renameSection: noop, deleteSection: noop,
      showPreview: false, previewRef: { current: null }, buildPreviewHTML: () => '', generatePreview: noop, generatePdf: noop, saveDraft: noop,
      saveBusy: false, pdfBusy: false, draftStatus: '',
    };
    await act(async () => root.render(createElement(OmBuilderCanvas as never, props as never)));
  }

  const editorLinks = () => [...host.querySelectorAll<HTMLAnchorElement>('[contenteditable="true"] a.om-link')];
  const chips = () => [...host.querySelectorAll('[contenteditable="true"] .om-xref-chip')];

  it('WET: editor links and cross-reference chips show WET deep blue', async () => {
    await mount(WET);
    const links = editorLinks();
    expect(links.length).toBeGreaterThan(0);
    links.forEach((a) => {
      expect(resolveColor(a, a.style.getPropertyValue('color'))).toBe('#1F58A5');
      expect(resolveColor(a, a.style.getPropertyValue('-webkit-text-fill-color'))).toBe('#1F58A5');
    });
    expect(chips().length).toBeGreaterThan(0);
    chips().forEach((c) => expect(resolveColor(c, CHIP_COLOR)).toBe('#1F58A5'));
  });

  it('Flowtronex: editor links and cross-reference chips keep #00468B', async () => {
    await mount(FTX);
    const links = editorLinks();
    expect(links.length).toBeGreaterThan(0);
    links.forEach((a) => {
      expect(resolveColor(a, a.style.getPropertyValue('color'))).toBe('#00468B');
      expect(resolveColor(a, a.style.getPropertyValue('-webkit-text-fill-color'))).toBe('#00468B');
    });
    expect(chips().length).toBeGreaterThan(0);
    chips().forEach((c) => expect(resolveColor(c, CHIP_COLOR)).toBe('#00468B'));
  });
});
