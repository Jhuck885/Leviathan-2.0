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

async function bookWith(key: string, chars: string[]) {
  const book = await ruleBook(key);
  const id = Object.keys(book.fields).find((k) => /^s\d/.test(k)) || 's1';
  const html = atRevisionDate(() => buildOmDocumentHtml({ ...book, fields: { ...book.fields, [id]: line(chars) } }));
  return html;
}

describe('R9 real glyphs in print and in the text PDF', () => {
  for (const key of RULE_KEYS) {
    const name = `${key} (${RULE_CASES[key].builder} / ${RULE_CASES[key].template})`;
    ruleIt('R9-html', key, `${name}: the printed HTML keeps every symbol`, async () => {
      const html = await bookWith(key, [...SUPPORTED, ...PENDING]);
      for (const c of [...SUPPORTED, ...PENDING]) expect(html).toContain(`X${c}X`);
    });
    ruleIt('R9-pdf', key, `${name}: the text PDF draws ${SUPPORTED.join(' ')}`, async () => {
      const html = await bookWith(key, SUPPORTED);
      const t = await pdfText(await writeOmPdfBytes(html, 'Glyphs', { loadSymbolFont: () => Promise.resolve(FONT) }));
      for (const c of SUPPORTED) expect(t).toContain(`X${c}X`.normalize('NFKC'));
    }, 240_000);
    ruleIt('R9-pdf-pending', key, `${name}: the text PDF draws ${PENDING.join(' ')}`, async () => {
      const html = await bookWith(key, PENDING);
      const t = await pdfText(await writeOmPdfBytes(html, 'Glyphs', { loadSymbolFont: () => Promise.resolve(FONT) }));
      for (const c of PENDING) expect(t).toContain(`X${c}X`.normalize('NFKC'));
    }, 240_000);
  }
});
