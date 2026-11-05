/**
 * @vitest-environment node
 */
import { describe, expect, it } from 'vitest';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import {
  injectSecMarkers,
  stripSecMarkersFromHtml,
  newOmsecPublishNonce,
  isOmsecNonceMarkerToken,
  stripOmsecNonceFromPageText,
  markedCleanLayoutDiffs,
} from '@/lib/om-chromium-pdf';
import { pdfTextByPage } from '@/lib/om-pdf-sec-starts';
import { publishAttachBook } from '@/lib/om-publish-attach-server';
import { assertPublishedPdfPageMap, sectionAnchorPage, omsecPage } from '@/lib/om-publish-page-map';

describe('stripSecMarkersFromHtml', () => {
  it('removes only this publish nonce spans; keeps bare [[OMSEC:n]] user text', () => {
    const nonce = newOmsecPublishNonce();
    const other = newOmsecPublishNonce();
    const marked = injectSecMarkers('<h2 data-sec="6">6.0 Pumps</h2><p>Body</p>', nonce);
    expect(marked).toMatch(new RegExp(`\\[\\[OMSEC:${nonce}:6\\]\\]`));
    expect(marked).not.toMatch(/\[\[OMSEC:6\]\]/);
    const withUser = marked + '<p>USERTXT [[OMSEC:9]] ENDTXT</p>';
    const clean = stripSecMarkersFromHtml(withUser, nonce);
    expect(clean).not.toMatch(new RegExp(`OMSEC:${nonce}`));
    expect(clean).toContain('USERTXT [[OMSEC:9]] ENDTXT');
    expect(clean).toContain('data-sec="6"');
    expect(clean).toContain('6.0 Pumps');
    // A different publish's nonce token is not stripped by this nonce.
    const foreign = `[[OMSEC:${other}:3]]`;
    expect(stripSecMarkersFromHtml(`<p>${foreign}</p>`, nonce)).toContain(foreign);
  });

  it('isOmsecNonceMarkerToken distinguishes bare vs nonce', () => {
    const nonce = 'AbCdEfGhIjKl';
    expect(isOmsecNonceMarkerToken('USERTXT [[OMSEC:9]] ENDTXT')).toBe(false);
    expect(isOmsecNonceMarkerToken(`x [[OMSEC:${nonce}:6]] y`, nonce)).toBe(true);
    expect(isOmsecNonceMarkerToken(`x [[OMSEC:${nonce}:6]] y`)).toBe(true);
  });
});

describe('publishAttachBook strips nonce OMSEC from deliverable', () => {
  it('published PDF text layer has 0 nonce-scoped OMSEC', async () => {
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
    expect(joined).not.toMatch(/\[\[OMSEC:[A-Za-z0-9_-]+:/);
    expect(joined).toMatch(/1\.0/);
    expect(joined).toMatch(/PACK-ONE/);
  }, 180_000);
});

/**
 * Fail-first M2: typed/pasted bare marker text in a body section must print
 * verbatim and must not affect pack placement, TOC, or Index.
 */
describe('M2 bare [[OMSEC:n]] user text is not a real marker', () => {
  it('types USERTXT [[OMSEC:9]] ENDTXT into §3; text survives; pack stays after its section; TOC/Index digits right', async () => {
    async function labeledPdf(label: string, pages = 1): Promise<Uint8Array> {
      const doc = await PDFDocument.create();
      const font = await doc.embedFont(StandardFonts.Helvetica);
      for (let i = 0; i < pages; i++) {
        const p = doc.addPage([612, 792]);
        p.drawText(label, { x: 72, y: 720, size: 18, font, color: rgb(0, 0, 0) });
        p.drawText(`pack-page-${i + 1}`, { x: 72, y: 690, size: 12, font });
      }
      return doc.save();
    }

    const pack9 = await labeledPdf('PACK9-BODY-UNIQUE', 1);

    const htmlBody =
      `<div class="om-toc">` +
      `<div class="toc-line" data-toc-sec="1"><span class="toc-title">1.0 Introduction</span><span class="toc-page">1</span></div>` +
      `<div class="toc-line" data-toc-sec="3"><span class="toc-title">3.0 Description</span><span class="toc-page">1</span></div>` +
      `<div class="toc-line" data-toc-sec="9"><span class="toc-title">9.0 Datasheets</span><span class="toc-page">1</span></div>` +
      `<div class="toc-line" data-toc-sec="11"><span class="toc-title">11.0 APPENDIX</span><span class="toc-page">1</span></div>` +
      `</div>` +
      `<div class="om-attach-index">` +
      `<div class="om-attach-line" data-pdf-id="p9"><span class="om-attach-name">Pack Sec9 File</span><span class="om-attach-page">X</span></div>` +
      `</div>` +
      `<div style="page-break-before:always"></div>` +
      `<h2 data-sec="1">1.0 Introduction</h2><p>Intro body.</p>` +
      `<div style="page-break-before:always"></div>` +
      `<h2 data-sec="3">3.0 Description</h2>` +
      `<p>USERTXT [[OMSEC:9]] ENDTXT</p>` +
      `<div style="page-break-before:always"></div>` +
      `<h2 data-sec="9">9.0 Datasheets</h2><p>Datasheets body.</p>` +
      `<div class="om-pdf-pack-note"><p>pack note 9</p></div>` +
      `<div style="page-break-before:always"></div>` +
      `<h2 data-sec="11">11.0 APPENDIX</h2><p>Appendix body.</p>`;

    const result = await publishAttachBook({
      title: 'MCI-FB-9999997-OMSEC-USERTEXT-OMM-REV0.1',
      printCss:
        '@page{size:letter;margin:0.6in} body{font-size:12pt} .toc-line,.om-attach-line{display:flex;gap:8px}',
      htmlBody,
      packs: [
        {
          id: 'p9',
          fileName: 'Pack-Sec9.pdf',
          sectionKey: 's9',
          sectionNum: '9',
          pathname: 'om-pdfs/test-p9.pdf',
          pageCount: 1,
        },
      ],
      bytesByPdfId: { p9: pack9 },
      returnBytes: true,
    });

    expect(result.ok).toBe(true);
    if (!result.ok || !result.pdfBytes) {
      throw new Error(result.ok ? 'no bytes' : result.errors.join('; '));
    }

    const pages = await pdfTextByPage(result.pdfBytes);
    const joined = pages.join('\n');

    // Typed marker text survives in the PDF text layer.
    expect(joined).toMatch(/USERTXT\s*\[\[OMSEC:9\]\]\s*ENDTXT/);
    // No nonce-scoped markers leaked.
    expect(joined).not.toMatch(/\[\[OMSEC:[A-Za-z0-9_-]+:/);

    const issues = await assertPublishedPdfPageMap(result.pdfBytes, {
      forbidText: ['Logo'],
      toc: [
        { label: '1.0 Introduction', sectionKey: '1' },
        { label: '3.0 Description', sectionKey: '3' },
        { label: '9.0 Datasheets', sectionKey: '9' },
        { label: '11.0 APPENDIX', sectionKey: '11' },
      ],
      attachments: [
        {
          firstPageNeedle: 'PACK9-BODY-UNIQUE',
          sectionKey: '9',
          nextSectionKey: '11',
          indexLabel: 'Pack Sec9 File',
          sectionLabel: '9.0 Datasheets',
          nextSectionLabel: '11.0 APPENDIX',
        },
      ],
    });
    expect(issues, JSON.stringify(issues, null, 2)).toEqual([]);

    // Attachment must not sit inside §3 (after the typed "[[OMSEC:9]]").
    const userPage = pages.findIndex((t) => /USERTXT/.test(t) && /\[\[OMSEC:9\]\]/.test(t));
    const packPage = pages.findIndex((t) => /PACK9-BODY-UNIQUE/.test(t));
    const sec9Page = pages.findIndex((t) => /9\.0\s+Datasheets/.test(t) && !/toc/i.test(t));
    expect(userPage).toBeGreaterThanOrEqual(0);
    expect(packPage).toBeGreaterThanOrEqual(0);
    // Pack follows the real §9 heading, not the typed marker in §3.
    expect(packPage).toBeGreaterThan(userPage);
    expect(packPage).toBeGreaterThan(sec9Page >= 0 ? sec9Page : userPage);
  }, 300_000);
});

describe('M3 clean-pass ignores wrong-nonce markers', () => {
  it('omsecPage without nonce never matches nonce-shaped user text', () => {
    const pages = [
      'TOC 1.0 3.0 9.0',
      'Section 3.0 Description [[OMSEC:AAAAAAAAAAAAAAAA:9]] [[OMSEC:x:9]]',
      'Section 9.0 Datasheets real heading',
    ];
    expect(omsecPage(pages, '9')).toBe(-1);
    expect(omsecPage(pages, '9', 'AAAAAAAAAAAAAAAA')).toBe(2);
    // Clean-side heading find: Section 9.0 wins; wrong-nonce on p2 is ignored.
    expect(sectionAnchorPage(pages, '9', undefined, { afterPage: 1 })).toBe(3);
  });

  it('publishes with wrong-nonce markers + see 9.0 xref; text survives; placement/TOC/Index right', async () => {
    async function labeledPdf(label: string, pages = 1): Promise<Uint8Array> {
      const doc = await PDFDocument.create();
      const font = await doc.embedFont(StandardFonts.Helvetica);
      for (let i = 0; i < pages; i++) {
        const p = doc.addPage([612, 792]);
        p.drawText(label, { x: 72, y: 720, size: 18, font, color: rgb(0, 0, 0) });
        p.drawText(`pack-page-${i + 1}`, { x: 72, y: 690, size: 12, font });
      }
      return doc.save();
    }

    const pack9 = await labeledPdf('PACK9-BODY-UNIQUE', 1);

    const htmlBody =
      `<div class="om-toc">` +
      `<div class="toc-line" data-toc-sec="1"><span class="toc-title">1.0 Introduction</span><span class="toc-page">1</span></div>` +
      `<div class="toc-line" data-toc-sec="3"><span class="toc-title">3.0 Description</span><span class="toc-page">1</span></div>` +
      `<div class="toc-line" data-toc-sec="9"><span class="toc-title">9.0 Datasheets</span><span class="toc-page">1</span></div>` +
      `<div class="toc-line" data-toc-sec="11"><span class="toc-title">11.0 APPENDIX</span><span class="toc-page">1</span></div>` +
      `</div>` +
      `<div class="om-attach-index">` +
      `<div class="om-attach-line" data-pdf-id="p9"><span class="om-attach-name">Pack Sec9 File</span><span class="om-attach-page">X</span></div>` +
      `</div>` +
      `<div style="page-break-before:always"></div>` +
      `<h2 data-sec="1" class="om-major-heading">Section 1.0 Introduction</h2><p>Intro body.</p>` +
      `<div style="page-break-before:always"></div>` +
      `<h2 data-sec="3" class="om-major-heading">Section 3.0 Description</h2>` +
      `<p>WRONGNONCE [[OMSEC:AAAAAAAAAAAAAAAA:9]] AND [[OMSEC:x:9]] ENDWRONG</p>` +
      `<div style="page-break-before:always"></div>` +
      `<h2 data-sec="9" class="om-major-heading">Section 9.0 Datasheets</h2><p>Datasheets body.</p>` +
      `<div class="om-pdf-pack-note"><p>pack note 9</p></div>` +
      `<div style="page-break-before:always"></div>` +
      `<h2 data-sec="11" class="om-major-heading">Section 11.0 APPENDIX</h2>` +
      `<p>For pump curves see 9.0 Datasheets in the prior section.</p>`;

    const result = await publishAttachBook({
      title: 'MCI-FB-9999997-OMSEC-WRONGNONCE-OMM-REV0.1',
      printCss:
        '@page{size:letter;margin:0.6in} body{font-size:12pt} .toc-line,.om-attach-line{display:flex;gap:8px}',
      htmlBody,
      packs: [
        {
          id: 'p9',
          fileName: 'Pack-Sec9.pdf',
          sectionKey: 's9',
          sectionNum: '9',
          pathname: 'om-pdfs/test-p9.pdf',
          pageCount: 1,
        },
      ],
      bytesByPdfId: { p9: pack9 },
      returnBytes: true,
    });

    expect(result.ok, JSON.stringify(result)).toBe(true);
    if (!result.ok || !result.pdfBytes) {
      throw new Error(result.ok ? 'no bytes' : result.errors.join('; '));
    }

    const pages = await pdfTextByPage(result.pdfBytes);
    const joined = pages.join('\n');

    expect(joined).toMatch(/WRONGNONCE\s*\[\[OMSEC:AAAAAAAAAAAAAAAA:9\]\]/);
    expect(joined).toMatch(/\[\[OMSEC:x:9\]\]/);
    expect(joined).toMatch(/see\s*9\.0/);

    const issues = await assertPublishedPdfPageMap(result.pdfBytes, {
      forbidText: ['Logo'],
      requireOmsecStripped: false, // wrong-nonce user text is intentional
      toc: [
        { label: '1.0 Introduction', sectionKey: '1' },
        { label: '3.0 Description', sectionKey: '3' },
        { label: '9.0 Datasheets', sectionKey: '9' },
        { label: '11.0 APPENDIX', sectionKey: '11' },
      ],
      attachments: [
        {
          firstPageNeedle: 'PACK9-BODY-UNIQUE',
          sectionKey: '9',
          nextSectionKey: '11',
          indexLabel: 'Pack Sec9 File',
          sectionLabel: '9.0 Datasheets',
          nextSectionLabel: '11.0 APPENDIX',
        },
      ],
    });
    expect(issues, JSON.stringify(issues, null, 2)).toEqual([]);

    const wrongPage = pages.findIndex((t) => /WRONGNONCE/.test(t)); // 0-based
    const packPage = pages.findIndex((t) => /PACK9-BODY-UNIQUE/.test(t));
    const sec9 = sectionAnchorPage(pages, '9', '9.0 Datasheets', { afterPage: 1 }); // 1-based
    expect(wrongPage).toBeGreaterThanOrEqual(0);
    expect(sec9).toBeGreaterThan(0);
    // Wrong-nonce lives in §3; real §9 heading and pack must follow it.
    expect(sec9).toBeGreaterThan(wrongPage); // 1-based page > 0-based index ⇒ at/after next page
    expect(packPage + 1).toBeGreaterThan(sec9);
    expect(packPage).toBeGreaterThan(wrongPage);
  }, 300_000);
});


describe('clean-pass layout parity (no section-start text matching)', () => {
  it('stripOmsecNonceFromPageText removes only this nonce; keeps bare/wrong-nonce', () => {
    const nonce = 'AbCdEfGhIjKl';
    const page =
      `Section 1.0 Intro[[OMSEC:${nonce}:1]] body USERTXT [[OMSEC:9]] END ` +
      `WRONG [[OMSEC:AAAAAAAAAAAAAAAA:9]]`;
    const stripped = stripOmsecNonceFromPageText(page, nonce);
    expect(stripped).not.toContain(`OMSEC:${nonce}`);
    expect(stripped).toContain('USERTXT [[OMSEC:9]] END');
    expect(stripped).toContain('[[OMSEC:AAAAAAAAAAAAAAAA:9]]');
    expect(stripped).toContain('Section 1.0 Intro');
  });

  it('markedCleanLayoutDiffs is empty when pages match after nonce strip', () => {
    const nonce = 'NnCcEeXxYyZz';
    const marked = [
      `TOC 1.0 8.0 9.0`,
      `Section 8.0 Drawings[[OMSEC:${nonce}:8]] see Section 9.0 below`,
      `Section 9.0 Datasheets[[OMSEC:${nonce}:9]] body`,
    ];
    const clean = [
      `TOC 1.0 8.0 9.0`,
      `Section 8.0 Drawings see Section 9.0 below`,
      `Section 9.0 Datasheets body`,
    ];
    expect(markedCleanLayoutDiffs(marked, clean, nonce)).toEqual([]);
  });

  it('real-move probe: page-text mismatch fails loud with page labels', () => {
    const nonce = 'MmOoVvEeDd01';
    const marked = [
      `Section 1.0[[OMSEC:${nonce}:1]] same`,
      `Section 2.0[[OMSEC:${nonce}:2]] stayed`,
    ];
    const cleanMoved = [
      `Section 1.0 same`,
      `Section 2.0 MOVED onto this page from elsewhere`,
    ];
    expect(markedCleanLayoutDiffs(marked, cleanMoved, nonce)).toEqual(['p2']);
    expect(markedCleanLayoutDiffs(marked, ['only-one-page'], nonce)[0]).toMatch(/page count/);
  });
});

/**
 * M4: body cross-ref "see Section 9.0 below" at the top of §8 must not stop publish.
 * Clean pass compares layouts page-by-page — no heading finder that could latch onto the xref.
 */
describe('M4 §8 see Section 9.0 cross-ref publishes', () => {
  it('publishes with see Section 9.0 below in §8; page map / TOC / Index right', async () => {
    async function labeledPdf(label: string, pages = 1): Promise<Uint8Array> {
      const doc = await PDFDocument.create();
      const font = await doc.embedFont(StandardFonts.Helvetica);
      for (let i = 0; i < pages; i++) {
        const p = doc.addPage([612, 792]);
        p.drawText(label, { x: 72, y: 720, size: 18, font, color: rgb(0, 0, 0) });
        p.drawText(`pack-page-${i + 1}`, { x: 72, y: 690, size: 12, font });
      }
      return doc.save();
    }

    const pack9 = await labeledPdf('PACK9-XREF-UNIQUE', 1);

    const htmlBody =
      `<div class="om-toc">` +
      `<div class="toc-line" data-toc-sec="1"><span class="toc-title">1.0 Introduction</span><span class="toc-page">1</span></div>` +
      `<div class="toc-line" data-toc-sec="8"><span class="toc-title">8.0 Drawings</span><span class="toc-page">1</span></div>` +
      `<div class="toc-line" data-toc-sec="9"><span class="toc-title">9.0 Datasheets</span><span class="toc-page">1</span></div>` +
      `<div class="toc-line" data-toc-sec="11"><span class="toc-title">11.0 APPENDIX</span><span class="toc-page">1</span></div>` +
      `</div>` +
      `<div class="om-attach-index">` +
      `<div class="om-attach-line" data-pdf-id="p9"><span class="om-attach-name">Pack Sec9 File</span><span class="om-attach-page">X</span></div>` +
      `</div>` +
      `<div style="page-break-before:always"></div>` +
      `<h2 data-sec="1" class="om-major-heading">Section 1.0 Introduction</h2><p>Intro body.</p>` +
      `<div style="page-break-before:always"></div>` +
      `<h2 data-sec="8" class="om-major-heading">Section 8.0 Drawings</h2>` +
      `<p>see Section 9.0 below</p>` +
      `<p>Drawings body continues.</p>` +
      `<div style="page-break-before:always"></div>` +
      `<h2 data-sec="9" class="om-major-heading">Section 9.0 Datasheets</h2><p>Datasheets body.</p>` +
      `<div class="om-pdf-pack-note"><p>pack note 9</p></div>` +
      `<div style="page-break-before:always"></div>` +
      `<h2 data-sec="11" class="om-major-heading">Section 11.0 APPENDIX</h2><p>Appendix body.</p>`;

    const result = await publishAttachBook({
      title: 'MCI-FB-9999997-OMSEC-XREF9-OMM-REV0.1',
      printCss:
        '@page{size:letter;margin:0.6in} body{font-size:12pt} .toc-line,.om-attach-line{display:flex;gap:8px}',
      htmlBody,
      packs: [
        {
          id: 'p9',
          fileName: 'Pack-Sec9.pdf',
          sectionKey: 's9',
          sectionNum: '9',
          pathname: 'om-pdfs/test-p9.pdf',
          pageCount: 1,
        },
      ],
      bytesByPdfId: { p9: pack9 },
      returnBytes: true,
    });

    expect(result.ok, JSON.stringify(result)).toBe(true);
    if (!result.ok || !result.pdfBytes) {
      throw new Error(result.ok ? 'no bytes' : result.errors.join('; '));
    }

    const pages = await pdfTextByPage(result.pdfBytes);
    const joined = pages.join('\n');
    expect(joined).toMatch(/see\s*Section\s*9\.0\s*below/i);
    expect(joined).not.toMatch(/\[\[OMSEC:[A-Za-z0-9_-]+:/);

    const issues = await assertPublishedPdfPageMap(result.pdfBytes, {
      forbidText: ['Logo'],
      toc: [
        { label: '1.0 Introduction', sectionKey: '1' },
        { label: '8.0 Drawings', sectionKey: '8' },
        { label: '9.0 Datasheets', sectionKey: '9' },
        { label: '11.0 APPENDIX', sectionKey: '11' },
      ],
      attachments: [
        {
          firstPageNeedle: 'PACK9-XREF-UNIQUE',
          sectionKey: '9',
          nextSectionKey: '11',
          indexLabel: 'Pack Sec9 File',
          sectionLabel: '9.0 Datasheets',
          nextSectionLabel: '11.0 APPENDIX',
        },
      ],
    });
    expect(issues, JSON.stringify(issues, null, 2)).toEqual([]);

    const xrefPage = pages.findIndex((t) => /see\s*Section\s*9\.0\s*below/i.test(t));
    const sec9 = sectionAnchorPage(pages, '9', '9.0 Datasheets', { afterPage: 1 });
    const packPage = pages.findIndex((t) => /PACK9-XREF-UNIQUE/.test(t));
    expect(xrefPage).toBeGreaterThanOrEqual(0);
    expect(sec9).toBeGreaterThan(xrefPage); // real §9 after the xref in §8
    expect(packPage + 1).toBeGreaterThan(sec9);
  }, 300_000);
});
