/**
 * @vitest-environment node
 */
import { describe, expect, it } from 'vitest';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { injectSecMarkers, stripSecMarkersFromHtml } from '@/lib/om-chromium-pdf';
import { pdfTextByPage } from '@/lib/om-pdf-sec-starts';
import { publishAttachBook } from '@/lib/om-publish-attach-server';

describe('stripSecMarkersFromHtml', () => {
  it('removes marker spans and bare tokens', () => {
    const marked = injectSecMarkers('<h2 data-sec="6">6.0 Pumps</h2><p>Body</p>');
    expect(marked).toMatch(/\[\[OMSEC:6\]\]/);
    const clean = stripSecMarkersFromHtml(marked);
    expect(clean).not.toMatch(/OMSEC/);
    expect(clean).toContain('data-sec="6"');
    expect(clean).toContain('6.0 Pumps');
  });
});

describe('publishAttachBook strips OMSEC from deliverable', () => {
  it('published PDF text layer has 0 OMSEC', async () => {
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const p = doc.addPage([612, 792]);
    p.drawText('PACK-ONE', { x: 72, y: 720, size: 18, font, color: rgb(0, 0, 0) });
    const packBytes = await doc.save();

    const htmlBody =
      `<h2 data-sec="1">1.0 Introduction</h2><p>Intro body.</p>` +
      `<div style="page-break-before:always"></div>` +
      `<h2 data-sec="2">2.0 Installation</h2><p>Install body.</p>`;

    const result = await publishAttachBook({
      title: 'MCI-FB-9999997-OMSEC-STRIP-OMM-REV0.1',
      printCss: '@page{size:letter;margin:0.6in} body{font-size:12pt}',
      htmlBody,
      packs: [
        {
          id: 'p1',
          fileName: 'S1-A.pdf',
          sectionKey: 's1',
          sectionNum: '1',
          pathname: 'om-pdfs/test-s1.pdf',
          pageCount: 1,
        },
      ],
      bytesByPdfId: { p1: packBytes },
      returnBytes: true,
    });
    expect(result.ok).toBe(true);
    if (!result.ok || !result.pdfBytes) {
      throw new Error(result.ok ? 'no bytes' : result.errors.join('; '));
    }
    const pages = await pdfTextByPage(result.pdfBytes);
    const joined = pages.join('\n');
    expect(joined).not.toMatch(/\[\[OMSEC:/);
    expect((joined.match(/OMSEC/g) || []).length).toBe(0);
    expect(joined).toMatch(/1\.0/);
    expect(joined).toMatch(/PACK-ONE/);
  }, 180_000);
});
