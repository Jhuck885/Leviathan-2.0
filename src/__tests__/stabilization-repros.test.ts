// Stabilization repros. Each `it.fails` documents a known defect: it passes
// today *because* the expected behaviour is not met. When Ship fixes the bug,
// the test will start "unexpectedly passing" and CI will flag it — flip it to
// a plain `it(...)` in the fix PR.
import { describe, it, expect } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { mergePdfPacks } from '@/lib/om-pdf-merge';
import {
  mediaMapForDraftSave,
  emptyMedia,
  type MediaMap,
  type SectionPdfAttachment,
} from '@/lib/om-media';
import { mergeMediaMaps } from '@/lib/om-draft-merge';
import { packPageCount, pdfPageCountsBySection, pdfPagesInsertedBefore } from '@/lib/om-toc-paginate';
import { buildEffectiveToc } from '@/lib/om-section-overrides';
import type { FixedSection, TocEntry } from '@/lib/om-template';

async function pdfBytes(pages: number): Promise<Uint8Array> {
  const d = await PDFDocument.create();
  for (let i = 0; i < pages; i++) d.addPage([200, 200]);
  return d.save({ useObjectStreams: false });
}
function toDataUrl(b: Uint8Array): string {
  return 'data:application/pdf;base64,' + Buffer.from(b).toString('base64');
}
function att(id: string, b: Uint8Array, pageCount?: number): SectionPdfAttachment {
  return { id, fileName: id + '.pdf', dataUrl: toDataUrl(b), byteSize: b.length, pageCount };
}
/** Valid PDF with an /Encrypt dictionary added to the trailer (pdf-lib cannot encrypt). */
async function encryptedPdf(): Promise<Uint8Array> {
  const s = Buffer.from(await pdfBytes(2)).toString('latin1').replace(
    '/Root',
    '/Encrypt << /Filter /Standard /V 1 /R 2 /O (x) /U (y) /P -4 >> /Root'
  );
  return new Uint8Array(Buffer.from(s, 'latin1'));
}

describe('pain point 1: section PDF attach does not survive save/reload', () => {
  it('sanity: images under the draft limit keep their payload', () => {
    const map: MediaMap = {
      s6: { ...emptyMedia(), images: [{ id: 'i', caption: '', dataUrl: 'data:image/png;base64,' + 'A'.repeat(100) }] },
    } as MediaMap;
    expect(mediaMapForDraftSave(map).s6.images[0].dataUrl.length).toBeGreaterThan(32);
  });

  // R1b: drafts keep a private Blob reference instead of the bytes (browser/draft
  // storage is too small for PDF bodies); export fetches the bytes back.
  it('draft save keeps the PDF blob reference and page count, not the bytes (om-media.ts:538)', async () => {
    const blob = { pathname: 'om-pdfs/p-abc.pdf', size: 1234 };
    const map: MediaMap = { s6: { ...emptyMedia(), pdfs: [{ ...att('p', await pdfBytes(1), 1), blob }] } };
    const saved = mediaMapForDraftSave(map).s6.pdfs![0];
    expect(saved.blob).toEqual(blob);
    expect(saved.pageCount).toBe(1);
    expect(saved.dataUrl).toBe('');
  });

  it('draft merge restores a PDF payload from the local copy (om-draft-merge.ts:70)', async () => {
    const local = att('p', await pdfBytes(1), 1);
    const server: MediaMap = { s6: { ...emptyMedia(), pdfs: [{ ...local, dataUrl: '' }] } };
    const fill: MediaMap = { s6: { ...emptyMedia(), pdfs: [local] } };
    expect(mergeMediaMaps(server, fill).s6.pdfs![0].dataUrl.length).toBeGreaterThan(32);
  });
});

describe('pain point 2: mergePdfPacks', () => {
  it('sanity: merges two good packs in order', async () => {
    const r = await mergePdfPacks([att('a', await pdfBytes(2)), att('b', await pdfBytes(3))]);
    expect(r.ok).toBe(true);
    expect(r.pageCount).toBe(5);
  });

  it('reports an error for an encrypted PDF instead of merging it silently (om-pdf-merge.ts:59)', async () => {
    const r = await mergePdfPacks([att('enc', await encryptedPdf())]);
    expect(r.errors.length).toBeGreaterThan(0);
  });

  it('flags a truncated PDF instead of silently merging only part of it (om-pdf-merge.ts:59-63)', async () => {
    // 2-page pack cut at 70%: pdf-lib recovers 1 page, no error. Today: ok:true, pageCount:3, errors:[].
    const good = await pdfBytes(2);
    const r = await mergePdfPacks([att('good', good), att('trunc', good.slice(0, Math.floor(good.length * 0.7)))]);
    expect(r.errors.length > 0 || r.pageCount === 4).toBe(true);
  });

  it('does not report ok when one of the packs failed (om-pdf-merge.ts:74-80)', async () => {
    const corrupt = new Uint8Array(Buffer.from('not a pdf at all, just junk bytes here'));
    const r = await mergePdfPacks([att('good', await pdfBytes(2)), att('bad', corrupt)]);
    expect(r.errors.length).toBe(1);
    expect(r.ok).toBe(false);
  });
});

describe('pain point 3: TOC page offsets from PDF packs', () => {
  const fixed: FixedSection[] = [
    ['s6', 6, '6', 'Six'],
    ['s7', 7, '7', 'Seven'],
    ['s8', 8, '8', 'Eight'],
  ];
  const toc: TocEntry[] = [
    { num: '6', title: 'Six', level: 1, page: 0 },
    { num: '7', title: 'Seven', level: 1, page: 0 },
    { num: '8', title: 'Eight', level: 1, page: 0 },
  ];
  const map = async (): Promise<MediaMap> => ({
    s6: { ...emptyMedia(), pdfs: [att('p6', await pdfBytes(1), 10)] },
  });

  it('sanity: a 10-page pack in section 6 pushes 7 and 8 by 10 pages', async () => {
    const by = pdfPageCountsBySection(await map(), fixed, []);
    expect(pdfPagesInsertedBefore('7', by)).toBe(10);
    expect(pdfPagesInsertedBefore('8', by)).toBe(10);
  });

  it('hidden section packs are not counted (om-toc-paginate.ts:286-297 ignores hidden)', async () => {
    const overrides = { titles: {}, hidden: ['s6'], numbers: {}, pages: {} };
    const entries = buildEffectiveToc(toc, fixed, overrides, {});
    const by = pdfPageCountsBySection(await map(), fixed, [], overrides);
    entries.forEach((e) => expect(pdfPagesInsertedBefore(e.num, by)).toBe(0));
  });

  it('renumbered section carries its pack offset to its new number (om-toc-paginate.ts:279-281)', async () => {
    // Swap: s6 now displays as 8, s8 as 6. The pack (in s6) now sits last, so nothing follows it.
    const overrides = { titles: {}, hidden: [], numbers: { s6: '8', s8: '6' }, pages: {} };
    const entries = buildEffectiveToc(toc, fixed, overrides, {});
    const by = pdfPageCountsBySection(await map(), fixed, [], overrides);
    const seven = entries.find((e) => e.num === '7')!;
    expect(pdfPagesInsertedBefore(seven.num, by)).toBe(0);
  });

  it('a pack whose page count failed to read is not silently counted as 0 (SectionPdfAttach.tsx:64-72)', async () => {
    for (const pageCount of [null, undefined]) {
      const p = { ...att('p6', await pdfBytes(3)), pageCount };
      const m: MediaMap = { s6: { ...emptyMedia(), pdfs: [p] } };
      expect(pdfPageCountsBySection(m, fixed, [])).toEqual({});
      expect(packPageCount(p)).toBeNull();
    }
  });

  it('subsection packs are skipped when their major section is hidden', async () => {
    const m: MediaMap = { s6_1: { ...emptyMedia(), pdfs: [att('p61', await pdfBytes(1), 4)] } };
    const overrides = { titles: {}, hidden: ['s6'], numbers: {}, pages: {} };
    expect(pdfPageCountsBySection(m, fixed, [], overrides)).toEqual({});
    expect(pdfPageCountsBySection(m, fixed, [])).toEqual({ '6.1': 4 });
  });

  it('reports an unknown page count as null, not 0', () => {
    expect(packPageCount({ pageCount: undefined })).toBeNull();
    expect(packPageCount({ pageCount: null })).toBeNull();
    expect(packPageCount({ pageCount: 0 })).toBeNull();
    expect(packPageCount({ pageCount: 5 })).toBe(5);
  });
});
