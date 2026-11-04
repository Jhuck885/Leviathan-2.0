// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import {
  assemblePublishedPdf,
  planPackInserts,
  stampAttachIndexPages,
  stampTocPublishedPages,
  publishedPageForBodyPage,
} from '@/lib/om-pdf-publish';
import { injectPackSectionEndBreaks, packSectionEndBreakHtml } from '@/lib/om-pack-breaks';
import {
  assertPublishHtmlSize,
  assertPublishPageCaps,
  OM_PUBLISH_MAX_BODY_PAGES,
  OM_PUBLISH_MAX_HTML_BYTES,
  OM_PUBLISH_MAX_PACK_FILES,
} from '@/lib/om-publish-caps';
import {
  SERVER_PUBLISH_FONT,
  OM_ADVENTOR_FAMILY,
  serverAdventorFontFaceCss,
  serverPublishFontOverrideCss,
  serverPublishFontStack,
  serverPublishUsesAdventor,
} from '@/lib/om-font-adventor';
import { wrapPrintDocument } from '@/lib/om-chromium-pdf';
import type { SectionPdfAttachment } from '@/lib/om-media';

async function makePdf(pages: number): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pages; i++) doc.addPage([612, 792]);
  return doc.save();
}

function asAtt(id: string, bytes: Uint8Array, pageCount: number): SectionPdfAttachment {
  const b64 = Buffer.from(bytes).toString('base64');
  return {
    id,
    fileName: `${id}.pdf`,
    dataUrl: `data:application/pdf;base64,${b64}`,
    byteSize: bytes.byteLength,
    pageCount,
  };
}

describe('pack section-end breaks', () => {
  it('emits a break marker for a section key', () => {
    const html = packSectionEndBreakHtml('s8');
    expect(html).toContain('om-pack-section-end');
    expect(html).toContain('data-pack-section="s8"');
    expect(html).toMatch(/page-break-after:\s*always/);
  });

  it('injects breaks after pack notes when missing', () => {
    const body =
      '<div class="om-pdf-pack-note"><p>pack</p></div><h2 data-sec="9">Next</h2>' +
      '<div class="om-pdf-pack-note"><p>pack2</p></div>';
    const out = injectPackSectionEndBreaks(body, ['s8', 's9']);
    expect(out.match(/om-pack-section-end/g)?.length).toBe(2);
    expect(out).toContain('data-pack-section="s8"');
    expect(out).toContain('data-pack-section="s9"');
  });

  it('is idempotent when breaks already present', () => {
    const body =
      '<div class="om-pdf-pack-note"><p>pack</p></div>' + packSectionEndBreakHtml('s8');
    const out = injectPackSectionEndBreaks(body, ['s8']);
    expect(out.match(/om-pack-section-end/g)?.length).toBe(1);
  });
});

describe('publish caps fail loud', () => {
  it('rejects oversized HTML', () => {
    expect(() => assertPublishHtmlSize(OM_PUBLISH_MAX_HTML_BYTES + 1)).toThrow(/Publish stopped/);
  });

  it('rejects too many packs / pages', () => {
    expect(() =>
      assertPublishPageCaps({
        bodyPages: 1,
        totalPages: 1,
        packFiles: OM_PUBLISH_MAX_PACK_FILES + 1,
      })
    ).toThrow(/too many attachments/);
    expect(() =>
      assertPublishPageCaps({
        bodyPages: OM_PUBLISH_MAX_BODY_PAGES + 1,
        totalPages: OM_PUBLISH_MAX_BODY_PAGES + 1,
        packFiles: 1,
      })
    ).toThrow(/body too long/);
  });
});

describe('SERVER_PUBLISH_FONT Adventor switch', () => {
  it('is Adventor by default (VERT approved 2026-11-04)', () => {
    expect(SERVER_PUBLISH_FONT).toBe('adventor');
    expect(serverPublishUsesAdventor()).toBe(true);
    const faces = serverAdventorFontFaceCss();
    expect(faces).toContain("@font-face");
    expect(faces).toContain(OM_ADVENTOR_FAMILY);
    expect(faces).toContain('data:font/otf;base64,');
    expect(faces).toContain("font-weight:400");
    expect(faces).toContain("font-weight:700");
    expect(serverPublishFontStack()).toContain(OM_ADVENTOR_FAMILY);
    expect(serverPublishFontStack()).toContain('URW Gothic');
    const override = serverPublishFontOverrideCss();
    expect(override).toContain('html body #om-root td');
    expect(override).toContain(OM_ADVENTOR_FAMILY);
    expect(override).toContain('!important');
  });

  it('flips off with mode century-gothic (one-line revert path)', () => {
    expect(serverPublishUsesAdventor('century-gothic')).toBe(false);
    expect(serverAdventorFontFaceCss('century-gothic')).toBe('');
    expect(serverPublishFontStack('century-gothic')).toBe("'Century Gothic', CenturyGothic, sans-serif");
    const override = serverPublishFontOverrideCss('century-gothic');
    expect(override).toContain('Century Gothic');
    expect(override).not.toContain(OM_ADVENTOR_FAMILY);
  });

  it('wrapPrintDocument injects faces+override; shared printCss alone does not', () => {
    const sharedCss = "#om-root td, #om-root th { font-family: 'Century Gothic', sans-serif !important; }";
    const doc = wrapPrintDocument({
      title: 't',
      printCss: sharedCss,
      bodyHtml: '<p>hi</p>',
    });
    expect(doc).toContain('@font-face');
    expect(doc).toContain(OM_ADVENTOR_FAMILY);
    expect(doc).toContain('html body #om-root td');
    // Shared builder CSS still Century Gothic in the middle; Adventor override comes after.
    const adventorIdx = doc.indexOf(OM_ADVENTOR_FAMILY);
    const centuryInShared = doc.indexOf("font-family: 'Century Gothic'");
    expect(centuryInShared).toBeGreaterThan(-1);
    expect(adventorIdx).toBeGreaterThan(centuryInShared);
  });
});

describe('placement + TOC/Index with pack offsets', () => {
  it('places packs after the section end page and stamps TOC/Index', async () => {
    // Body: secs at 10 and 14; pack after sec 8 (ends page 13) → published pack starts at 14
    const body = await makePdf(20);
    const pack = await makePdf(2);
    const pdfs = [asAtt('a', pack, 2)];
    const sectionStarts = { '8': 10, '9': 14 };
    const { inserts, startPageByPdfId } = planPackInserts({
      sectionStartPages: sectionStarts,
      bodyPageCount: 20,
      packsBySection: [{ sectionKey: 's8', sectionNum: '8', pdfs }],
    });
    expect(inserts[0].afterPageIndex).toBe(12); // body page 13
    expect(startPageByPdfId.a).toBe(14);

    const published = await assemblePublishedPdf(body, inserts, { a: pack });
    expect(published.ok).toBe(true);
    expect(published.pageCount).toBe(22); // 20 body + 2 pack
    expect(published.startPageByPdfId.a).toBe(14);

    // TOC: body page 14 (sec 9) becomes published 16 after 2 pack pages
    expect(publishedPageForBodyPage(14, published.insertPageCounts)).toBe(16);

    const root = document.createElement('div');
    root.innerHTML =
      `<div class="om-toc"><div class="toc-line" data-toc-sec="8"><span class="toc-page">X</span></div>` +
      `<div class="toc-line" data-toc-sec="9"><span class="toc-page">X</span></div></div>` +
      `<div class="om-attach-line" data-pdf-id="a"><span class="om-attach-page">X</span></div>` +
      `<div class="om-attach-line" data-pdf-id="missing" data-attach-missing="1"><span class="om-attach-page">X</span></div>`;
    stampTocPublishedPages(root, sectionStarts, published.insertPageCounts);
    stampAttachIndexPages(root, published.startPageByPdfId);
    expect(root.querySelector('[data-toc-sec="8"] .toc-page')?.textContent).toBe('10');
    expect(root.querySelector('[data-toc-sec="9"] .toc-page')?.textContent).toBe('16');
    expect(root.querySelector('[data-pdf-id="a"] .om-attach-page')?.textContent).toBe('14');
    expect(root.querySelector('[data-pdf-id="missing"] .om-attach-page')?.textContent).toBe('?');
  });

  it('fail-loud when a pack id has no bytes', async () => {
    const body = await makePdf(3);
    const inserts = [
      {
        afterPageIndex: 1,
        sectionKey: 's8',
        pdfs: [
          {
            id: 'gone',
            fileName: 'Gone.pdf',
            dataUrl: '',
            byteSize: 0,
            pageCount: 1,
          } as SectionPdfAttachment,
        ],
      },
    ];
    const published = await assemblePublishedPdf(body, inserts, {});
    expect(published.ok).toBe(false);
    expect(published.errors.join(' ')).toMatch(/Gone\.pdf/);
  });
});

describe('SECTION-PACKS comment removed', () => {
  it('om-attach-index.ts no longer mentions SECTION-PACKS', async () => {
    const { readFileSync } = await import('node:fs');
    const { join } = await import('node:path');
    const src = readFileSync(join(process.cwd(), 'src/lib/om-attach-index.ts'), 'utf8');
    expect(src).not.toMatch(/SECTION-PACKS/);
  });
});

describe('planPackInserts fail-loud anchors', () => {
  it('throws when a pack section start page cannot be resolved (never append)', () => {
    const pdfs = [asAtt('a', new Uint8Array([1]), 1)];
    expect(() =>
      planPackInserts({
        sectionStartPages: {}, // empty — the 81369de failure mode
        bodyPageCount: 23,
        packsBySection: [{ sectionKey: 's8', sectionNum: '8', pdfs }],
      })
    ).toThrow(/Could not find section/);
  });

  it('throws when only some pack sections are missing starts', () => {
    const a = [asAtt('a', new Uint8Array([1]), 1)];
    const b = [asAtt('b', new Uint8Array([1]), 1)];
    expect(() =>
      planPackInserts({
        sectionStartPages: { '8': 10 },
        bodyPageCount: 20,
        packsBySection: [
          { sectionKey: 's8', sectionNum: '8', pdfs: a },
          { sectionKey: 's9', sectionNum: '9', pdfs: b },
        ],
      })
    ).toThrow(/Could not find section 9/);
  });
});
