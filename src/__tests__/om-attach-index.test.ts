// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import {
  mediaWithReconciledAttachIndex,
  reconcileAttachmentIndex,
  stampIndexLabel,
  syncedRowPdfIds,
} from '@/lib/om-attach-index';
import {
  type SectionMedia,
  type SectionPdfAttachment,
  type SectionTable,
  isTableLocked,
  withTableLocked,
} from '@/lib/om-media';
import { renderSectionTableHtml } from '@/lib/om-preview-media';
import { withoutHiddenSections } from '@/lib/om-toc-paginate';
import { emptySectionOverrides } from '@/lib/om-section-overrides';

function pdf(
  id: string,
  fileName: string,
  opts?: Partial<SectionPdfAttachment>
): SectionPdfAttachment {
  return {
    id,
    fileName,
    dataUrl: opts?.dataUrl ?? 'data:application/pdf;base64,' + 'A'.repeat(40),
    byteSize: opts?.byteSize ?? 100,
    pageCount: opts?.pageCount === undefined ? 2 : opts.pageCount,
    ...(opts?.blob ? { blob: opts.blob } : {}),
  };
}

function index(rows: string[][], rowPdfIds?: (string | null)[]): SectionTable {
  return {
    id: 'idx1',
    title: '',
    headers: ['Attachment / Document', 'Page'],
    colWidths: [88, 12],
    variant: 'toc',
    rows,
    ...(rowPdfIds ? { rowPdfIds } : {}),
  };
}

describe('stampIndexLabel', () => {
  it('parses Stamp Manufacturer-Part-Description.pdf', () => {
    expect(stampIndexLabel('MCI-FLOBOY-Sales-Brochure.pdf')).toBe(
      'MCI – FLOBOY – Sales-Brochure'
    );
  });

  it('falls back to the file stem when not Stamp-shaped', () => {
    expect(stampIndexLabel('brochure.pdf')).toBe('brochure');
  });
});

describe('reconcileAttachmentIndex', () => {
  it('derives rows from pdfs[] in order and keeps hand rows', () => {
    const hand = index([
      ['HAND TYPED A', 'X'],
      ['HAND TYPED B', '12'],
    ]);
    const pdfs = [
      pdf('pdf_b', 'MCI-Part-Second.pdf'),
      pdf('pdf_a', 'MCI-Part-First.pdf'),
    ];
    const next = reconcileAttachmentIndex(hand, pdfs);
    expect(next.rows.map((r) => r[0])).toEqual([
      'HAND TYPED A',
      'HAND TYPED B',
      'MCI – Part – Second',
      'MCI – Part – First',
    ]);
    expect(syncedRowPdfIds(next)).toEqual([null, null, 'pdf_b', 'pdf_a']);
    // Hand page override kept; auto pages stay X (no invented book page numbers).
    expect(next.rows[1][1]).toBe('12');
    expect(next.rows[2][1]).toBe('X');
    expect(next.rows[3][1]).toBe('X');
  });

  it('does not drop any attachment — every pdf gets a linked row', () => {
    const empty = index([['', 'X']]);
    const pdfs = [pdf('p1', 'One.pdf'), pdf('p2', 'Two.pdf'), pdf('p3', 'Three.pdf')];
    const next = reconcileAttachmentIndex(empty, pdfs);
    expect(syncedRowPdfIds(next).filter(Boolean)).toEqual(['p1', 'p2', 'p3']);
    expect(next.rows).toHaveLength(3);
  });

  it('keeps a missing/unavailable PDF listed and flagged at print', () => {
    const missing: SectionPdfAttachment = {
      id: 'gone',
      fileName: 'Gone-File-Cutsheet.pdf',
      dataUrl: '', // no session bytes
      byteSize: 0,
      pageCount: null,
      // no blob either → unavailable
    };
    const tbl = index([['Gone – File – Cutsheet', 'X']], ['gone']);
    const html = renderSectionTableHtml(tbl, '#1565A3', undefined, undefined, [missing]);
    expect(html).toContain('data-pdf-id="gone"');
    expect(html).toContain('data-attach-missing="1"');
    expect(html).toContain('[missing]');
    expect(html).toContain('>?'); // page cell for missing
  });

  it('turns orphaned links into hand rows when the PDF is removed (label kept)', () => {
    const tbl = index(
      [
        ['Keep me', 'X'],
        ['Hand forever', '3'],
      ],
      ['removed_id', null]
    );
    const next = reconcileAttachmentIndex(tbl, []);
    expect(syncedRowPdfIds(next)).toEqual([null, null]);
    expect(next.rows.map((r) => r[0])).toEqual(['Keep me', 'Hand forever']);
  });

  it('is a no-op for non-toc tables', () => {
    const grid: SectionTable = {
      id: 'g',
      headers: ['A'],
      rows: [['x']],
      variant: 'grid',
    };
    expect(reconcileAttachmentIndex(grid, [pdf('p', 'a.pdf')])).toBe(grid);
  });
});

describe('mediaWithReconciledAttachIndex', () => {
  it('creates an Attachment Index when attaching to a section that has none', () => {
    const media: SectionMedia = {
      images: [],
      tables: [],
      alerts: [],
      pdfs: [pdf('p1', 'MCI-AA-Brochure.pdf')],
    };
    const next = mediaWithReconciledAttachIndex(media);
    const toc = next.tables.find((t) => t.variant === 'toc');
    expect(toc).toBeTruthy();
    expect(syncedRowPdfIds(toc!)).toEqual(['p1']);
    expect(toc!.rows[0][0]).toContain('MCI');
  });

  it('leaves a locked index alone in stored media (print still overlays)', () => {
    const locked = withTableLocked(index([['LOCKED HAND', 'X']]), true);
    expect(isTableLocked(locked)).toBe(true);
    const media: SectionMedia = {
      images: [],
      tables: [locked],
      alerts: [],
      pdfs: [pdf('p1', 'New-Part-File.pdf')],
    };
    const next = mediaWithReconciledAttachIndex(media);
    // Locked table unchanged; a new unlocked index holds the derived row.
    expect(isTableLocked(next.tables[0])).toBe(true);
    expect(next.tables[0].rows).toEqual([['LOCKED HAND', 'X']]);
    const unlocked = next.tables.find((t) => t.variant === 'toc' && !isTableLocked(t));
    expect(unlocked).toBeTruthy();
    expect(syncedRowPdfIds(unlocked!)).toContain('p1');
  });
});

describe('hidden sections follow SECTION-PACKS exclusion', () => {
  it('withoutHiddenSections drops hidden-section pdfs (Index lives with the section)', () => {
    const map = {
      s8: {
        images: [],
        tables: [index([['Visible hand', 'X']])],
        alerts: [],
        pdfs: [pdf('vis', 'Vis-Part-One.pdf')],
      },
      s9: {
        images: [],
        tables: [index([['Hidden hand', 'X']])],
        alerts: [],
        pdfs: [pdf('hid', 'Hid-Part-Two.pdf')],
      },
    };
    const visible = withoutHiddenSections(map, { ...emptySectionOverrides(), hidden: ['s9'] });
    expect(visible.s8?.pdfs?.map((p) => p.id)).toEqual(['vis']);
    expect(visible.s9).toBeUndefined();
  });

  it('print HTML for a hidden section is omitted so its Index rows do not appear', () => {
    // Minimal FB-like ctx: hide s9; only s8 content should print its index lines.
    const mediaMap = {
      s8: mediaWithReconciledAttachIndex({
        images: [],
        tables: [index([['Hand S8', 'X']])],
        alerts: [],
        pdfs: [pdf('p8', 'MCI-S8-Cutsheet.pdf')],
      }),
      s9: mediaWithReconciledAttachIndex({
        images: [],
        tables: [index([['Hand S9', 'X']])],
        alerts: [],
        pdfs: [pdf('p9', 'MCI-S9-Cutsheet.pdf')],
      }),
    };
    // Smoke: reconciled s9 has the derived label; after hiding, that media is gone from packs path.
    expect(mediaMap.s9.tables[0].rows.some((r) => /S9/.test(r[0]))).toBe(true);
    const visible = withoutHiddenSections(mediaMap, { ...emptySectionOverrides(), hidden: ['s9'] });
    expect(Object.keys(visible)).toEqual(['s8']);
  });
});

describe('print render: derived rows + no silent drop', () => {
  it('prints linked rows in pdfs[] order even when the stored table was empty of links', () => {
    const tbl = index([['OLD HAND', 'X']]);
    const pdfs = [pdf('z', 'ZZ-Part-Last.pdf'), pdf('a', 'AA-Part-First.pdf')];
    const html = renderSectionTableHtml(tbl, '#1565A3', undefined, undefined, pdfs);
    expect(html).toContain('OLD HAND');
    expect(html).toContain('data-pdf-id="z"');
    expect(html).toContain('data-pdf-id="a"');
    const zAt = html.indexOf('data-pdf-id="z"');
    const aAt = html.indexOf('data-pdf-id="a"');
    expect(zAt).toBeGreaterThan(-1);
    expect(aAt).toBeGreaterThan(zAt); // pdfs[] order preserved
  });
});
