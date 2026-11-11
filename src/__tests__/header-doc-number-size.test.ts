// @vitest-environment jsdom
// Header document number is 11 pt in every O&M builder and book type:
// the builder HTML (pageHeaderHtml) and the print CSS used by the print
// dialog and server Publish (running thead header + revision/TOC header).
import { describe, expect, it } from 'vitest';
import { PDFDocument, PDFName, PDFRawStream, PDFRef, decodePDFRawStream } from 'pdf-lib';
import { HEADER_DOC_NUMBER_PT, brandTableBlue } from '@/lib/brand-logos';
import { pageHeaderHtml } from '@/lib/om-front-matter';
import { buildPrintCss } from '@/lib/om-pdf-export';
import { writeOmPdfBytes } from '@/lib/om-pdf-write';

/** Builders / book types VERT named, plus the other live builders so a per-type branch cannot hide. */
const TYPES: { name: string; projectType: string; documentNumber: string; wetTemplateId?: string }[] = [
  { name: 'PS', projectType: 'PS', documentNumber: 'MCI-PS-9999997-OMM-REV0' },
  { name: 'FB', projectType: 'FB', documentNumber: 'MCI-FB-9999997-OMM-REV0' },
  { name: 'TRT', projectType: 'TRT', documentNumber: 'MCI-TRT-9999997-OMM-REV0' },
  { name: 'WET', projectType: 'TRT', documentNumber: 'MCI-TRT-9999997-OMM-REV0', wetTemplateId: 'plh-goby' },
  { name: 'RO', projectType: 'TRT', documentNumber: 'MCI-TRT-9999997-OMM-REV0', wetTemplateId: 'ro-omm' },
  { name: 'CP', projectType: 'CP', documentNumber: 'MCI-CP-9999997-OMM-REV0' },
  { name: 'custom', projectType: 'custom', documentNumber: 'MCI-PS-9999997-CUSTOM-OMM-REV0' },
  { name: 'ENG', projectType: 'ENG', documentNumber: 'MCI-ENG-9999997-OMM-REV0' },
];

const SIZE = `${HEADER_DOC_NUMBER_PT}pt`;

async function backupPdfText(bytes: Uint8Array): Promise<string> {
  const pdf = await PDFDocument.load(bytes);
  const parts: string[] = [];
  pdf.getPages().forEach((page) => {
    const contents = page.node.get(PDFName.of('Contents'));
    const refs = contents instanceof PDFRef ? [contents] : (pdf.context.lookup(contents) as unknown as { asArray(): PDFRef[] }).asArray();
    refs.forEach((r) => {
      const ops = Buffer.from(decodePDFRawStream(pdf.context.lookup(r) as PDFRawStream).decode()).toString('latin1');
      for (const m of ops.matchAll(/<([0-9A-Fa-f]*)> Tj/g)) parts.push(Buffer.from(m[1], 'hex').toString('latin1'));
    });
  });
  return parts.join(' ');
}


function inlineDocNumberSize(html: string): string | undefined {
  const block = html.match(/class="om-doc-number" style="([^"]*)"/);
  return block?.[1].match(/font-size:([^;]+)/)?.[1];
}

function ruleFontSize(css: string, marker: string): string | undefined {
  const at = css.indexOf(marker);
  if (at < 0) return undefined;
  const open = css.indexOf('{', at);
  const close = css.indexOf('}', open);
  if (open < 0 || close < 0) return undefined;
  return css.slice(open, close).match(/font-size:\s*([^;!]+)/)?.[1].trim();
}

describe('header document number size', () => {
  it('is the shared 11 pt token', () => {
    expect(HEADER_DOC_NUMBER_PT).toBe(11);
    expect(SIZE).toBe('11pt');
  });

  for (const t of TYPES) {
    it(`${t.name}: builder header, print CSS, and revision/TOC header are 11pt`, () => {
      const header = pageHeaderHtml(t.projectType, t.documentNumber, t.wetTemplateId);
      expect(inlineDocNumberSize(header)).toBe(SIZE);
      expect(header).toContain(`font-size:${SIZE}`);
      expect(header).not.toMatch(/om-doc-number"[^>]*font-size:8px/);
      expect(header).not.toMatch(/om-doc-number"[^>]*font-size:7\.5px/);

      const css = buildPrintCss(brandTableBlue(t.projectType), t.projectType);
      expect(ruleFontSize(css, '#om-root .om-doc-number')).toBe(SIZE);
      expect(ruleFontSize(css, '.om-print-thead-header .om-doc-number')).toBe(SIZE);
      expect(css).toContain(`font-size: ${SIZE} !important`);
      expect(css).not.toMatch(/om-print-thead-header[\s\S]{0,400}font-size:\s*7\.5px/);
      expect(css).not.toMatch(/om-doc-number[\s\S]{0,200}font-size:\s*8px/);
    });
  }

  it('every book type shares the same header size (no per-type branch)', () => {
    const sizes = TYPES.map((t) => ({
      name: t.name,
      inline: inlineDocNumberSize(pageHeaderHtml(t.projectType, t.documentNumber, t.wetTemplateId)),
      root: ruleFontSize(buildPrintCss(brandTableBlue(t.projectType), t.projectType), '#om-root .om-doc-number'),
      thead: ruleFontSize(buildPrintCss(brandTableBlue(t.projectType), t.projectType), '.om-print-thead-header .om-doc-number'),
    }));
    for (const s of sizes) {
      expect(s, s.name).toMatchObject({ inline: SIZE, root: SIZE, thead: SIZE });
    }
  });

  it('the text/backup PDF does not draw the running header doc number', async () => {
    const num = 'MCI-PS-9999997-HDRSIZE-OMM-REV0';
    const html = pageHeaderHtml('PS', num) + '<p>Backup body text.</p>';
    const bytes = await writeOmPdfBytes(html, 'T', { loadSymbolFont: () => Promise.resolve(null) });
    const text = await backupPdfText(bytes);
    expect(text).toContain('Backup body text.');
    expect(text).not.toContain('HDRSIZE');
    expect(text).not.toContain(num);
  });
});
