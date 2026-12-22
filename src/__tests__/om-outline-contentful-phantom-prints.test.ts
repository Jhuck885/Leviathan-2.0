/**
 * Permanent: content keyed on an outline gap (WSP s7) is never dropped — it
 * prints under the densified owner (Hardware). No phantom gap heading.
 *
 * @vitest-environment node
 */
import { describe, expect, it } from 'vitest';
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { getOmTemplate } from '@/lib/om-template';
import { emptyCover, defaultRevisionRows } from '@/lib/om-front-matter';
import { emptySectionOverrides } from '@/lib/om-section-overrides';
import { PRINT_CASES, printBook } from './fixtures/builder-print-cases';
import { emptyMedia, type MediaMap } from '@/lib/om-media';
import { createWetS7AttachmentIndex } from '@/lib/om-presets/wet-attachment-index';
import { createS7AttachmentIndex } from '@/lib/om-presets/ftx-attachment-index';

const PUMP_ROWS = [
  'HIGH PRESSURE PUMP DATA',
  'HIGH PRESSURE PUMP O&M MANUAL',
  'MOTOR DATA SHEETS',
  'MOTOR O&M MANUAL',
  'ENERGY RECOVERY TURBOCHARGER DATA',
] as const;

function bodyHtml(book: Awaited<ReturnType<typeof printBook>>, mediaMap?: MediaMap): string {
  return buildOmDocumentHtml({
    ctx: book.ctx as never,
    cover: book.cover,
    revisionRows: book.revisionRows,
    fields: book.fields,
    mediaMap: mediaMap ?? book.mediaMap,
    customSections: book.customSections as never,
    sectionOverrides: book.sectionOverrides || emptySectionOverrides(),
    fixed: book.fixed,
  });
}

/** Slice the Hardware major block (shown as 7.0 on WSP). */
function hardwareBlock(html: string): string {
  // Print majors use <h2 class="om-major-heading" data-sec="N">.
  const m = html.match(
    /<h2[^>]*data-sec="7"[^>]*>[\s\S]*?Hardware[\s\S]*?(?=<h2[^>]*data-sec="|$)/i
  );
  return m ? m[0] : '';
}

describe('outline-gap media prints under densified Hardware', () => {
  for (const key of ['wsp-trt-blank', 'wsp-trt-default'] as const) {
    it(`${key}: s7 pump rows under 7.0 Hardware; no phantom Section 7`, async () => {
      const book = await printBook(PRINT_CASES[key]);
      // Stored gap media on s7 (fresh WSP books no longer receive stray O&M indexes on open).
      const gapMedia: MediaMap = {
        ...book.mediaMap,
        s7: { ...emptyMedia(), tables: [createWetS7AttachmentIndex()] },
      };
      const html = bodyHtml(book, gapMedia);
      expect(html, 'no phantom').not.toMatch(/Section 7\.0 Section 7/);
      const block = hardwareBlock(html);
      expect(block, 'Hardware block present').toMatch(/Hardware/i);
      for (const row of PUMP_ROWS) {
        const inHtml = block.includes(row) || block.includes(row.replace(/&/g, '&amp;'));
        expect(inHtml, row).toBe(true);
      }
    });
  }

  it('wsp-ps-blank: FTX s7 UL LISTING rows under 7.0 Hardware when seeded on gap', async () => {
    const book = await printBook(PRINT_CASES['wsp-ps-blank']);
    // Existing-book path: force media on gap key s7 (as stored books do).
    const gapMedia: MediaMap = {
      ...book.mediaMap,
      s7: {
        ...emptyMedia(),
        tables: [createS7AttachmentIndex()],
      },
    };
    // Clear any already-remapped copy on s8 so we prove absorb from s7.
    const s8tables = (gapMedia.s8?.tables || []).filter(
      (t) => !(t.title || '').toLowerCase().includes('ul listing') && !(t.rows || []).some((r) =>
        String(r[0] || '').includes('UL LISTING')
      )
    );
    gapMedia.s8 = { ...emptyMedia(), ...gapMedia.s8, tables: s8tables };

    const html = bodyHtml(book, gapMedia);
    expect(html).not.toMatch(/Section 7\.0 Section 7/);
    const block = hardwareBlock(html);
    expect(block).toMatch(/UL LISTING/i);
  });

  it('existing stored book: mediaMap.s7 on gap absorbs under Hardware (TRT rows)', async () => {
    const book = await printBook(PRINT_CASES['wsp-trt-blank']);
    const stored: MediaMap = {
      // Only gap key — simulates legacy draft that never remapped on save.
      s7: {
        ...emptyMedia(),
        tables: [createWetS7AttachmentIndex()],
      },
    };
    const html = bodyHtml(book, stored);
    expect(html).not.toMatch(/Section 7\.0 Section 7/);
    const block = hardwareBlock(html);
    for (const row of PUMP_ROWS) {
      const inHtml = block.includes(row) || block.includes(row.replace(/&/g, '&amp;'));
      expect(inHtml, row).toBe(true);
    }
  });

  it('synthetic gap media (not in TOC) still prints under Hardware, never dropped', () => {
    const ctx = {
      documentNumber: 'MCI-TRT-9999997-WSP-REV0',
      projectType: 'TRT',
      projectNumber: '9999997',
      client: 'T',
      description: 'T',
      docType: 'WSP',
      wspTemplateId: 'wsp-trt-blank',
      revision: '0',
      revisionLabel: 'REV0',
    };
    const tpl = getOmTemplate('TRT', ctx as never);
    expect(tpl.sectionGroups.some((g) => g.major === 7)).toBe(false);

    const mediaMap: MediaMap = {
      s7: {
        ...emptyMedia(),
        tables: [
          {
            id: 'tbl_synth_phantom7',
            title: '',
            headers: ['Attachment / Document', 'Page'],
            colWidths: [88, 12],
            variant: 'toc',
            rows: [
              ['SYNTHETIC PHANTOM ROW ALPHA', 'X'],
              ['SYNTHETIC PHANTOM ROW BETA', 'X'],
            ],
          },
        ],
      },
    };

    const html = buildOmDocumentHtml({
      ctx: ctx as never,
      cover: emptyCover(),
      revisionRows: defaultRevisionRows(ctx as never),
      fields: Object.fromEntries(tpl.fixed.map(([id]) => [id, ''] as const)),
      mediaMap,
      customSections: {},
      sectionOverrides: emptySectionOverrides(),
      fixed: tpl.fixed,
    });

    expect(html).not.toMatch(/Section 7\.0 Section 7/);
    expect(html).toContain('SYNTHETIC PHANTOM ROW ALPHA');
    expect(html).toContain('SYNTHETIC PHANTOM ROW BETA');
    const block = hardwareBlock(html);
    expect(block).toContain('SYNTHETIC PHANTOM ROW ALPHA');
  });
});
