// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFNumber, PDFRawStream, PDFRef, PDFString, decodePDFRawStream } from 'pdf-lib';
import { writeOmPdfBytes } from '@/lib/om-pdf-write';
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { emptyCover, defaultRevisionRows } from '@/lib/om-front-matter';
import { emptySectionOverrides } from '@/lib/om-section-overrides';
import { getOmTemplate } from '@/lib/om-template';
import { XREF_MISSING_TEXT } from '@/lib/om-xref';
import type { CustomSection } from '@/components/OmSectionInsert';

type Ctx = Parameters<typeof buildOmDocumentHtml>[0]['ctx'];
const ctx = { documentNumber: 'MCI-TRT-9999997-OMM-REV0', projectType: 'TRT', projectNumber: '9999997', docType: 'OMM', wetTemplateId: 'plh-goby' } as Ctx;
const tpl = getOmTemplate('TRT', { wetTemplateId: 'plh-goby', documentNumber: ctx.documentNumber });
const custom = { id: 'c9999997001', sectionNum: '8.1', title: 'Pump Datasheets ' + 'and Long Heading Words That Wrap Onto A Second Line '.repeat(2).trim(), level: 2, content: 'Pump datasheet notes.' } as CustomSection;

function html(fields: Record<string, string>, hidden: string[] = [], customSections: Record<number, CustomSection[]> = {}): string {
  return buildOmDocumentHtml({
    ctx,
    cover: emptyCover(),
    revisionRows: defaultRevisionRows(ctx),
    fields,
    fixed: tpl.fixed,
    customSections,
    mediaMap: {},
    sectionOverrides: { ...emptySectionOverrides(), hidden },
  });
}

async function write(h: string) {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-10-19T12:00:00Z'));
  try {
    return await writeOmPdfBytes(h, 'T', { loadSymbolFont: () => Promise.resolve(null) });
  } finally {
    vi.useRealTimers();
  }
}

type Link = { page: number; uri?: string; destPage?: number; destTop?: number };

/** Link annotations by page (1-based), with the page and top a /Dest points at, and each page's drawn strings with their baselines. */
async function inspect(bytes: Uint8Array) {
  const pdf = await PDFDocument.load(bytes);
  const pages = pdf.getPages();
  const pageNo = (ref: PDFRef) => pages.findIndex((p) => p.ref === ref) + 1;
  const links: Link[] = [];
  const text: { page: number; y: number; s: string }[] = [];
  pages.forEach((page, i) => {
    page.node.lookupMaybe(PDFName.of('Annots'), PDFArray)?.asArray().forEach((ref) => {
      const annot = pdf.context.lookup(ref, PDFDict);
      expect(annot.get(PDFName.of('Subtype'))).toBe(PDFName.of('Link'));
      const dest = annot.lookupMaybe(PDFName.of('Dest'), PDFArray);
      if (dest) {
        expect(dest.get(1)).toBe(PDFName.of('XYZ'));
        links.push({ page: i + 1, destPage: pageNo(dest.get(0) as PDFRef), destTop: (dest.lookup(3, PDFNumber) as PDFNumber).asNumber() });
      } else {
        const a = annot.lookup(PDFName.of('A'), PDFDict);
        links.push({ page: i + 1, uri: a.lookup(PDFName.of('URI'), PDFString).decodeText() });
      }
    });
    const contents = page.node.Contents();
    const refs = contents instanceof PDFArray ? contents.asArray() : [page.node.get(PDFName.of('Contents'))];
    refs.forEach((r) => {
      const ops = Buffer.from(decodePDFRawStream(pdf.context.lookup(r) as PDFRawStream).decode()).toString('latin1');
      for (const m of ops.matchAll(/1 0 0 1 [\d.]+ ([\d.]+) Tm\s*<([0-9A-Fa-f]*)> Tj/g)) {
        text.push({ page: i + 1, y: Number(m[1]), s: Buffer.from(m[2], 'hex').toString('latin1') });
      }
    });
  });
  return { links, text, pageCount: pages.length };
}

const headingAt = (text: { page: number; y: number; s: string }[], heading: string) => {
  const t = text.find((x) => x.s.startsWith(heading));
  if (!t) throw new Error('heading not drawn: ' + heading);
  return t;
};

describe('text PDF cross-references', () => {
  it('each reference is an internal link to the page and top of its heading, forward and back; URI links are unchanged', async () => {
    const h = html(
      {
        s1_2: [
          'Contact: [Support@motorcontrols.com](mailto:Support@motorcontrols.com)',
          'Phone: [+1 555 010 0199](tel:+15550100199)',
          'Web: [example.com](https://example.com/datasheets)',
        ].join('\n'),
        s6_1: 'See the datasheet in {xref:s8}, the pumps in {xref:c9999997001} and the contacts in {xref:s1_2}.',
        s8: 'Mechanical components.',
      },
      [],
      { 8: [custom] }
    );
    const { links, text } = await inspect(await write(h));
    expect(links.filter((l) => l.uri).map((l) => l.uri)).toEqual([
      'mailto:Support@motorcontrols.com',
      'tel:+15550100199',
      'https://example.com/datasheets',
    ]);
    const xrefs = links.filter((l) => l.destPage);
    expect(xrefs).toHaveLength(3);
    const from = headingAt(text, 'Section 6.1').page;
    const targets = [headingAt(text, 'Section 8.0'), headingAt(text, 'Section 8.1'), headingAt(text, 'Section 1.2')];
    xrefs.forEach((l, i) => {
      expect(l.page).toBeGreaterThanOrEqual(from);
      expect(l.destPage).toBe(targets[i].page);
      // XYZ top is the top of the heading line: baseline + font size (12 for 8.0, 11 for sub headings).
      expect(l.destTop! - targets[i].y).toBe(i === 0 ? 12 : 11);
    });
    // The 8.1 heading wraps; the link goes to its first line.
    expect(text.filter((t) => t.page === targets[1].page && t.y < targets[1].y && t.y > targets[1].y - 40).length).toBeGreaterThan(0);
    // 8.0 and 8.1 come after the referring section, 1.2 before it.
    const after = (t: { page: number; y: number }, f: { page: number; y: number }) => t.page > f.page || (t.page === f.page && t.y < f.y);
    const src = headingAt(text, 'Section 6.1');
    expect(after(targets[0], src) && after(targets[1], src) && !after(targets[2], src)).toBe(true);
  });

  it('a hidden or deleted target stays plain "[missing section reference]" text with no link', async () => {
    const h = html({ s6_1: 'Hidden {xref:s5_11} and deleted {xref:c0000000000}.', s5_11: 'Checklist.' }, ['s5_11']);
    const { links, text } = await inspect(await write(h));
    expect(links).toEqual([]);
    const words = text.map((t) => t.s).join(' ');
    expect(words.split(XREF_MISSING_TEXT.split(' ')[0]).length - 1).toBe(2);
  });

  it('only om-xref anchors become internal links; other # and unsafe hrefs stay text', async () => {
    const h =
      '<h2 class="om-major-heading"><span id="om-x-s8"></span>Section 8.0 Target</h2>' +
      '<p><a href="#om-x-s8">plain anchor</a> then <a class="om-xref" href="#om-x-s8">Section 8.0</a> ' +
      '<a class="om-xref" href="#om-x-nowhere">Section 9.0</a> <a class="om-xref" href="javascript:alert(1)">x</a></p>';
    const { links } = await inspect(await write(h));
    expect(links).toEqual([{ page: 1, destPage: 1, destTop: 792 - 54 - 10 }]);
  });
});
