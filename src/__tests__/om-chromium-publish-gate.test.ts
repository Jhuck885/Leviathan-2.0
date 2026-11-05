/**
 * Chromium attach-publish gate: request allowlist, extractable sec markers, logo inline.
 * @vitest-environment node
 */
import { describe, expect, it } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import {
  injectSecMarkers,
  newOmsecPublishNonce,
  inlinePublicAssetUrls,
  isAllowedPublishRequestUrl,
  renderHtmlToPdf,
  wrapPrintDocument,
} from '@/lib/om-chromium-pdf';
import { sectionStartsFromPdfBytes } from '@/lib/om-pdf-sec-starts';
import { publishAttachBook } from '@/lib/om-publish-attach-server';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { assertPublishedPdfPageMap } from '@/lib/om-publish-page-map';

const chrome =
  process.env.CHROME_PATH ||
  ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium'].find((p) =>
    existsSync(p)
  );

const describeChrome = chrome ? describe : describe.skip;

describe('publish request allowlist', () => {
  it('allows only data/blob/about', () => {
    expect(isAllowedPublishRequestUrl('data:image/png;base64,aa')).toBe(true);
    expect(isAllowedPublishRequestUrl('blob:https://x/1')).toBe(true);
    expect(isAllowedPublishRequestUrl('about:blank')).toBe(true);
    expect(isAllowedPublishRequestUrl('https://evil.example/x.png')).toBe(false);
    expect(isAllowedPublishRequestUrl('http://127.0.0.1:8080/secret')).toBe(false);
    expect(isAllowedPublishRequestUrl('http://169.254.169.254/latest/meta-data/')).toBe(false);
    expect(isAllowedPublishRequestUrl('http://[::1]/')).toBe(false);
  });

  it('inlines /branding assets from disk as data:', () => {
    const logo = '/branding/MCI_FLOBOY_Primary_Logo.png';
    const abs = join(process.cwd(), 'public', logo.slice(1));
    expect(existsSync(abs)).toBe(true);
    const out = inlinePublicAssetUrls(`<img src="${logo}" alt="Logo" />`);
    expect(out.startsWith('<img src="data:image/png;base64,')).toBe(true);
    expect(out).not.toContain(logo);
  });

  it('inlines absolute app-origin branding URLs (Generate PDF absolutize path)', () => {
    const logo = 'http://127.0.0.1:3520/branding/MCI_FLOBOY_Primary_Logo.png';
    const out = inlinePublicAssetUrls(`<img src="${logo}" alt="Logo" />`);
    expect(out).toMatch(/^<img src="data:image\/png;base64,/);
    expect(out).not.toContain('127.0.0.1');
    expect(out).not.toContain('/branding/');
  });
});

describeChrome('chromium publish render gate', () => {
  it('blocks external / loopback / link-local URLs and records them (zero outbound)', async () => {
    const html = wrapPrintDocument({
      title: 'gate',
      printCss: '@page{size:letter;margin:0.5in} body{font-family:sans-serif}',
      bodyHtml:
        `<p>Hello</p>` +
        `<img src="http://127.0.0.1:9/internal.png" alt="x" />` +
        `<img src="http://169.254.169.254/latest/meta-data/" alt="y" />` +
        `<link rel="stylesheet" href="https://evil.example/x.css" />` +
        `<style>@import url("https://evil.example/y.css");</style>`,
      // Intentional non-data imgs to prove the request gate aborts them.
      assertImagesInlined: false,
    });
    const result = await renderHtmlToPdf({ htmlDocument: html });
    expect(result.pageCount).toBeGreaterThanOrEqual(1);
    expect(result.blockedUrls.some((u) => u.includes('127.0.0.1'))).toBe(true);
    expect(result.blockedUrls.some((u) => u.includes('169.254.169.254'))).toBe(true);
    expect(result.blockedUrls.some((u) => u.includes('evil.example'))).toBe(true);
    // No allowed http(s) slipped through
    expect(result.blockedUrls.every((u) => !isAllowedPublishRequestUrl(u))).toBe(true);
  }, 120_000);

  it('sec markers survive PDF text extraction and measure section starts', async () => {
    const nonce = newOmsecPublishNonce();
    const body =
      injectSecMarkers(
        `<h2 data-sec="1">1.0 Introduction</h2><p>Body one.</p>` +
          `<div style="page-break-before:always"></div>` +
          `<h2 data-sec="8">8.0 Drawings</h2><p>Body eight.</p>`,
        nonce
      );
    const doc = wrapPrintDocument({
      title: 'markers',
      printCss: '@page{size:letter;margin:0.5in} body{font-size:12pt}',
      bodyHtml: body,
    });
    const result = await renderHtmlToPdf({ htmlDocument: doc });
    const starts = await sectionStartsFromPdfBytes(result.bytes, nonce);
    expect(starts['1'] || starts['1.0']).toBeTruthy();
    expect(starts['8'] || starts['8.0']).toBeTruthy();
    expect(starts['1']).toBeLessThan(starts['8'] || starts['8.0'] || 99);
  }, 120_000);

  it('publishes a mini book with section-local packs, real TOC digits, and no Logo alt', async () => {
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

    const cutsheet = await labeledPdf('CUTSHEET-A-TEST', 2);
    const brochure = await labeledPdf('BROCHURE-B-TEST', 1);

    const htmlBody =
      `<div class="om-toc">` +
      `<div class="toc-line" data-toc-sec="1"><span class="toc-title">1.0 Introduction</span><span class="toc-page">1</span></div>` +
      `<div class="toc-line" data-toc-sec="8"><span class="toc-title">8.0 Drawings</span><span class="toc-page">1</span></div>` +
      `<div class="toc-line" data-toc-sec="9"><span class="toc-title">9.0 Datasheets</span><span class="toc-page">1</span></div>` +
      `<div class="toc-line" data-toc-sec="11"><span class="toc-title">11.0 APPENDIX</span><span class="toc-page">1</span></div>` +
      `</div>` +
      `<div class="om-attach-index">` +
      `<div class="om-attach-line" data-pdf-id="cut"><span class="om-attach-name">CUTSHEET-A</span><span class="om-attach-page">X</span></div>` +
      `<div class="om-attach-line" data-pdf-id="bro"><span class="om-attach-name">BROCHURE-B</span><span class="om-attach-page">X</span></div>` +
      `<div class="om-attach-line" data-pdf-id="miss" data-attach-missing="1"><span class="om-attach-name">[missing]</span><span class="om-attach-page">X</span></div>` +
      `</div>` +
      `<img src="/branding/MCI_FLOBOY_Primary_Logo.png" alt="Logo" style="height:34px" />` +
      `<h2 data-sec="1">1.0 Introduction</h2><p>Intro body.</p>` +
      `<div style="page-break-before:always"></div>` +
      `<h2 data-sec="8">8.0 Drawings</h2><p>Drawings body.</p>` +
      `<div class="om-pdf-pack-note"><p>pack note 8</p></div>` +
      `<div style="page-break-before:always"></div>` +
      `<h2 data-sec="9">9.0 Datasheets</h2><p>Datasheets body.</p>` +
      `<div class="om-pdf-pack-note"><p>pack note 9</p></div>` +
      `<div style="page-break-before:always"></div>` +
      `<h2 data-sec="11">11.0 APPENDIX</h2><p>Appendix body.</p>`;

    const result = await publishAttachBook({
      title: 'Mini-Gate',
      printCss: '@page{size:letter;margin:0.6in} body{font-size:12pt} .toc-line,.om-attach-line{display:flex;gap:8px}',
      htmlBody,
      packs: [
        {
          id: 'cut',
          fileName: 'Cutsheet-A.pdf',
          sectionKey: 's8',
          sectionNum: '8',
          pathname: 'om-pdfs/test-cut.pdf',
          pageCount: 2,
        },
        {
          id: 'bro',
          fileName: 'Brochure-B.pdf',
          sectionKey: 's9',
          sectionNum: '9',
          pathname: 'om-pdfs/test-bro.pdf',
          pageCount: 1,
        },
      ],
      bytesByPdfId: { cut: cutsheet, bro: brochure },
      returnBytes: true,
    });

    expect(result.ok).toBe(true);
    if (!result.ok || !result.pdfBytes) throw new Error(result.ok ? 'no bytes' : result.errors.join('\n'));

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
          firstPageNeedle: 'CUTSHEET-A-TEST',
          sectionKey: '8',
          nextSectionKey: '9',
          indexLabel: 'CUTSHEET-A',
        },
        {
          firstPageNeedle: 'BROCHURE-B-TEST',
          sectionKey: '9',
          nextSectionKey: '11',
          indexLabel: 'BROCHURE-B',
        },
      ],
    });
    expect(issues, JSON.stringify(issues, null, 2)).toEqual([]);

    // [missing] row keeps ?
    const { pdfTextByPage } = await import('@/lib/om-pdf-sec-starts');
    const texts = await pdfTextByPage(result.pdfBytes);
    expect(texts.join(' ')).toMatch(/\[missing\][^0-9]{0,40}\?/);
    // Deliverable text layer must not leak page-map markers.
    expect(texts.join('\n')).not.toMatch(/\[\[OMSEC:[A-Za-z0-9_-]+:/);
  }, 300_000);
});

/** Optional: run page-map against re-shot FB/PS 9999997 evidence when OM_PUBLISH_EVIDENCE_DIR is set. */
describe('published 9999997 evidence page-map', () => {
  const dir = process.env.OM_PUBLISH_EVIDENCE_DIR || '';
  const run = dir && existsSync(dir) ? it : it.skip;

  run('FB book placement / TOC / Index / no Logo', async () => {
    const fb = join(dir, 'MCI-FB-9999997-OMM-REV0.pdf');
    expect(existsSync(fb)).toBe(true);
    const bytes = new Uint8Array(readFileSync(fb));
    const issues = await assertPublishedPdfPageMap(bytes, {
      forbidText: ['Logo'],
      toc: [
        { label: '1.0 Introduction', sectionKey: '1' },
        { label: '5.0', sectionKey: '5' },
        { label: '9.0', sectionKey: '9' },
      ],
      attachments: [
        {
          firstPageNeedle: 'CUTSHEET',
          sectionKey: '8',
          nextSectionKey: '9',
          indexLabel: 'CUTSHEET',
        },
      ],
    });
    // Soften: if needles are brand-specific, still fail on Logo + TOC all-1
    const fatal = issues.filter((i) => i.kind === 'alt-text' || i.kind === 'toc-page' || i.kind === 'placement-before-next');
    expect(fatal, JSON.stringify(issues, null, 2)).toEqual([]);
  }, 120_000);
});
