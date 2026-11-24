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
    expect(keeps).toEqual({ count: 9, heading: 'Section 1', listed: false });
    expect(headings(after)).toContain(`Section ${MAJOR}.0 ${keeps.heading}`);
    // ...and the TOC has no line for it (nothing numbered 1.0); the added sections list from 1.1.
    expect(toc(after).some((t) => t.num === `${MAJOR}.0`)).toBe(false);
    expect(under(after)[0]).toEqual({ num: '1.1', line: '1.1Purpose' });
    // Level-3 added sections that sat under the template 1.3 now list under the added 1.2 (as on main).
    expect(under(after).map((t) => t.num).slice(1, 9)).toEqual(['1.2', '1.2.1', '1.2.2', '1.2.3', '1.2.4', '1.2.5', '1.2.6', '1.2.7']);
    // The confirm: "Delete Section 1.0 and its 3 subsections?" = the template subsections that go.
    expect(majorSubsectionCount(tpl.fixed, MAJOR, book.sectionOverrides)).toBe(3);
  }, 60_000);

  it('with an added level-1 section under the major, that section is the heading: printed and listed in the TOC', async () => {
    const book = (await printBook(PRINT_CASES['trt-ro-preset'])) as unknown as {
      ctx: Record<string, unknown> & { sectionOverrides?: { hidden?: string[] } };
      sectionOverrides?: { hidden?: string[] };
      customSections: Record<number, { id: string; title: string; box?: boolean; level?: number; sectionNum?: string }[]>;
    };
    const list = book.customSections[MAJOR];
    book.customSections = { ...book.customSections, [MAJOR]: [{ ...list[0], id: 'l1', title: 'Site Notes', level: 1, sectionNum: '1' }, ...list] };
    const tpl = getOmTemplate('TRT', book.ctx as never);
    const ids = idsForMajor(tpl.fixed, MAJOR);
    const hidden = [...(book.sectionOverrides?.hidden || []), ...ids];
    const after = buildOmDocumentHtml({
      ...book,
      sectionOverrides: { ...book.sectionOverrides, hidden },
      ctx: { ...book.ctx, sectionOverrides: { ...book.ctx.sectionOverrides, hidden } },
    } as never);
    const keeps = majorDeleteKeeps({ tpl, customSections: book.customSections, sectionOverrides: book.sectionOverrides || {} } as never, MAJOR, ids);
    expect(keeps).toEqual({ count: 10, heading: 'Site Notes', listed: true });
    expect(headings(after)).toContain(`Section ${MAJOR}.0 Site Notes`);
    expect(toc(after).find((t) => t.num === `${MAJOR}.0`)?.line).toBe('1.0Site Notes');
  }, 60_000);
});
