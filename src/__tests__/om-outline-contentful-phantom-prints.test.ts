/**
 * Permanent: content on an outline entry that is missing from the printed TOC
 * is never silently dropped. Real render path (buildOmDocumentHtml).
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

const PUMP_ROWS = [
  'HIGH PRESSURE PUMP DATA',
  'HIGH PRESSURE PUMP O&M MANUAL',
  'MOTOR DATA SHEETS',
  'MOTOR O&M MANUAL',
  'ENERGY RECOVERY TURBOCHARGER DATA',
] as const;

function bodyHtml(book: Awaited<ReturnType<typeof printBook>>): string {
  return buildOmDocumentHtml({
    ctx: book.ctx as never,
    cover: book.cover,
    revisionRows: book.revisionRows,
    fields: book.fields,
    mediaMap: book.mediaMap,
    customSections: book.customSections as never,
    sectionOverrides: book.sectionOverrides || emptySectionOverrides(),
    fixed: book.fixed,
  });
}

describe('contentful outline gaps never drop from print', () => {
  for (const key of ['wsp-trt-blank', 'wsp-trt-default'] as const) {
    it(`${key}: phantom Section 7 attachment-index table rows print in body HTML`, async () => {
      const book = await printBook(PRINT_CASES[key]);
      const html = bodyHtml(book);
      expect(html, 'phantom heading').toMatch(/Section 7\.0 Section 7/);
      for (const row of PUMP_ROWS) {
        // Attachment-index titles escape & as &amp; in HTML.
        const inHtml = html.includes(row) || html.includes(row.replace(/&/g, '&amp;'));
        expect(inHtml, row).toBe(true);
      }
      // Printed TOC densifies Hardware to 7 — phantom is not a TOC L1 title.
      const tocTitles = [...html.matchAll(/data-toc-sec="7"[^>]*>[\s\S]*?<span class="toc-title"[^>]*>([^<]*)<\/span>/g)].map(
        (m) => m[1].trim()
      );
      expect(tocTitles.some((t) => /Hardware/i.test(t))).toBe(true);
      expect(tocTitles.some((t) => t === 'Section 7' || t === '')).toBe(false);
    });
  }

  it('synthetic phantom major with media (not in TOC) still prints its table text', () => {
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
    // Confirm 7 is a phantom gap (not in sectionGroups) and not an official TOC L1.
    expect(tpl.sectionGroups.some((g) => g.major === 7)).toBe(false);
    expect(tpl.officialToc.some((e) => e.level === 1 && String(e.num).split('.')[0] === '7')).toBe(
      false
    );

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

    expect(html).toMatch(/Section 7\.0 Section 7/);
    expect(html).toContain('SYNTHETIC PHANTOM ROW ALPHA');
    expect(html).toContain('SYNTHETIC PHANTOM ROW BETA');
  });
});
