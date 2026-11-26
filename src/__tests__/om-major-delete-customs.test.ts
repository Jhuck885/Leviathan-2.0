// @vitest-environment jsdom
// What a template major's Delete removes, so the count its confirm names matches: hideIds(idsForMajor)
// hides the major and its template sections only (idsForMajor returns template ids). Custom sections
// filed under that major stay in the book: on the canvas (om-major-bar-delete.test.ts), in the TOC and
// in print, renumbered under the major's number. So the confirm counts the template subsections still
// in the book, never custom ones.
import { describe, expect, it, vi } from 'vitest';
import { confirmRemoveTemplateSection } from '@/components/OmFieldBlock';
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { getOmTemplate } from '@/lib/om-template';
import { idsForMajor, majorSubsectionCount } from '@/lib/om-hide-sections';
import { majorDeleteKeeps } from '@/lib/om-major-headings';
import { PRINT_CASES, printBook } from './fixtures/builder-print-cases';

const MAJOR = 1;
type CS = { id: string; title: string; box?: boolean; page?: boolean; level?: number; sectionNum?: string };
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
    expect(keeps).toMatchObject({ count: 9, heading: 'Section 1', listed: false });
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
    expect(keeps).toMatchObject({ count: 10, heading: 'Site Notes', listed: true });
    expect(headings(after)).toContain(`Section ${MAJOR}.0 Site Notes`);
    expect(toc(after).find((t) => t.num === `${MAJOR}.0`)?.line).toBe('1.0Site Notes');
  }, 60_000);

  /** The RO book with its 1.0 added sections changed by `mut`, after 1.0's Delete: print/TOC headings and the confirm data. */
  const afterDelete = async (mut: (l: CS[]) => CS[]) => {
    const book = (await printBook(PRINT_CASES['trt-ro-preset'])) as unknown as {
      ctx: Record<string, unknown> & { sectionOverrides?: { hidden?: string[] } };
      sectionOverrides?: { hidden?: string[] };
      customSections: Record<number, CS[]>;
    };
    book.customSections = { ...book.customSections, [MAJOR]: mut(book.customSections[MAJOR]) };
    const tpl = getOmTemplate('TRT', book.ctx as never);
    const ids = idsForMajor(tpl.fixed, MAJOR);
    const hidden = [...(book.sectionOverrides?.hidden || []), ...ids];
    const withHidden = (h: string[]) => ({
      ...book,
      sectionOverrides: { ...book.sectionOverrides, hidden: h },
      ctx: { ...book.ctx, sectionOverrides: { ...book.ctx.sectionOverrides, hidden: h } },
    });
    // Print's own record of which sections print (printedIds), before and after the Delete.
    const printedBefore = new Set<string>();
    buildOmDocumentHtml({ ...withHidden(book.sectionOverrides?.hidden || []), printedIds: printedBefore } as never);
    const printedAfter = new Set<string>();
    const html = buildOmDocumentHtml({ ...withHidden(hidden), printedIds: printedAfter } as never);
    const keeps = majorDeleteKeeps({ tpl, customSections: book.customSections, sectionOverrides: book.sectionOverrides || {} } as never, MAJOR, ids);
    const heads = headings(html);
    // The real body: the kept (non-box) sections with no printed heading.
    const kept = book.customSections[MAJOR].filter((c) => !c.box);
    const missing = kept.filter((c) => !heads.some((h) => h.endsWith(' ' + c.title))).map((c) => c.title);
    // The kept sections that printed before the Delete and not after it.
    const printDiff = kept.filter((c) => printedBefore.has(c.id) && !printedAfter.has(c.id)).map((c) => c.title);
    const text = () => {
      const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
      confirmRemoveTemplateSection('1.0', 'Introduction', 3, keeps);
      const t = String(confirm.mock.calls[0][0]);
      confirm.mockRestore();
      return t;
    };
    return { html, keeps, tocLines: toc(html).map((t) => t.line), heads, kept, missing, printDiff, text };
  };
  const ASK = 'Delete Section 1.0 and its 3 subsections?\n\nIt will drop from the body and the Table of Contents. You can restore it later from the section list.\n\n';

  it('two added level-1 sections under the major: they print and list as 1.0 and 2.0, so no single heading is named', async () => {
    const { keeps, tocLines, heads, missing, text } = await afterDelete((l) => [
      { ...l[0], id: 'first-l1', title: 'First L1', level: 1, sectionNum: '1' },
      l[0],
      l[1],
      { ...l[0], id: 'second-l1', title: 'Second L1', level: 1, sectionNum: '1.5' },
      ...l.slice(2),
    ]);
    expect(tocLines.slice(0, 4)).toEqual(['1.0First L1', '1.1Purpose', '1.2Disclaimer and Limitations', '2.0Second L1']);
    expect(tocLines[11]).toBe('3.0System Description');
    expect(heads).toContain('Section 1.0 First L1');
    expect(heads).toContain('Section 2.0 Second L1');
    expect(heads).toContain('Section 3.0 System Description');
    expect(keeps).toEqual({ count: 11, heading: null, listed: false, under: 0 });
    // The body prints every added section, and the confirm keeps the generic sentence.
    expect(missing).toEqual([]);
    expect(text()).toBe(ASK + 'Your 11 added sections stay in the book under their own headings.');
    console.log('CONFIRM two-L1', JSON.stringify(text()));
  }, 60_000);

  const late = (l: CS[]): CS => ({ ...l.find((c) => !c.box)!, id: 'late-l1', title: 'Late L1', level: 1, sectionNum: '1.6' });
  const box = (l: CS[]): CS => ({ ...l[0], id: 'box-0', title: '', box: true, level: 2, sectionNum: l[0].sectionNum });
  /** Body headings printed under the untitled "Section 1" stand-in: the 1.x headings after "Section 1.0 Section 1". */
  const underStandIn = (heads: string[]) => {
    const at = heads.indexOf('Section 1.0 Section 1');
    if (at < 0) return 0;
    let n = 0;
    for (const h of heads.slice(at + 1)) {
      if (!h.startsWith('Section 1.')) break;
      n++;
    }
    return n;
  };
  /** After the Delete: print loses nothing (body and print's own record), and the confirm ends with `sentence`. */
  const printsAll = async (name: string, mut: (l: CS[]) => CS[], sentence: (r: Awaited<ReturnType<typeof afterDelete>>) => string) => {
    const r = await afterDelete(mut);
    expect(r.printDiff).toEqual([]);
    expect(r.missing.filter((t) => t)).toEqual([]);
    expect(r.text()).toBe(ASK + sentence(r));
    console.log('CONFIRM ' + name, JSON.stringify(r.text()));
    return r;
  };
  const partial = (n: number, k: number) =>
    `Your ${n} added sections stay in the book. ${k} of them ${k === 1 ? 'prints' : 'print'} under a heading named "Section 1", which the Table of Contents does not list.`;

  it('late level-1 at 1.6: everything prints; the 9 before it print under the "Section 1" stand-in, and the confirm says 9 of 10', async () => {
    const r = await printsAll('late L1 1.6', (l) => [...l, late(l)], () => partial(10, 9));
    expect(r.heads).toContain('Section 1.0 Section 1');
    expect(r.heads).toContain('Section 2.0 Late L1');
    expect(underStandIn(r.heads)).toBe(9);
    expect(r.keeps).toEqual({ count: 10, heading: 'Section 1', listed: false, under: 9 });
  }, 60_000);

  it('mid level-1 at 1.4: everything prints; the count under the stand-in matches the body', async () => {
    const r = await printsAll('mid L1 1.4', (l) => [...l, { ...late(l), id: 'mid-l1', title: 'Mid L1', sectionNum: '1.4' }], (x) => partial(10, underStandIn(x.heads)));
    expect(r.keeps.under).toBe(underStandIn(r.heads));
    expect(r.keeps.under).toBeGreaterThan(0);
  }, 60_000);

  it('one added section before a late level-1: everything prints; the confirm says 1 of 2 prints under the stand-in', async () => {
    const r = await printsAll('one + late L1', (l) => [l[0], late(l)], () => partial(2, 1));
    expect(underStandIn(r.heads)).toBe(1);
  }, 60_000);

  it('a text box before the late level-1 is not counted: 9 of 10', async () => {
    const r = await printsAll('box + late L1', (l) => [box(l), ...l, late(l)], () => partial(10, 9));
    expect(underStandIn(r.heads)).toBe(9);
  }, 60_000);

  it('RO book as is: all 9 print under the stand-in (sentence unchanged)', async () => {
    await printsAll('RO', (l) => l, () => 'Your 9 added sections stay in the book. They print under a heading named "Section 1", which the Table of Contents does not list.');
  }, 60_000);

  it('an added level-1 first: all print under it (sentence unchanged)', async () => {
    await printsAll('Site Notes first', (l) => [{ ...l[0], id: 'l1', title: 'Site Notes', level: 1, sectionNum: '1' }, ...l], () => 'Your 10 added sections stay in the book under a heading named "Site Notes".');
  }, 60_000);

  it('level-2 sections only: all print under the stand-in (sentence unchanged)', async () => {
    await printsAll('L2 only', (l) => l.filter((c) => c.level === 2), () => 'Your 2 added sections stay in the book. They print under a heading named "Section 1", which the Table of Contents does not list.');
  }, 60_000);

  it('an added level-1 first with level-3 sections: all print under it (sentence unchanged)', async () => {
    await printsAll('L1 first + L3s', (l) => [{ ...l[0], id: 'l1', title: 'Site Notes', level: 1, sectionNum: '1' }, ...l.filter((c) => c.level === 3)], () => 'Your 8 added sections stay in the book under a heading named "Site Notes".');
  }, 60_000);

  it('one added section, either kind: it prints (sentence unchanged)', async () => {
    await printsAll('one plain', (l) => [l[0]], () => 'Your 1 added section stays in the book. It prints under a heading named "Section 1", which the Table of Contents does not list.');
    await printsAll('one L1', (l) => [{ ...late(l), id: 'only-l1', title: 'Only L1' }], () => 'Your 1 added section stays in the book under a heading named "Only L1".');
  }, 60_000);

  it('a page-flag section before a late level-1: nothing is lost from print', async () => {
    const r = await afterDelete((l) => [{ ...l[0], id: 'pg', title: 'A page', page: true } as CS, late(l)]);
    expect(r.printDiff).toEqual([]);
    console.log('CONFIRM page-flag + late L1', JSON.stringify(r.text()));
  }, 60_000);
});
