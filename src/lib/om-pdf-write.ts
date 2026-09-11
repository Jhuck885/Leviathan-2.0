import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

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

function blocksFromHtml(html: string): { kind: 'h1' | 'h2' | 'h3' | 'p' | 'toc'; text: string }[] {
  if (typeof DOMParser === 'undefined') return [{ kind: 'p', text: winAnsi(html.replace(/<[^>]+>/g, ' ')) }];
  const doc = new DOMParser().parseFromString(`<div id="root">${html}</div>`, 'text/html');
  const root = doc.getElementById('root') || doc.body;
  const out: { kind: 'h1' | 'h2' | 'h3' | 'p' | 'toc'; text: string }[] = [];
  const walk = (el: Element) => {
    const tag = el.tagName.toLowerCase();
    if (tag === 'script' || tag === 'style') return;
    if (el.classList?.contains('om-page-header')) return;
    if (el.classList?.contains('om-acrobat-hint')) return;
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

function wrap(text: string, font: { widthOfTextAtSize: (t: string, s: number) => number }, size: number, max: number): string[] {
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

export async function writeOmPdfBytes(htmlBody: string, title: string): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(winAnsi(title || 'O&M'));
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const blocks = blocksFromHtml(htmlBody);
  const maxW = PAGE_W - MARGIN * 2;

  let page = pdf.addPage([PAGE_W, PAGE_H]);
  let y = PAGE_H - MARGIN;

  const newPage = () => {
    page = pdf.addPage([PAGE_W, PAGE_H]);
    y = PAGE_H - MARGIN;
  };

  const drawLines = (lines: string[], used: typeof font, size: number, gap: number) => {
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

  blocks.forEach((b) => {
    if (b.kind === 'h1') {
      y -= 8;
      drawLines(wrap(b.text, bold, TITLE_SIZE, maxW), bold, TITLE_SIZE, TITLE_SIZE + 6);
      y -= 6;
      return;
    }
    if (b.kind === 'h2') {
      y -= 10;
      drawLines(wrap(b.text, bold, 12, maxW), bold, 12, 16);
      y -= 2;
      return;
    }
    if (b.kind === 'h3') {
      y -= 6;
      drawLines(wrap(b.text, bold, 11, maxW), bold, 11, 15);
      return;
    }
    drawLines(wrap(b.text, font, FONT_SIZE, maxW), font, FONT_SIZE, LINE);
    if (b.kind === 'p') y -= 4;
  });

  if (pdf.getPageCount() === 0) {
    const p = pdf.addPage([PAGE_W, PAGE_H]);
    p.drawText('Empty document', { x: MARGIN, y: PAGE_H - MARGIN, size: 12, font });
  }
  return pdf.save();
}

export function downloadPdfBytes(bytes: Uint8Array, filename: string): void {
  const blob = new Blob([bytes], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.pdf') ? filename : `${filename}.pdf`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
