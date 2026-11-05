/**
 * #176 / #175: each attached PDF title appears exactly once in Index print HTML.
 * Two fill paths used to reconcile every toc table; only the fill-target may get pdfs.
 */
import { describe, it, expect } from 'vitest';
import { printBook, PRINT_CASES } from './fixtures/builder-print-cases';
import { emptyMedia, newTableId } from '@/lib/om-media';
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { atRevisionDate } from './fixtures/revision-date';
import {
  attachIndexFillTargetIndex,
  mediaWithReconciledAttachIndex,
} from '@/lib/om-attach-index';

function countTitle(html: string, re: RegExp): number {
  const titles = [...html.matchAll(/om-attach-title[^>]*>([^<]*)</g)].map((m) => m[1]);
  return titles.filter((t) => re.test(t)).length;
}

describe('attach Index print: no duplicate attachment titles', () => {
  it('attachIndexFillTargetIndex prefers first unlocked toc', () => {
    const locked = { variant: 'toc' as const, locked: true };
    const unlocked = { variant: 'toc' as const, locked: false };
    const info = { variant: 'info' as const };
    expect(attachIndexFillTargetIndex([locked, unlocked, info])).toBe(1);
    expect(attachIndexFillTargetIndex([info])).toBe(-1);
    expect(attachIndexFillTargetIndex([locked])).toBe(0);
  });

  it('with two toc tables, each attachment title prints once (fill-target only)', async () => {
    const book = await printBook(PRINT_CASES['fb-omm']);
    const pdfs = [
      {
        id: 'pdf_a',
        fileName: 'MCI-VFD-Cutsheet-A.pdf',
        pageCount: 2,
        dataUrl: 'data:application/pdf;base64,AQ',
        byteSize: 1,
      },
      {
        id: 'pdf_b',
        fileName: 'MCI-FLOBOY-Brochure-B.pdf',
        pageCount: 1,
        dataUrl: 'data:application/pdf;base64,AQ',
        byteSize: 1,
      },
      { id: 'pdf_ghost', fileName: 'MCI-GHOST-Missing.pdf', dataUrl: '', byteSize: 0 },
    ];
    const s8 = book.mediaMap.s8 || emptyMedia();
    const reconciled = mediaWithReconciledAttachIndex({ ...s8, pdfs });
    const secondEmpty = {
      id: newTableId(),
      title: '',
      headers: ['Attachment / Document', 'Page'],
      colWidths: [88, 12],
      variant: 'toc' as const,
      rows: [['', 'X']],
    };
    const doubleTables = {
      ...reconciled,
      tables: [...reconciled.tables, secondEmpty],
      pdfs,
    };
    const html = atRevisionDate(() =>
      buildOmDocumentHtml({
        ...book,
        mediaMap: {
          ...book.mediaMap,
          s8: doubleTables,
          s9: {
            ...emptyMedia(),
            ...(book.mediaMap.s9 || {}),
            pdfs: [
              {
                id: 'pdf_c',
                fileName: 'MCI-Pump-Datasheet.pdf',
                pageCount: 1,
                dataUrl: 'data:application/pdf;base64,AQ',
                byteSize: 1,
              },
            ],
          },
        },
      })
    );
    expect(countTitle(html, /CUTSHEET-A/i)).toBe(1);
    expect(countTitle(html, /BROCHURE-B/i)).toBe(1);
    expect(countTitle(html, /GHOST/i)).toBe(1);
    expect(countTitle(html, /PUMP.*DATASHEET/i)).toBe(1);
    expect((html.match(/data-pdf-id="pdf_a"/g) || []).length).toBe(1);
    expect((html.match(/data-pdf-id="pdf_c"/g) || []).length).toBe(1);
  });

  it('stock FB with attachments: each title once in Index text', async () => {
    const book = await printBook(PRINT_CASES['fb-omm']);
    const mediaMap = {
      ...book.mediaMap,
      s8: {
        ...emptyMedia(),
        ...(book.mediaMap.s8 || {}),
        pdfs: [
          {
            id: 'pdf_a',
            fileName: 'MCI-VFD-Cutsheet-A.pdf',
            pageCount: 2,
            dataUrl: 'data:application/pdf;base64,AQ',
            byteSize: 1,
          },
          {
            id: 'pdf_b',
            fileName: 'MCI-FLOBOY-Brochure-B.pdf',
            pageCount: 1,
            dataUrl: 'data:application/pdf;base64,AQ',
            byteSize: 1,
          },
        ],
      },
      s9: {
        ...emptyMedia(),
        ...(book.mediaMap.s9 || {}),
        pdfs: [
          {
            id: 'pdf_c',
            fileName: 'MCI-Pump-Datasheet.pdf',
            pageCount: 1,
            dataUrl: 'data:application/pdf;base64,AQ',
            byteSize: 1,
          },
        ],
      },
    };
    const html = atRevisionDate(() => buildOmDocumentHtml({ ...book, mediaMap }));
    expect(countTitle(html, /CUTSHEET-A/i)).toBe(1);
    expect(countTitle(html, /BROCHURE-B/i)).toBe(1);
    expect(countTitle(html, /PUMP.*DATASHEET/i)).toBe(1);
  });
});
