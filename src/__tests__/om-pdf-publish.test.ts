// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import {
  assemblePublishedPdf,
  collectDeclaredPdfAttachments,
  collectOrderedPdfAttachmentsBySection,
  listUnpublishableAttachments,
  planPackInserts,
  sectionKeyToNum,
  stampAttachIndexPages,
  publishedPageForBodyPage,
  type PackInsert,
} from '@/lib/om-pdf-publish';
import { emptyMedia, type MediaMap, type SectionPdfAttachment } from '@/lib/om-media';

async function makePdf(
  pages: number,
  size: [number, number] = [612, 792]
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pages; i++) doc.addPage(size);
  return doc.save();
}

function asAtt(
  id: string,
  bytes: Uint8Array,
  pageCount: number,
  fileName?: string
): SectionPdfAttachment {
  const b64 = Buffer.from(bytes).toString('base64');
  return {
    id,
    fileName: fileName || `${id}.pdf`,
    dataUrl: `data:application/pdf;base64,${b64}`,
    byteSize: bytes.byteLength,
    pageCount,
  };
}

describe('sectionKeyToNum', () => {
  it('maps s8 / s8_1 to display numbers', () => {
    expect(sectionKeyToNum('s8')).toBe('8');
    expect(sectionKeyToNum('s8_1')).toBe('8.1');
    expect(sectionKeyToNum('s10')).toBe('10');
  });
});

describe('planPackInserts + TOC/Index offsets', () => {
  it('places 1 PDF after its section and reports the published start page', () => {
    const pdfs = [asAtt('a', new Uint8Array([1]), 2)]; // pageCount only for plan
    // Pretend bytes unused in plan
    const { inserts, startPageByPdfId } = planPackInserts({
      sectionStartPages: { '8': 10, '9': 14 },
      bodyPageCount: 20,
      packsBySection: [{ sectionKey: 's8', sectionNum: '8', pdfs }],
    });
    expect(inserts).toEqual([
      expect.objectContaining({ afterPageIndex: 12, sectionKey: 's8' }), // ends at body page 13 (9 starts at 14)
    ]);
    // First pack page = sectionEnd (13) + packsBefore (0) + 1 = 14
    expect(startPageByPdfId.a).toBe(14);
  });

  it('places 2 PDFs in one section in pdfs[] order', () => {
    const pdfs = [asAtt('a', new Uint8Array([1]), 2), asAtt('b', new Uint8Array([1]), 3)];
    const { startPageByPdfId, inserts } = planPackInserts({
      sectionStartPages: { '8': 10, '9': 14 },
      bodyPageCount: 20,
      packsBySection: [{ sectionKey: 's8', sectionNum: '8', pdfs }],
    });
    expect(inserts[0].pdfs.map((p) => p.id)).toEqual(['a', 'b']);
    expect(startPageByPdfId.a).toBe(14);
    expect(startPageByPdfId.b).toBe(16); // after a's 2 pages
  });

  it('places PDFs in two sections with continuing page numbers', () => {
    const s8 = [asAtt('a', new Uint8Array([1]), 2), asAtt('b', new Uint8Array([1]), 1)];
    const s9 = [asAtt('c', new Uint8Array([1]), 4)];
    const { startPageByPdfId, inserts } = planPackInserts({
      sectionStartPages: { '8': 10, '9': 14, '10': 18 },
      bodyPageCount: 25,
      packsBySection: [
        { sectionKey: 's8', sectionNum: '8', pdfs: s8 },
        { sectionKey: 's9', sectionNum: '9', pdfs: s9 },
      ],
    });
    expect(inserts.map((i) => i.sectionKey)).toEqual(['s8', 's9']);
    // s8 ends at 13; a@14, b@16; packsBefore for s9 = 3; s9 ends at 17; c@21
    expect(startPageByPdfId.a).toBe(14);
    expect(startPageByPdfId.b).toBe(16);
    expect(startPageByPdfId.c).toBe(21);
  });

  it('non-adjacent packs (s6 + s9): each pack follows its section and precedes the next heading', () => {
    // Fail-first for M1: ending at the next *pack* section deferred the s6 pack past 7.0/8.0.
    const s6 = [asAtt('a', new Uint8Array([1]), 2, 'S6-A.pdf')];
    const s9 = [asAtt('c', new Uint8Array([1]), 1, 'S9-C.pdf')];
    const sectionStartPages = { '6': 10, '7': 11, '8': 12, '9': 15, '10': 18 };
    const { inserts, startPageByPdfId } = planPackInserts({
      sectionStartPages,
      bodyPageCount: 20,
      packsBySection: [
        { sectionKey: 's6', sectionNum: '6', pdfs: s6 },
        { sectionKey: 's9', sectionNum: '9', pdfs: s9 },
      ],
    });
    expect(inserts.map((i) => i.sectionKey)).toEqual(['s6', 's9']);
    // s6 ends on the page before 7.0 (not before 9.0).
    expect(inserts[0]).toEqual(expect.objectContaining({ sectionKey: 's6', afterPageIndex: 9 }));
    // s9 ends on the page before 10.0.
    expect(inserts[1]).toEqual(expect.objectContaining({ sectionKey: 's9', afterPageIndex: 16 }));
    // Pack pages sit immediately after their section body.
    expect(startPageByPdfId.a).toBe(11);
    expect(startPageByPdfId.c).toBe(20);

    const insertCounts = [
      { afterPageIndex: inserts[0].afterPageIndex, pageCount: 2 },
      { afterPageIndex: inserts[1].afterPageIndex, pageCount: 1 },
    ];
    // TOC digits match published pages (section heading body page + prior pack offsets).
    expect(publishedPageForBodyPage(10, insertCounts)).toBe(10); // 6.0
    expect(publishedPageForBodyPage(11, insertCounts)).toBe(13); // 7.0 after s6's 2 pages
    expect(publishedPageForBodyPage(12, insertCounts)).toBe(14); // 8.0
    expect(publishedPageForBodyPage(15, insertCounts)).toBe(17); // 9.0
    expect(publishedPageForBodyPage(18, insertCounts)).toBe(21); // 10.0 after both packs
    // Index digits = pack start pages.
    expect(startPageByPdfId.a).toBe(11);
    expect(startPageByPdfId.c).toBe(20);
  });
});

describe('assemblePublishedPdf', () => {
  it('splices packs after the planned body page and preserves landscape size', async () => {
    const body = await makePdf(5); // pages 0..4
    const letter = await makePdf(2, [612, 792]);
    const landscape = await makePdf(1, [792, 612]);
    const a = asAtt('a', letter, 2, 'Letter.pdf');
    const b = asAtt('b', landscape, 1, 'Landscape.pdf');
    const inserts: PackInsert[] = [
      { afterPageIndex: 2, sectionKey: 's8', pdfs: [a, b] }, // after body page 3
    ];
    const result = await assemblePublishedPdf(body, inserts);
    expect(result.ok).toBe(true);
    expect(result.errors).toEqual([]);
    expect(result.pageCount).toBe(5 + 2 + 1);
    expect(result.startPageByPdfId).toEqual({ a: 4, b: 6 }); // 1-based: body 1..3, then a, then b
    const out = await PDFDocument.load(result.bytes!);
    expect(out.getPageCount()).toBe(8);
    const sizes = out.getPages().map((p) => {
      const { width, height } = p.getSize();
      return [Math.round(width), Math.round(height)];
    });
    expect(sizes[3]).toEqual([612, 792]);
    expect(sizes[5]).toEqual([792, 612]); // landscape preserved
  });

  it('fails loud on a missing/unreadable attachment and produces no bytes', async () => {
    const body = await makePdf(2);
    const good = asAtt('good', await makePdf(1), 1, 'Good.pdf');
    const bad: SectionPdfAttachment = {
      id: 'bad',
      fileName: 'Broken.pdf',
      dataUrl: 'data:application/pdf;base64,bm90LWEtcGRm', // "not-a-pdf"
      byteSize: 8,
      pageCount: 1,
    };
    const result = await assemblePublishedPdf(body, [
      { afterPageIndex: 1, sectionKey: 's8', pdfs: [good, bad] },
    ]);
    expect(result.ok).toBe(false);
    expect(result.bytes).toBeUndefined();
    expect(result.errors.some((e) => /Broken\.pdf/.test(e))).toBe(true);
  });

  it('fails loud when a listed attachment has no payload', () => {
    const missing: SectionPdfAttachment = {
      id: 'm',
      fileName: 'Gone.pdf',
      dataUrl: '',
      byteSize: 0,
      pageCount: 1,
    };
    const errs = listUnpublishableAttachments([missing], []);
    expect(errs.some((e) => /Gone\.pdf/.test(e))).toBe(true);
  });

  it('lists a stored file the server check rejected once, with the server reason', () => {
    const gone: SectionPdfAttachment = {
      id: 'g',
      fileName: 'Gone.pdf',
      dataUrl: '',
      byteSize: 10,
      blob: { pathname: 'om-pdfs/gone.pdf', size: 10 },
    };
    expect(listUnpublishableAttachments([gone], ['Gone.pdf: PDF not found'], new Set(['g']))).toEqual([
      'Gone.pdf: PDF not found',
    ]);
    // A failed id with no reason still stops loud with the generic line.
    expect(listUnpublishableAttachments([gone], [], new Set(['g']))).toEqual([
      'Gone.pdf: no file data in this session. Re-attach it.',
    ]);
  });
});

describe('collectOrderedPdfAttachmentsBySection', () => {
  it('keeps pdfs[] order within each section and pack-section order across', async () => {
    const a = asAtt('a', await makePdf(1), 1);
    const b = asAtt('b', await makePdf(1), 1);
    const c = asAtt('c', await makePdf(1), 1);
    const map: MediaMap = {
      s9: { ...emptyMedia(), pdfs: [c] },
      s8: { ...emptyMedia(), pdfs: [a, b] },
    };
    const groups = collectOrderedPdfAttachmentsBySection(map);
    expect(groups.map((g) => g.sectionKey)).toEqual(['s8', 's9']);
    expect(groups[0].pdfs.map((p) => p.id)).toEqual(['a', 'b']);
  });
});


describe('collectDeclaredPdfAttachments', () => {
  it('includes attachments with no payload so publish can fail loud', () => {
    const missing: SectionPdfAttachment = {
      id: 'm',
      fileName: 'Gone.pdf',
      dataUrl: '',
      byteSize: 0,
      pageCount: 1,
    };
    const map: MediaMap = { s8: { ...emptyMedia(), pdfs: [missing] } };
    const declared = collectDeclaredPdfAttachments(map);
    expect(declared.map((p) => p.id)).toEqual(['m']);
    expect(listUnpublishableAttachments(declared).some((e) => /Gone\.pdf/.test(e))).toBe(true);
  });
});


describe('publishedPageForBodyPage', () => {
  it('shifts by packs whose insert is strictly before the body page', () => {
    const inserts = [
      { afterPageIndex: 9, pageCount: 3 }, // after body page 10
      { afterPageIndex: 14, pageCount: 1 }, // after body page 15
    ];
    expect(publishedPageForBodyPage(10, inserts)).toBe(10); // packs after 10 not yet
    expect(publishedPageForBodyPage(11, inserts)).toBe(14); // +3
    expect(publishedPageForBodyPage(15, inserts)).toBe(18); // +3
    expect(publishedPageForBodyPage(16, inserts)).toBe(20); // +3+1
  });
});

describe('stampAttachIndexPages', () => {
  it('stamps X to the real start page; keeps hand pages; missing stays ?', () => {
    document.body.innerHTML = `
      <div class="om-attach-line" data-pdf-id="a"><span class="om-attach-page">X</span></div>
      <div class="om-attach-line" data-pdf-id="b"><span class="om-attach-page">7</span></div>
      <div class="om-attach-line" data-pdf-id="c" data-attach-missing="1"><span class="om-attach-page">X</span></div>
      <div class="om-attach-line" data-pdf-id="d" data-attach-missing="1"><span class="om-attach-page">9</span></div>
    `;
    stampAttachIndexPages(document.body, { a: 42, b: 99, c: 1, d: 1 });
    expect(document.querySelector('[data-pdf-id="a"] .om-attach-page')!.textContent).toBe('42');
    expect(document.querySelector('[data-pdf-id="b"] .om-attach-page')!.textContent).toBe('7');
    expect(document.querySelector('[data-pdf-id="c"] .om-attach-page')!.textContent).toBe('?');
    expect(document.querySelector('[data-pdf-id="d"] .om-attach-page')!.textContent).toBe('9');
  });
});
