// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { normalizePrintLigatures } from '@/lib/om-print-ligatures';
import { printText, sanitizePrintForAcrobat } from '@/lib/om-print-acrobat';
import { writeOmPdfBytes } from '@/lib/om-pdf-write';
import { wrapPrintDocument } from '@/lib/om-chromium-pdf';
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { emptyCover, defaultRevisionRows } from '@/lib/om-front-matter';
import { emptySectionOverrides } from '@/lib/om-section-overrides';
import { getOmTemplate } from '@/lib/om-template';
import type { MediaMap, SectionMedia } from '@/lib/om-media';

const LIGS = ['\uFB00', '\uFB01', '\uFB02', '\uFB03', '\uFB04', '\uFB05', '\uFB06'];
const PLAIN = ['ff', 'fi', 'fl', 'ffi', 'ffl', 'st', 'st'];
const LIG_RE = /[\uFB00-\uFB06]/;

/** "di<ff>erential <fi>lter ..." with every ligature once, tagged so each spot is easy to find. */
const lig = (tag: string) => LIGS.map((c, i) => `${tag}${i}di${c}erential`).join(' ');
const plain = (tag: string) => PLAIN.map((c, i) => `${tag}${i}di${c}erential`).join(' ');

type Opts = Parameters<typeof buildOmDocumentHtml>[0];

function manual(withLigatures: boolean): string {
  const t = (tag: string) => (withLigatures ? lig(tag) : plain(tag));
  const ctx = {
    documentNumber: 'MCI-TRT-9999998-OMM-REV0',
    projectType: 'TRT',
    docType: 'OMM',
    docTypeName: 'O&M Manual',
    revision: '0',
    revisionLabel: 'REV0',
    wetTemplateId: 'blank',
    blankDocument: true,
  } as Opts['ctx'];
  const tpl = getOmTemplate('TRT', { wetTemplateId: 'blank', blankDocument: true, documentNumber: ctx.documentNumber, docType: 'OMM' });
  const media = (m: Partial<SectionMedia>): SectionMedia => ({ images: [], tables: [], alerts: [], ...m });
  const mediaMap = {
    c11: media({
      tables: [{ id: 't1', title: `Table ${t('tt')}`, headers: [`Head ${t('th')}`], rows: [[`Cell ${t('tc')}`]], colWidths: [100], variant: 'grid' }],
      alerts: [{ id: 'a1', type: 'WARNING', message: `Alert ${t('al')}` }],
      images: [{ id: 'im1', dataUrl: 'data:image/png;base64,' + 'A'.repeat(100), caption: `Cap ${t('fc')}` }],
    }),
  } as MediaMap;
  return buildOmDocumentHtml({
    ctx,
    cover: { ...emptyCover(), projectTitle: `Cover ${t('cv')}` },
    revisionRows: defaultRevisionRows(ctx),
    fields: {},
    fixed: tpl.fixed,
    customSections: {
      1: [
        { id: 'c11', sectionNum: '1.1', title: `Heading ${t('hd')}`, content: `Body ${t('bd')}`, level: 2 },
        { id: 'c12', sectionNum: '1.2', title: 'Pumps', content: 'Pump text', level: 2, insertAfter: '1.1' },
      ],
    } as Opts['customSections'],
    mediaMap,
    sectionOverrides: emptySectionOverrides(),
  });
}

function sanitized(html: string): string {
  const doc = document.implementation.createHTMLDocument('');
  doc.body.innerHTML = `<div id="om-root">${html}</div>`;
  sanitizePrintForAcrobat(doc);
  return doc.body.innerHTML;
}

describe('normalizePrintLigatures', () => {
  it('spells out all seven ligatures and leaves other text alone', () => {
    LIGS.forEach((c, i) => expect(normalizePrintLigatures(`di${c}er${c}`)).toBe(`di${PLAIN[i]}er${PLAIN[i]}`));
    const other = 'Pump \u2192 2, 40\u00B0, \u201cquoted\u201d, caf\u00e9, \uFB07 \uFAFF';
    expect(normalizePrintLigatures(other)).toBe(other);
    expect(normalizePrintLigatures('')).toBe('');
  });
});

describe('buildOmDocumentHtml prints pasted ligatures as letters', () => {
  const html = manual(true);

  it('has no ligature characters left anywhere in the document', () => {
    expect(html).not.toMatch(LIG_RE);
  });

  it.each([
    ['cover', 'cv'],
    ['heading (and its TOC line)', 'hd'],
    ['body paragraph', 'bd'],
    ['table title', 'tt'],
    ['table header', 'th'],
    ['table cell', 'tc'],
    ['alert', 'al'],
    ['figure caption', 'fc'],
  ])('%s', (_name, tag) => {
    expect(html).toContain(plain(tag));
    if (tag === 'hd') expect(html.split(plain('hd')).length - 1).toBeGreaterThanOrEqual(2);
  });

  it('matches the same book typed with plain letters', () => {
    expect(html).toBe(manual(false));
  });

  it('still prints as letters after the Generate PDF Acrobat sanitize step', () => {
    const out = sanitized(html);
    expect(out).not.toMatch(LIG_RE);
    for (const tag of ['cv', 'hd', 'bd', 'tc', 'al', 'fc']) expect(out).toContain(plain(tag));
  });
});

describe('other print paths', () => {
  it('printText spells ligatures out instead of turning them into spaces', () => {
    expect(printText(lig('x'))).toBe(plain('x'));
  });

  it('server Chromium publish document spells ligatures out in body and title', () => {
    const doc = wrapPrintDocument({ title: `T ${lig('ti')}`, printCss: '', bodyHtml: `<p>${lig('pb')}</p>`, assertImagesInlined: false });
    expect(doc).not.toMatch(LIG_RE);
    expect(doc).toContain(`<title>T ${plain('ti')}</title>`);
    expect(doc).toContain(`<p>${plain('pb')}</p>`);
  });

  it('backup text PDF draws ligatures as letters', async () => {
    const bytes = await writeOmPdfBytes(`<div id="om-root"><p>${lig('bk')}</p></div>`, `Title ${lig('bt')}`);
    const pdf = await PDFDocument.load(bytes);
    expect(pdf.getTitle()).toBe(`Title ${plain('bt')}`);
    const { execFileSync } = await import('node:child_process');
    const { writeFileSync, mkdtempSync } = await import('node:fs');
    const { join } = await import('node:path');
    const dir = mkdtempSync('/tmp/lig-');
    writeFileSync(join(dir, 'b.pdf'), bytes);
    const text = execFileSync('pdftotext', [join(dir, 'b.pdf'), '-']).toString();
    expect(text.replace(/\s+/g, ' ')).toContain(plain('bk'));
  });
});
