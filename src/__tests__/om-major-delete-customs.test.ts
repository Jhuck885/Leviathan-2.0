// @vitest-environment jsdom
// What a template major's Delete removes, so the count its confirm names matches: hideIds(idsForMajor)
// hides the major and its template sections only (idsForMajor returns template ids). Custom sections
// filed under that major stay in the book: on the canvas (om-major-bar-delete.test.ts), in the TOC and
// in print, renumbered under the major's number. So the confirm counts the template subsections still
// in the book, never custom ones.
import { describe, expect, it } from 'vitest';
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { getOmTemplate } from '@/lib/om-template';
import { idsForMajor, majorSubsectionCount } from '@/lib/om-hide-sections';
import { majorDeleteKeeps } from '@/lib/om-major-headings';
import { PRINT_CASES, printBook } from './fixtures/builder-print-cases';

const MAJOR = 1;
const doc = (html: string) => new DOMParser().parseFromString(html, 'text/html');
const clean = (e: Element) => (e.textContent || '').replace(/\s+/g, ' ').trim();
const toc = (html: string) => [...doc(html).querySelectorAll('.om-toc .toc-line')].map((e) => ({ num: clean(e.querySelector('.toc-num')!), line: clean(e) }));
const titleOf = (t: { num: string; line: string }) => t.line.slice(t.num.length);
const headings = (html: string) => [...doc(html).querySelectorAll('h2,h3,h4,h5')].map(clean);

describe('deleting a template major (RO Template book: 3 template subsections and 9 custom sections under 1.0)', () => {
  it('canvas aside, TOC and print: the template sections go, the custom ones stay (renumbered); the confirm counts the 3 that go', async () => {
    const book = (await printBook(PRINT_CASES['trt-ro-preset'])) as unknown as {
      ctx: Record<string, unknown> & { sectionOverrides?: { hidden?: string[] } };
      sectionOverrides?: { hidden?: string[] };
      customSections: Record<number, { id: string; title: string; box?: boolean }[]>;
    };
    const tpl = getOmTemplate('TRT', book.ctx as never);
    const customs = (book.customSections[MAJOR] || []).filter((c) => !c.box).map((c) => c.title);
    expect(customs).toHaveLength(9);
    const hidden = [...(book.sectionOverrides?.hidden || []), ...idsForMajor(tpl.fixed, MAJOR)];
    const before = buildOmDocumentHtml(book as never);
    const after = buildOmDocumentHtml({
      ...book,
      sectionOverrides: { ...book.sectionOverrides, hidden },
      ctx: { ...book.ctx, sectionOverrides: { ...book.ctx.sectionOverrides, hidden } },
    } as never);
    const under = (h: string) => toc(h).filter((t) => t.num.startsWith(MAJOR + '.'));
    const afterTitles = under(after).map(titleOf);
    const gone = under(before).map(titleOf).filter((t) => !afterTitles.includes(t));
    // Gone from the TOC: the major, its 3 template subsections, and the 2 group headings over them.
    expect(gone).toEqual(['Introduction', 'Safety Information', 'Operation', 'Warranty and Limitations', 'Limitation of Liability', 'Exclusions']);
    // Every custom section under the major is still in the TOC and printed as a section heading.
    for (const c of customs) {
      expect(afterTitles).toContain(c);
      expect(headings(after).some((h) => h.endsWith(' ' + c))).toBe(true);
    }
    // Template headings that went are not printed either.
    const printedUnder = headings(after).filter((h) => h.startsWith(`Section ${MAJOR}.`));
    for (const t of ['Operation', 'Limitation of Liability', 'Exclusions']) expect(printedUnder.some((h) => h.endsWith(' ' + t))).toBe(false);
    // The heading they then sit under, as printed, is the one the confirm names.
    const keeps = majorDeleteKeeps({ tpl, customSections: book.customSections, sectionOverrides: book.sectionOverrides || {} } as never, MAJOR, idsForMajor(tpl.fixed, MAJOR));
    expect(keeps).toEqual({ count: 9, heading: 'Section 1' });
    expect(headings(after)).toContain(`Section ${MAJOR}.0 ${keeps.heading}`);
    // The confirm: "Delete Section 1.0 and its 3 subsections?" = the template subsections that go.
    expect(majorSubsectionCount(tpl.fixed, MAJOR, book.sectionOverrides)).toBe(3);
  }, 60_000);
});
