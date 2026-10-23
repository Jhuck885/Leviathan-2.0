// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { PDFDocument, PDFName, PDFRawStream, PDFRef, decodePDFRawStream } from 'pdf-lib';
import { renderSectionTableHtml } from '@/lib/om-preview-media';
import { writeOmPdfBytes } from '@/lib/om-pdf-write';
import type { SectionTable } from '@/lib/om-media';

const table = (cell: string): SectionTable => ({
  id: 'tP',
  title: 'Table P',
  headers: ['Item', 'Value'],
  colWidths: [50, 50],
  rows: [[cell, 'plain']],
  rowKinds: ['data'],
  variant: 'grid',
});
const cellOf = (html: string) => {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  return doc.querySelector('tbody td')!.innerHTML;
};

describe('in-cell formatting prints', () => {
  it('bold, italic, underline and colour each print in the cell (print HTML)', () => {
    const td = cellOf(renderSectionTableHtml(table('{b}Bold{/b} {i}Italic{/i} {u}Under{/u} {color:#1F58A5}Blue{/color}'), '#1F58A5'));
    expect(td).toContain('<strong class="om-b" style="font-weight:700">Bold</strong>');
    expect(td).toContain('<em class="om-i" style="font-style:italic">Italic</em>');
    expect(td).toContain('<u class="om-u" style="text-decoration:underline;text-underline-offset:2px">Under</u>');
    expect(td).toContain('<span class="om-color" data-color="#1F58A5" style="color:#1F58A5 !important;');
    expect(td).toContain('<font color="#1F58A5">Blue</font>');
    expect(td).not.toContain('{b}');
  });

  it('a partly bold, coloured cell prints its words without marks in the text PDF', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-10-19T12:00:00Z'));
    try {
      const html = renderSectionTableHtml(table('Flow {b}rate{/b} {color:#8B1A2B}max{/color}'), '#1F58A5');
      const bytes = await writeOmPdfBytes(html, 'T', { loadSymbolFont: () => Promise.resolve(null) });
      const pdf = await PDFDocument.load(bytes);
      const parts: string[] = [];
      pdf.getPages().forEach((page) => {
        const c = page.node.get(PDFName.of('Contents'));
        const refs = c instanceof PDFRef ? [c] : (pdf.context.lookup(c) as unknown as { asArray(): PDFRef[] }).asArray();
        refs.forEach((r) => {
          const ops = Buffer.from(decodePDFRawStream(pdf.context.lookup(r) as PDFRawStream).decode()).toString('latin1');
          for (const m of ops.matchAll(/<([0-9A-Fa-f]*)> Tj/g)) parts.push(Buffer.from(m[1], 'hex').toString('latin1'));
        });
      });
      const text = parts.join(' ').replace(/\s+/g, ' ');
      expect(text).toContain('Flow');
      expect(text).toContain('rate');
      expect(text).toContain('max');
      expect(text).not.toMatch(/\{\/?(b|color)/);
    } finally {
      vi.useRealTimers();
    }
  });
});
