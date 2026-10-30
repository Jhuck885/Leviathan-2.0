// @vitest-environment jsdom
// VERT / Designer rev1.1: every builder → cover, then Revision History (own page), then TOC, then the document.
// Cover has no revision table or footer; document number is its last block.
import { describe, expect, it } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { emptyCover, type OmCoverData, type RevisionRow } from '@/lib/om-front-matter';
import { writeOmPdfBytes } from '@/lib/om-pdf-write';
import { getOmTemplate } from '@/lib/om-template';
import { emptySectionOverrides } from '@/lib/om-section-overrides';
import type { OmDocContext } from '@/lib/om-document-html';

const DIVS = ['PS', 'TRT', 'CP', 'FB', 'ENG'] as const;

function ctxFor(div: (typeof DIVS)[number]): OmDocContext {
  const base: OmDocContext = {
    documentNumber: `MCI-${div}-9999997-OMM-REV0.1`,
    projectType: div,
    projectNumber: '9999997',
    client: 'Order Test',
    description: 'Page order',
    docType: 'OMM',
    docTypeName: 'O&M Manual',
    revision: '0.1',
    revisionLabel: 'Issued for review',
  };
  if (div === 'TRT') return { ...base, wetTemplateId: 'plh-goby' };
  if (div === 'PS' || div === 'FB' || div === 'ENG' || div === 'CP') {
    return { ...base, psTemplateId: 'blank', blankDocument: true };
  }
  return base;
}

function cover(): OmCoverData {
  return { ...emptyCover(), projectTitle: 'Order Site', systemSpecs: '100 GPM' };
}

function rows(): RevisionRow[] {
  return [
    {
      issue: '0.1',
      revision: '0.1',
      date: '10/29/2026',
      revisedSections: '',
      description: 'Issued for review',
    },
  ];
}

function buildHtml(div: (typeof DIVS)[number]): string {
  const ctx = ctxFor(div);
  const tpl = getOmTemplate(ctx.projectType, {
    wetTemplateId: ctx.wetTemplateId,
    psTemplateId: (ctx as { psTemplateId?: string }).psTemplateId,
    documentNumber: ctx.documentNumber,
    docType: ctx.docType,
    blankDocument: ctx.blankDocument,
  } as never);
  return buildOmDocumentHtml({
    ctx,
    cover: cover(),
    revisionRows: rows(),
    fields: { s1_1: 'Introduction body for order test.' },
    fixed: tpl.fixed,
    customSections: {},
    mediaMap: {},
    sectionOverrides: emptySectionOverrides(),
  });
}

/** Positions of the four front-matter blocks in print HTML. */
function positions(html: string) {
  return {
    cover: html.indexOf('class="om-page om-cover"'),
    revision: html.indexOf('class="om-page om-revision"'),
    toc: html.indexOf('class="om-page om-toc"'),
    body: html.indexOf('<div class="om-body"'),
  };
}

describe('front-matter page order (every division)', () => {
  for (const div of DIVS) {
    it(`${div}: print HTML is cover → revision → TOC → document`, () => {
      const html = buildHtml(div);
      const p = positions(html);
      expect(p.cover).toBeGreaterThanOrEqual(0);
      expect(p.revision).toBeGreaterThan(p.cover);
      expect(p.toc).toBeGreaterThan(p.revision);
      expect(p.body).toBeGreaterThan(p.toc);

      // Cover slice has no revision table / footer.
      const coverHtml = html.slice(p.cover, p.revision);
      expect(coverHtml).not.toContain('Revision History');
      expect(coverHtml).not.toContain('revision-history');
      expect(coverHtml).not.toContain('om-page-footer');

      // Document number is the last om-cover-line on the cover.
      const lines = [...coverHtml.matchAll(/class="om-cover-line[^"]*"/g)].map((m) => m[0]);
      expect(lines.at(-1)).toContain('om-cover-number');
      expect(coverHtml).toContain(`MCI-${div}-9999997`);

      // Revision page is present and not merged into cover.
      const revHtml = html.slice(p.revision, p.toc);
      expect(revHtml).toMatch(/Revision History|revision/i);
    });

    it(`${div}: text PDF keeps cover then revision then TOC as separate pages`, async () => {
      const html = buildHtml(div);
      const bytes = await writeOmPdfBytes(html, `Order-${div}`, {
        loadSymbolFont: () => Promise.resolve(null),
      });
      const pdf = await PDFDocument.load(bytes);
      // om-page breaks: cover, revision, TOC each own a page (body may add more).
      expect(pdf.getPageCount()).toBeGreaterThanOrEqual(3);
    });
  }
});
