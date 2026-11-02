// @vitest-environment jsdom
// VERT / Designer: single shared path — cover, then Revision History (own page), then TOC, then body.
// Cover has no revision table or footer; document number is its last block.
// Hard break-after lives on .om-page.om-cover; one-page clamp on .om-cover-clamp (no overflow on the break node).
import { describe, expect, it } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { emptyCover, type OmCoverData, type RevisionRow } from '@/lib/om-front-matter';
import { writeOmPdfBytes } from '@/lib/om-pdf-write';
import { getOmTemplate } from '@/lib/om-template';
import { emptySectionOverrides } from '@/lib/om-section-overrides';
import { buildPrintCss } from '@/lib/om-pdf-export';
import { brandTableBlue } from '@/lib/brand-logos';
import type { OmDocContext } from '@/lib/om-document-html';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const DIVS = ['PS', 'TRT', 'CP', 'FB', 'ENG'] as const;
const REV_COUNTS = [1, 5, 10, 15] as const;

const LONG_TITLE =
  'City of Extremely Long Project Site Name Municipal Water Reclamation Facility Pump Station Phase Two Expansion Project Title Line That Wraps';
const LONG_DESC =
  'Issued for construction review with a wrapping description that fills the revision cell across multiple lines when printed on Letter with the shared revision table.';
const TWO_LINE_TITLE =
  'Line One of Title That Should Wrap Onto Line Two Of The Cover Title Block For Order Stress';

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

function cover(title = 'Order Site', specs = '100 GPM'): OmCoverData {
  return { ...emptyCover(), projectTitle: title, systemSpecs: specs };
}

function rows(n: number, wrapDesc = false): RevisionRow[] {
  return Array.from({ length: n }, (_, i) => ({
    issue: i === 0 ? '0.1' : String(i),
    revision: i === 0 ? '0.1' : `${i}.0`,
    date: '10/29/2026',
    revisedSections: i % 2 === 0 ? '1.0, 2.0, 3.0' : '',
    description: wrapDesc || i === 0 ? LONG_DESC : `Revision ${i}`,
  }));
}

function buildHtml(
  div: (typeof DIVS)[number],
  opts: { revN?: number; title?: string; wrapDesc?: boolean } = {}
): string {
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
    cover: cover(opts.title ?? 'Order Site'),
    revisionRows: rows(opts.revN ?? 1, opts.wrapDesc),
    fields: { s1_1: 'Introduction body for order test.' },
    fixed: tpl.fixed,
    customSections: {},
    mediaMap: {},
    sectionOverrides: emptySectionOverrides(),
  });
}

function positions(html: string) {
  return {
    cover: html.indexOf('class="om-page om-cover"'),
    clamp: html.indexOf('class="om-cover-clamp"'),
    revision: html.indexOf('class="om-page om-revision"'),
    toc: html.indexOf('class="om-page om-toc"'),
    body: html.indexOf('<div class="om-body"'),
  };
}

async function pageTexts(bytes: Uint8Array): Promise<string[]> {
  const dir = mkdtempSync(path.join(tmpdir(), 'order-pdf-'));
  try {
    const pdf = path.join(dir, 't.pdf');
    writeFileSync(pdf, bytes);
    const doc = await PDFDocument.load(bytes);
    const out: string[] = [];
    for (let i = 1; i <= Math.min(doc.getPageCount(), 4); i++) {
      out.push(
        execFileSync('/usr/bin/pdftotext', ['-f', String(i), '-l', String(i), pdf, '-'], { encoding: 'utf8' })
      );
    }
    return out;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe('front-matter page order (every division)', () => {
  for (const div of DIVS) {
    it(`${div}: print HTML is cover → revision → TOC → document`, () => {
      const html = buildHtml(div);
      const p = positions(html);
      expect(p.cover).toBeGreaterThanOrEqual(0);
      expect(p.clamp).toBeGreaterThan(p.cover);
      expect(p.revision).toBeGreaterThan(p.clamp);
      expect(p.toc).toBeGreaterThan(p.revision);
      expect(p.body).toBeGreaterThan(p.toc);

      const coverHtml = html.slice(p.cover, p.revision);
      expect(coverHtml).toContain('om-cover-clamp');
      expect(coverHtml).toMatch(/page-break-after:\s*always/);
      expect(coverHtml).toMatch(/break-after:\s*page/);
      expect(coverHtml).not.toContain('Revision History');
      expect(coverHtml).not.toContain('revision-history');
      expect(coverHtml).not.toContain('om-page-footer');

      const lines = [...coverHtml.matchAll(/class="om-cover-line[^"]*"/g)].map((m) => m[0]);
      expect(lines.at(-1)).toContain('om-cover-number');
      expect(coverHtml).toContain(`MCI-${div}-9999997`);

      const revHtml = html.slice(p.revision, p.toc);
      expect(revHtml).toMatch(/Revision History|revision/i);
    });

    it(`${div}: shared print CSS keeps hard break on .om-cover and clamp on .om-cover-clamp`, () => {
      const css = buildPrintCss(brandTableBlue(div), div);
      expect(css).toMatch(/\.om-cover\s*\{[\s\S]*?break-after:\s*page/);
      expect(css).toMatch(/\.om-cover-clamp\s*\{[\s\S]*?overflow:\s*hidden/);
      expect(css).toMatch(/\.om-revision\s*\{[\s\S]*?break-before:\s*page/);
      expect(css).toMatch(/\.om-toc\s*\{[\s\S]*?break-before:\s*page/);
    });
  }
});

describe('shared path: revision table never on cover (text PDF)', () => {
  for (const div of DIVS) {
    for (const revN of REV_COUNTS) {
      it(`${div}: ${revN} revision(s), long wrap desc + 2-line title → rev starts page 2`, async () => {
        const html = buildHtml(div, { revN, title: TWO_LINE_TITLE, wrapDesc: true });
        expect(positions(html).cover).toBeGreaterThanOrEqual(0);
        const bytes = await writeOmPdfBytes(html, `Order-${div}-r${revN}`, {
          loadSymbolFont: () => Promise.resolve(null),
        });
        const pdf = await PDFDocument.load(bytes);
        expect(pdf.getPageCount()).toBeGreaterThanOrEqual(3);
        const texts = await pageTexts(bytes);
        expect(texts[0] || '').not.toMatch(/Revision History/i);
        expect(texts[1] || '').toMatch(/Revision History/i);
      });
    }
  }

  it('FB long title + 15 wrapping revisions stays cover → revision → TOC', async () => {
    const html = buildHtml('FB', { revN: 15, title: LONG_TITLE, wrapDesc: true });
    const bytes = await writeOmPdfBytes(html, 'Order-FB-long', {
      loadSymbolFont: () => Promise.resolve(null),
    });
    const texts = await pageTexts(bytes);
    expect(texts[0] || '').not.toMatch(/Revision History/i);
    expect(texts[1] || '').toMatch(/Revision History/i);
    expect((texts[2] || '') + (texts[3] || '')).toMatch(/Table of Contents|Contents/i);
  });
});

const CHROME = [
  process.env.CHROME_BIN,
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
  '/usr/bin/chromium',
].find((p): p is string => !!p && existsSync(p));

describe.runIf(!!process.env.CI || process.env.COVER_ORDER_CHROME === '1' || !!CHROME)(
  'shared path: Chrome print page order',
  () => {
    it('FB long-rev print PDF: cover p1, Revision History p2, TOC p3-or-p4', () => {
      if (!CHROME) throw new Error('No Chrome');
      const html = buildHtml('FB', { revN: 12, title: LONG_TITLE, wrapDesc: true });
      const css = buildPrintCss(brandTableBlue('FB'), 'FB');
      const doc = `<!doctype html><html><head><meta charset="utf-8"/><style>${css}</style></head>
<body><div id="om-root">${html}</div></body></html>`;
      const dir = mkdtempSync(path.join(tmpdir(), 'order-chrome-'));
      try {
        const htmlPath = path.join(dir, 'd.html');
        const pdfPath = path.join(dir, 'd.pdf');
        writeFileSync(htmlPath, doc);
        execFileSync(
          CHROME,
          [
            '--headless=old',
            '--no-sandbox',
            '--disable-gpu',
            '--disable-dev-shm-usage',
            '--no-pdf-header-footer',
            '--no-margins',
            `--print-to-pdf=${pdfPath}`,
            `file://${htmlPath}`,
          ],
          { stdio: ['ignore', 'pipe', 'pipe'], timeout: 90_000 }
        );
        const p1 = execFileSync('/usr/bin/pdftotext', ['-f', '1', '-l', '1', pdfPath, '-'], { encoding: 'utf8' });
        const p2 = execFileSync('/usr/bin/pdftotext', ['-f', '2', '-l', '2', pdfPath, '-'], { encoding: 'utf8' });
        const p3 = execFileSync('/usr/bin/pdftotext', ['-f', '3', '-l', '3', pdfPath, '-'], { encoding: 'utf8' });
        const p4 = execFileSync('/usr/bin/pdftotext', ['-f', '4', '-l', '4', pdfPath, '-'], { encoding: 'utf8' });
        expect(p1).not.toMatch(/Revision History/i);
        expect(p2).toMatch(/Revision History/i);
        // Body 13 may keep Issue Legend on p3 and push TOC to p4 (text-PDF sibling already allows p3|p4).
        expect(p3 + p4).toMatch(/Table of Contents|Contents/i);
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    });
  }
);
