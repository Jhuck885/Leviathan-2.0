import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage, type PDFImage } from 'pdf-lib';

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

type Block =
  | { kind: 'h1' | 'h2' | 'h3' | 'p' | 'toc'; text: string }
  | { kind: 'img'; src: string };

function blocksFromHtml(html: string): Block[] {
  if (typeof DOMParser === 'undefined') {
    return [{ kind: 'p', text: winAnsi(html.replace(/<[^>]+>/g, ' ')) }];
  }
  const doc = new DOMParser().parseFromString(`<div id="root">${html}</div>`, 'text/html');
  const root = doc.getElementById('root') || doc.body;
  const out: Block[] = [];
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
      const t = winAnsi((el.textContent || '').replace(/\s+/g, ' ').trim());
      if (t) out.push({ kind: 'toc', text: t });
      return;
    }
    if (tag === 'h1' || el.classList?.contains('om-cover-banner')) {
      const t = winAnsi((el.textContent || '').replace(/\s+/g, ' ').trim());
      if (t) out.push({ kind: 'h1', text: t });
      return;
    }
    if (tag === 'h2' || el.classList?.contains('om-major-heading')) {
      const t = winAnsi((el.textContent || '').replace(/\s+/g, ' ').trim());
      if (t) out.push({ kind: 'h2', text: t });
      return;
    }
    if (tag === 'h3' || tag === 'h4' || el.classList?.contains('om-sub-heading')) {
      const t = winAnsi((el.textContent || '').replace(/\s+/g, ' ').trim());
      if (t) out.push({ kind: 'h3', text: t });
      return;
    }
    if (tag === 'p' || tag === 'li' || el.classList?.contains('om-cover-line')) {
      const t = winAnsi((el.textContent || '').replace(/\s+/g, ' ').trim());
      if (t) out.push({ kind: 'p', text: t });
      return;
    }
    if (tag === 'tr') {
      const cells = Array.from(el.querySelectorAll('th,td')).map((c) =>
        winAnsi((c.textContent || '').replace(/\s+/g, ' ').trim())
      );
      const row = cells.filter(Boolean).join('  |  ');
      if (row) out.push({ kind: 'p', text: row });
      return;
    }
    Array.from(el.children).forEach((child) => walk(child));
  };
  walk(root);
  return out;
}

function wrap(text: string, font: PDFFont, size: number, max: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = '';
  words.forEach((w) => {
    const next = cur ? `${cur} ${w}` : w;
    if (font.widthOfTextAtSize(next, size) <= max) cur = next;
    else {
      if (cur) lines.push(cur);
      cur = w;
    }
  });
  if (cur) lines.push(cur);
  return lines.length ? lines : [''];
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

  const drawLines = (lines: string[], used: PDFFont, size: number, gap: number) => {
    lines.forEach((line) => {
      if (y < MARGIN + size) newPage();
      page.drawText(line || ' ', {
        x: MARGIN,
        y: y - size,
        size,
        font: used,
        color: rgb(0.07, 0.07, 0.07),
      });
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
      drawLines(wrap(b.text, bold, TITLE_SIZE, maxW), bold, TITLE_SIZE, TITLE_SIZE + 6);
      y -= 6;
      continue;
    }
    if (b.kind === 'h2') {
      y -= 10;
      drawLines(wrap(b.text, bold, 12, maxW), bold, 12, 16);
      y -= 2;
      continue;
    }
    if (b.kind === 'h3') {
      y -= 6;
      drawLines(wrap(b.text, bold, 11, maxW), bold, 11, 15);
      continue;
    }
    drawLines(wrap(b.text, font, FONT_SIZE, maxW), font, FONT_SIZE, LINE);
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
