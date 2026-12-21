// Real glyphs: symbols typed in a book reach the printed HTML unchanged and are drawn in the text PDF
// (no blank, no tofu), in every builder and book type. Node environment: pdf.js reads the PDF back.
import { describe, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { SYMBOL_FONT_URL, writeOmPdfBytes } from '@/lib/om-pdf-write';
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { RULE_CASES, RULE_KEYS, ruleBook } from '../fixtures/rule-books';
import { atRevisionDate } from '../fixtures/revision-date';
import { ruleIt } from './rule-it';

const FONT = new Uint8Array(readFileSync('public' + SYMBOL_FONT_URL));
/** Symbols the text PDF already draws (WinAnsi or the bundled symbol font). */
const SUPPORTED = ['\u0394', '\u00D8', '\u00B0', '\u00B1', '\u00B5'];
/** Symbols with an approved but not yet built fix in the text PDF. */
const PENDING = ['\u2265', '\u2264', '\u03A9'];
const line = (chars: string[]) => chars.map((c) => `X${c}X`).join(' ');

async function pdfText(bytes: Uint8Array): Promise<string> {
  const pdf = await getDocument({ data: bytes, useWorkerFetch: false, isEvalSupported: false, disableFontFace: true }).promise;
  let out = '';
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const tc = await page.getTextContent();
    out += tc.items.map((it) => ('str' in it ? it.str : '')).join('') + '\n';
  }
  await pdf.destroy();
  // pdf.js reads the micro sign back as Greek mu (same glyph); compare compatibility forms.
  return out.normalize('NFKC');
}

const ALL = [...SUPPORTED, ...PENDING];
const html = new Map<string, Promise<string>>();
const pdf = new Map<string, Promise<string>>();

/** Each book's print HTML with every symbol typed, built once. */
function htmlOf(key: string): Promise<string> {
  if (!html.has(key))
    html.set(
      key,
      ruleBook(key).then((book) => {
        const id = Object.keys(book.fields).find((k) => /^s\d/.test(k)) || 's1';
        return atRevisionDate(() => buildOmDocumentHtml({ ...book, fields: { ...book.fields, [id]: line(ALL) } }));
      })
    );
  return html.get(key) as Promise<string>;
}

/** The same book's text PDF, read back, written once and shared by both PDF checks. */
function pdfOf(key: string): Promise<string> {
  if (!pdf.has(key))
    pdf.set(key, htmlOf(key).then(async (h) => pdfText(await writeOmPdfBytes(h, 'Glyphs', { loadSymbolFont: () => Promise.resolve(FONT) }))));
  return pdf.get(key) as Promise<string>;
}

describe('R9 real glyphs in print and in the text PDF', () => {
  for (const key of RULE_KEYS) {
    const name = `${key} (${RULE_CASES[key].builder} / ${RULE_CASES[key].template})`;
    ruleIt('R9-html', key, `${name}: the printed HTML keeps every symbol`, async () => {
      const h = await htmlOf(key);
      for (const c of ALL) expect(h).toContain(`X${c}X`);
    });
    ruleIt('R9-pdf', key, `${name}: the text PDF draws ${SUPPORTED.join(' ')}`, async () => {
      const t = await pdfOf(key);
      for (const c of SUPPORTED) expect(t).toContain(`X${c}X`.normalize('NFKC'));
    }, 240_000);
    ruleIt('R9-pdf-pending', key, `${name}: the text PDF draws ${PENDING.join(' ')}`, async ({ verdict }) => {
      const t = await pdfOf(key);
      expect(t).toContain(line(SUPPORTED.slice(0, 1)).normalize('NFKC'));
      verdict(PENDING.filter((c) => !t.includes(`X${c}X`.normalize('NFKC'))), []);
    }, 240_000);
  }
});
