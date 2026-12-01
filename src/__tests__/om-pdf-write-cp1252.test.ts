// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { PDFDocument, PDFName, PDFRawStream, PDFRef, decodePDFRawStream } from 'pdf-lib';
import { SYMBOL_FONT_URL, writeOmPdfBytes } from '@/lib/om-pdf-write';
import { formatRichText } from '@/lib/om-rich-text';
import { renderSafetyAlertHtml } from '@/lib/om-safety';
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { emptyCover, defaultRevisionRows } from '@/lib/om-front-matter';
import { emptySectionOverrides } from '@/lib/om-section-overrides';
import { getOmTemplate } from '@/lib/om-template';
import { initialOmFields, initialOmMedia } from '@/lib/om-defaults';

const FONT = new Uint8Array(readFileSync('public' + SYMBOL_FONT_URL));

async function write(html: string, loadSymbolFont: () => Promise<Uint8Array | null> = () => Promise.resolve(null), onSymbolsBlanked?: () => void) {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-10-19T12:00:00Z'));
  try {
    return await writeOmPdfBytes(html, 'T', { loadSymbolFont, onSymbolsBlanked });
  } finally {
    vi.useRealTimers();
  }
}

// WinAnsi 0x80-0x9F back to Unicode (Node's TextDecoder here treats windows-1252 as latin1).
const CP1252_HIGH: Record<number, string> = {
  0x80: '\u20ac', 0x82: '\u201a', 0x83: '\u0192', 0x84: '\u201e', 0x85: '\u2026', 0x86: '\u2020', 0x87: '\u2021', 0x88: '\u02c6',
  0x89: '\u2030', 0x8a: '\u0160', 0x8b: '\u2039', 0x8c: '\u0152', 0x8e: '\u017d', 0x91: '\u2018', 0x92: '\u2019', 0x93: '\u201c',
  0x94: '\u201d', 0x95: '\u2022', 0x96: '\u2013', 0x97: '\u2014', 0x98: '\u02dc', 0x99: '\u2122', 0x9a: '\u0161', 0x9b: '\u203a',
  0x9c: '\u0153', 0x9e: '\u017e', 0x9f: '\u0178',
};
const fromWinAnsi = (hex: string) => [...Buffer.from(hex, 'hex')].map((b) => CP1252_HIGH[b] ?? String.fromCharCode(b)).join('');

/** Each drawn string with its page and baseline, in order. */
async function drawn(bytes: Uint8Array) {
  const pdf = await PDFDocument.load(bytes);
  const out: { page: number; y: number; hex: string; text: string }[] = [];
  pdf.getPages().forEach((page, i) => {
    const contents = page.node.get(PDFName.of('Contents'));
    const refs = contents instanceof PDFRef ? [contents] : (pdf.context.lookup(contents) as unknown as { asArray(): PDFRef[] }).asArray();
    refs.forEach((r) => {
      const ops = Buffer.from(decodePDFRawStream(pdf.context.lookup(r) as PDFRawStream).decode()).toString('latin1');
      for (const m of ops.matchAll(/1 0 0 1 ([\d.-]+) ([\d.-]+) Tm\s*<([0-9A-Fa-f]*)> Tj/g)) {
        out.push({ page: i + 1, y: Number(m[2]), hex: m[3].toUpperCase(), text: fromWinAnsi(m[3]) });
      }
    });
  });
  return out;
}
const textOf = async (bytes: Uint8Array) => (await drawn(bytes)).map((d) => d.text).join(' ');

afterEach(() => vi.restoreAllMocks());

describe('backup PDF writer: cp1252 characters', () => {
  it('prints Latin-1 and the cp1252 extras as their WinAnsi codes instead of spaces', async () => {
    const all = '\u2022 \u00d7 \u00bc \u00b2 \u00e9 \u00f1 \u2013 \u2014 \u201c\u201d \u2018\u2019 \u2026 \u20ac \u2122 \u00c5';
    const [d] = await drawn(await write(`<p>${all}</p>`));
    expect(d.hex).toBe('95 D7 BC B2 E9 F1 96 97 9394 9192 85 80 99 C5'.replace(/ /g, '20'));
    expect(d.text).toBe(all);
  });

  it('prints every one of U+00A1-U+00FF and 0x80-0x9F (except the soft hyphen, which is dropped)', async () => {
    const latin = Array.from({ length: 0xff - 0xa1 + 1 }, (_, i) => String.fromCharCode(0xa1 + i)).filter((c) => c !== '\u00ad');
    const extras = Object.values(CP1252_HIGH);
    const text = await textOf(await write(`<p>${[...latin, ...extras].join(' ')} co\u00adop</p>`));
    expect(text).toBe([...latin, ...extras].join(' ') + ' coop');
  });

  it('composes an accent typed as letter + combining mark', async () => {
    expect(await textOf(await write('<p>cafe\u0301 n\u0303</p>'))).toBe('caf\u00e9 \u00f1');
  });

  it('prints vulgar fractions outside cp1252 as n/d, keeping a whole number apart', async () => {
    const text = await textOf(await write('<p>\u215b in, 1\u215b in, \u2154, 3\u215e, 1\u20448, \u00bd stays</p>'));
    expect(text).toBe('1/8 in, 1 1/8 in, 2/3, 3 7/8, 1/8, \u00bd stays');
  });

  it('prints every vulgar fraction outside cp1252 as its compatibility form n/d', async () => {
    const all = Array.from({ length: 0x215e - 0x2150 + 1 }, (_, i) => String.fromCharCode(0x2150 + i)).concat('\u2189');
    const text = await textOf(await write(`<p>${all.join(' ')}</p>`));
    expect(text).toBe(all.map((c) => c.normalize('NFKD').replace('\u2044', '/')).join(' '));
  });

  it('still prints characters outside cp1252 as spaces and the minus sign as a hyphen', async () => {
    expect(await textOf(await write('<p>a\u2264b \u03a9 5\u22123</p>'))).toBe('a b 5-3');
  });

  it('prints the characters in body text, a text box and an alert message', async () => {
    const chars = '\u2022 \u00d7 \u00bc \u00b2 \u00e9 \u00f1 \u2013 \u201c\u201d';
    const html =
      formatRichText(`Body ${chars} \u215b`) +
      `<div class="om-text-box">${formatRichText(`Box ${chars} \u215b`)}</div>` +
      renderSafetyAlertHtml({ id: 'a1', type: 'CAUTION', message: `Alert ${chars} \u215b` } as never);
    const text = await textOf(await write(html));
    ['Body', 'Box', 'Alert'].forEach((w) => expect(text).toContain(`${w} ${chars} 1/8`));
  });
});

type Ctx = Parameters<typeof buildOmDocumentHtml>[0]['ctx'];
function stockHtml(ctx: Ctx): string {
  const tpl = getOmTemplate(ctx.projectType, { wetTemplateId: ctx.wetTemplateId, psTemplateId: ctx.psTemplateId, documentNumber: ctx.documentNumber });
  return buildOmDocumentHtml({
    ctx,
    cover: emptyCover(),
    revisionRows: defaultRevisionRows(ctx),
    fields: initialOmFields(ctx as never),
    fixed: tpl.fixed,
    customSections: {},
    mediaMap: initialOmMedia(ctx.projectType, null, false, ctx.psTemplateId, ctx.wetTemplateId, ctx.docType, ctx.documentNumber),
    sectionOverrides: emptySectionOverrides(),
  });
}

describe('backup PDF writer: table of contents, alert labels and text boxes', () => {
  it('prints a space between a TOC number and its title', async () => {
    const html = stockHtml({ documentNumber: 'MCI-PS-9999998-OMM-REV0', projectType: 'PS', docType: 'OMM', psTemplateId: 'ps-go-by' } as Ctx);
    const lines = (await drawn(await write(html))).map((d) => d.text);
    expect(lines).toContain('1.0 Introduction');
    expect(lines).toContain('1.3.1 Safety Apparel');
    expect(lines.some((l) => /^\d+(\.\d+)+[A-Za-z]/.test(l))).toBe(false);
  });

  it('leaves a stable gap above a NOTICE label (no symbol) and a CAUTION label (PNG symbol + panel)', async () => {
    const labelOf = (type: string) => (type === 'NOTE' ? 'NOTICE' : type);
    const gap = async (type: string) => {
      const html = '<p>Before</p>' + renderSafetyAlertHtml({ id: 'a1', type, message: 'Message' } as never);
      const d = await drawn(await write(html));
      const before = d.find((x) => x.text === 'Before');
      const label = d.find((x) => x.text === labelOf(type));
      expect(before, 'Before').toBeTruthy();
      expect(label, labelOf(type)).toBeTruthy();
      return before!.y - label!.y;
    };
    // NOTICE has no symbol. CAUTION's symbol is parked beside the label (not stacked), so the
    // vertical gap shrinks vs the old 70pt stacked-PNG path.
    expect(await gap('NOTE')).toBe(24);
    expect(await gap('CAUTION')).toBe(20);
  });

  it('keeps an alert label on the page of its message', async () => {
    for (const type of ['NOTE', 'WARNING']) {
      const alert = renderSafetyAlertHtml({ id: 'a1', type, message: 'Message line' } as never);
      const labelText = type === 'NOTE' ? 'NOTICE' : type;
      for (let n = 40; n <= 60; n += 1) {
        const filler = Array.from({ length: n }, (_, i) => `<div class="om-indent">Filler ${i}</div>`).join('');
        const d = await drawn(await write(filler + alert));
        const label = d.find((x) => x.text === labelText)!;
        const msg = d.find((x) => x.text === 'Message line')!;
        expect({ type, n, page: label.page }).toEqual({ type, n, page: msg.page });
      }
    }
  });

  it('prints an unclassed div inside a text box instead of dropping it', async () => {
    const html = '<div class="om-text-box"><div>Pasted line one</div><div><b>Pasted</b> line two<br>after break</div></div>';
    const lines = (await drawn(await write(html))).map((d) => d.text);
    expect(lines).toEqual(['Pasted line one', 'Pasted line two', 'after break']);
  });
});

describe('backup PDF writer: symbols printed as spaces are reported', () => {
  const html = '<p>Flow \u2192 out</p>';

  it('calls onSymbolsBlanked when the symbol font is missing, fails to load, or fails to embed', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const missing = vi.fn();
    await write(html, () => Promise.resolve(null), missing);
    expect(missing).toHaveBeenCalledTimes(1);
    const failed = vi.fn();
    await write(html, () => Promise.reject(new Error('offline')), failed);
    expect(failed).toHaveBeenCalledTimes(1);
    const broken = vi.fn();
    await write(html, () => Promise.resolve(new Uint8Array([1, 2, 3])), broken);
    expect(broken).toHaveBeenCalledTimes(1);
  });

  it('does not call it when the symbols are drawn or there are none', async () => {
    const drawnFlag = vi.fn();
    await write(html, () => Promise.resolve(FONT), drawnFlag);
    const none = vi.fn();
    await write('<p>No symbols</p>', () => Promise.resolve(null), none);
    expect(drawnFlag).not.toHaveBeenCalled();
    expect(none).not.toHaveBeenCalled();
  });
});
