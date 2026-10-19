import { PDFDocument, PDFString, StandardFonts, rgb, type PDFFont, type PDFPage, type PDFImage } from 'pdf-lib';
import { safeLinkHref } from './om-rich-text';

const PAGE_W = 612;
const PAGE_H = 792;
const MARGIN = 54;
const LINE = 13;
const FONT_SIZE = 10;
const TITLE_SIZE = 14;

function winAnsi(s: string): string {
  return String(s || '')
    .replace(/[\u2013\u2014\u2212]/g, '-')
    .replace(/[\u00a0\u202f]/g, ' ')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/\u2026/g, '...')
    .replace(/[^\t\n\r\x20-\x7e]/g, ' ');
}

type Word = { text: string; href: string | null };

type Block =
  | { kind: 'h1' | 'h2' | 'h3' | 'p' | 'toc'; text: string; words: Word[] }
  | { kind: 'img'; src: string };

function splitWords(chars: { c: string; href: string | null }[]): Word[] {
  const words: Word[] = [];
  let cur: Word | null = null;
  chars.forEach(({ c, href }) => {
    if (/\s/.test(c)) {
      cur = null;
      return;
    }
    if (!cur) {
      cur = { text: '', href: null };
      words.push(cur);
    }
    cur.text += c;
    if (href && !cur.href) cur.href = href;
  });
  return words;
}

function plainWords(text: string): Word[] {
  return splitWords([...text].map((c) => ({ c, href: null })));
}

function wordsOf(el: Element): Word[] {
  const chars: { c: string; href: string | null }[] = [];
  const doc = el.ownerDocument;
  const walker = doc.createTreeWalker(el, 4);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const a = node.parentElement?.closest('a');
    const href = a ? safeLinkHref(a.getAttribute('href') || '') : null;
    for (const c of winAnsi(node.nodeValue || '')) chars.push({ c, href });
  }
  return splitWords(chars);
}

function textBlock(kind: 'h1' | 'h2' | 'h3' | 'p' | 'toc', words: Word[]): Block | null {
  if (!words.length) return null;
  return { kind, text: words.map((w) => w.text).join(' '), words };
}

function blocksFromHtml(html: string): Block[] {
  if (typeof DOMParser === 'undefined') {
    const text = winAnsi(html.replace(/<[^>]+>/g, ' '));
    return [{ kind: 'p', text, words: plainWords(text) }];
  }
  const doc = new DOMParser().parseFromString(`<div id="root">${html}</div>`, 'text/html');
  const root = doc.getElementById('root') || doc.body;
  const out: Block[] = [];
  const push = (b: Block | null) => {
    if (b) out.push(b);
  };
  const walk = (el: Element) => {
    const tag = el.tagName.toLowerCase();
    if (tag === 'script' || tag === 'style') return;
    if (el.classList?.contains('om-page-header')) return;
    if (tag === 'img') {
      const src = el.getAttribute('src') || '';
      if (src) out.push({ kind: 'img', src });
      return;
    }
    if (el.classList?.contains('toc-line') || el.classList?.contains('om-attach-line')) {
      push(textBlock('toc', wordsOf(el)));
      return;
    }
    if (tag === 'h1' || el.classList?.contains('om-cover-banner')) {
      push(textBlock('h1', wordsOf(el)));
      return;
    }
    if (tag === 'h2' || el.classList?.contains('om-major-heading')) {
      push(textBlock('h2', wordsOf(el)));
      return;
    }
    if (tag === 'h3' || tag === 'h4' || el.classList?.contains('om-sub-heading')) {
      push(textBlock('h3', wordsOf(el)));
      return;
    }
    if (tag === 'p' || tag === 'li' || el.classList?.contains('om-cover-line')) {
      push(textBlock('p', wordsOf(el)));
      return;
    }
    if (tag === 'tr') {
      const words: Word[] = [];
      Array.from(el.querySelectorAll('th,td'))
        .map((c) => wordsOf(c))
        .filter((w) => w.length)
        .forEach((cell, i) => {
          if (i) words.push({ text: '|', href: null });
          words.push(...cell);
        });
      push(textBlock('p', words));
      return;
    }
    Array.from(el.children).forEach((child) => walk(child));
  };
  walk(root);
  return out;
}

function wrap(words: Word[], font: PDFFont, size: number, max: number): Word[][] {
  const lines: Word[][] = [];
  let cur: Word[] = [];
  let curText = '';
  words.forEach((w) => {
    const next = curText ? `${curText} ${w.text}` : w.text;
    if (font.widthOfTextAtSize(next, size) <= max) {
      cur.push(w);
      curText = next;
    } else {
      if (cur.length) lines.push(cur);
      cur = [w];
      curText = w.text;
    }
  });
  if (cur.length) lines.push(cur);
  return lines.length ? lines : [[]];
}

function pdfUri(href: string): string {
  let uri = href;
  try {
    uri = new URL(href).href;
  } catch {
    uri = href;
  }
  return uri.replace(/[\\()]/g, (c) => '\\' + c);
}

async function embedSrc(pdf: PDFDocument, src: string): Promise<PDFImage | null> {
  try {
    if (src.startsWith('data:image/png')) {
      const raw = src.split(',')[1] || '';
      const bytes = Uint8Array.from(atob(raw), (c) => c.charCodeAt(0));
      return pdf.embedPng(bytes);
    }
    if (src.startsWith('data:image/jpeg') || src.startsWith('data:image/jpg')) {
      const raw = src.split(',')[1] || '';
      const bytes = Uint8Array.from(atob(raw), (c) => c.charCodeAt(0));
      return pdf.embedJpg(bytes);
    }
    if (src.startsWith('http') || src.startsWith('/')) {
      const res = await fetch(src);
      if (!res.ok) return null;
      const buf = new Uint8Array(await res.arrayBuffer());
      const ct = (res.headers.get('content-type') || '').toLowerCase();
      if (ct.includes('png') || src.toLowerCase().includes('.png')) return pdf.embedPng(buf);
      return pdf.embedJpg(buf);
    }
  } catch {
    return null;
  }
  return null;
}

export async function writeOmPdfBytes(htmlBody: string, title: string): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(winAnsi(title || 'O&M'));
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const blocks = blocksFromHtml(htmlBody);
  const maxW = PAGE_W - MARGIN * 2;

  let page: PDFPage = pdf.addPage([PAGE_W, PAGE_H]);
  let y = PAGE_H - MARGIN;

  const newPage = () => {
    page = pdf.addPage([PAGE_W, PAGE_H]);
    y = PAGE_H - MARGIN;
  };

  const linkWords = (line: Word[], used: PDFFont, size: number, baseline: number) => {
    let i = 0;
    while (i < line.length) {
      const href = line[i].href;
      if (!href) {
        i += 1;
        continue;
      }
      let j = i;
      while (j + 1 < line.length && line[j + 1].href === href) j += 1;
      const before = line.slice(0, i).map((w) => w.text).join(' ');
      const x = MARGIN + (i ? used.widthOfTextAtSize(before + ' ', size) : 0);
      const width = used.widthOfTextAtSize(line.slice(i, j + 1).map((w) => w.text).join(' '), size);
      const annot = pdf.context.obj({
        Type: 'Annot',
        Subtype: 'Link',
        Rect: [x, baseline - size * 0.25, x + width, baseline + size * 0.95],
        Border: [0, 0, 0],
        A: { Type: 'Action', S: 'URI', URI: PDFString.of(pdfUri(href)) },
      });
      page.node.addAnnot(pdf.context.register(annot));
      i = j + 1;
    }
  };

  const drawLines = (lines: Word[][], used: PDFFont, size: number, gap: number) => {
    lines.forEach((line) => {
      if (y < MARGIN + size) newPage();
      const text = line.map((w) => w.text).join(' ');
      page.drawText(text || ' ', {
        x: MARGIN,
        y: y - size,
        size,
        font: used,
        color: rgb(0.07, 0.07, 0.07),
      });
      linkWords(line, used, size, y - size);
      y -= gap;
    });
  };

  for (const b of blocks) {
    if (b.kind === 'img') {
      const img = await embedSrc(pdf, b.src);
      if (!img) continue;
      const maxH = 280;
      const scale = Math.min(maxW / img.width, maxH / img.height, 1);
      const w = img.width * scale;
      const h = img.height * scale;
      if (y - h < MARGIN) newPage();
      page.drawImage(img, { x: MARGIN + (maxW - w) / 2, y: y - h, width: w, height: h });
      y -= h + 10;
      continue;
    }
    if (b.kind === 'h1') {
      y -= 8;
      drawLines(wrap(b.words, bold, TITLE_SIZE, maxW), bold, TITLE_SIZE, TITLE_SIZE + 6);
      y -= 6;
      continue;
    }
    if (b.kind === 'h2') {
      y -= 10;
      drawLines(wrap(b.words, bold, 12, maxW), bold, 12, 16);
      y -= 2;
      continue;
    }
    if (b.kind === 'h3') {
      y -= 6;
      drawLines(wrap(b.words, bold, 11, maxW), bold, 11, 15);
      continue;
    }
    drawLines(wrap(b.words, font, FONT_SIZE, maxW), font, FONT_SIZE, LINE);
    if (b.kind === 'p') y -= 4;
  }

  return pdf.save();
}

export function downloadPdfBytes(bytes: Uint8Array, filename: string): void {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy.buffer], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.pdf') ? filename : `${filename}.pdf`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
