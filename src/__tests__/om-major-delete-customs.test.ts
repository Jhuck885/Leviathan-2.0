// @vitest-environment jsdom
// What a template major's Delete removes, and what its confirm says, read from print (RO Template book:
// 3 template subsections and 9 added sections under 1.0). The Delete is the builder's shared edit
// (majorDeleteEdit): the major, its template sections and the sections added under it leave the body and
// the TOC together; an added level-1 section and the sections it heads stay and print as before. The
// confirm names the template subsections that go, the added sections that go with them, and the added
// level-1 sections that stay.
import { describe, expect, it, vi } from 'vitest';
import { confirmRemoveTemplateSection } from '@/components/OmFieldBlock';
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { getOmTemplate } from '@/lib/om-template';
import { majorSubsectionCount } from '@/lib/om-hide-sections';
import { majorDeleteEdit } from '@/lib/om-builder-edits';
import type { SectionOverrides } from '@/lib/om-section-overrides';
import type { CustomSection } from '@/components/OmSectionInsert';
import { PRINT_CASES, printBook } from './fixtures/builder-print-cases';

const MAJOR = 1;
type CS = CustomSection;
const doc = (html: string) => new DOMParser().parseFromString(html, 'text/html');
const clean = (e: Element) => (e.textContent || '').replace(/\s+/g, ' ').trim();
const toc = (html: string) => [...doc(html).querySelectorAll('.om-toc .toc-line')].map((e) => ({ num: clean(e.querySelector('.toc-num')!), line: clean(e) }));
const titleOf = (t: { num: string; line: string }) => t.line.slice(t.num.length);
const headings = (html: string) => [...doc(html).querySelectorAll('h2,h3,h4,h5')].map(clean);

type RoBook = { ctx: Record<string, unknown> & { sectionOverrides?: SectionOverrides }; sectionOverrides: SectionOverrides; customSections: Record<number, CS[]> };

/** The RO book with its 1.0 added sections changed by `mut`, before and after 1.0's Delete, with the confirm text. */
const afterDelete = async (mut: (l: CS[]) => CS[] = (l) => l) => {
  const book = (await printBook(PRINT_CASES['trt-ro-preset'])) as unknown as RoBook;
  book.customSections = { ...book.customSections, [MAJOR]: mut(book.customSections[MAJOR]) };
  const tpl = getOmTemplate('TRT', book.ctx as never);
  const edit = majorDeleteEdit(tpl, { customSections: book.customSections, sectionOverrides: book.sectionOverrides || ({} as SectionOverrides) }, MAJOR);
  const deleted = {
    ...book,
    customSections: edit.customSections,
    sectionOverrides: edit.sectionOverrides,
    ctx: { ...book.ctx, ...(book.ctx.sectionOverrides ? { sectionOverrides: edit.sectionOverrides } : {}) },
  };
  const printedBefore = new Set<string>();
  const before = buildOmDocumentHtml({ ...book, printedIds: printedBefore } as never);
  const printedAfter = new Set<string>();
  const html = buildOmDocumentHtml({ ...deleted, printedIds: printedAfter } as never);
  const sections = book.customSections[MAJOR].filter((c) => !c.box);
  const hidden = new Set(edit.plan.hide.map((c) => c.id));
  const text = () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    confirmRemoveTemplateSection('1.0', 'Introduction', majorSubsectionCount(tpl.fixed, MAJOR, book.sectionOverrides), {
      hide: edit.plan.hide.length,
      stayL1: edit.plan.stayL1.map((c) => String(c.title || '')),
      stayUnder: edit.plan.stayUnder,
      stayAs: edit.plan.stayAs,
    });
    const t = String(confirm.mock.calls[0][0]);
    confirm.mockRestore();
    return t;
  };
  return { book, before, html, edit, plan: edit.plan, tocLines: toc(html).map((t) => t.line), heads: headings(html), sections, hidden, printedBefore, printedAfter, text };
};
type After = Awaited<ReturnType<typeof afterDelete>>;

/** Print after the Delete: the hidden sections are gone from body and TOC, the rest print as before, and no untitled stand-in is left. */
const printsRest = (r: After) => {
  const tocTitles = toc(r.html).map(titleOf);
  for (const c of r.sections) {
    if (r.hidden.has(c.id)) {
      expect(r.printedAfter.has(c.id), `${c.title} leaves the body`).toBe(false);
      expect(tocTitles, `${c.title} leaves the TOC`).not.toContain(c.title);
    } else if (r.printedBefore.has(c.id)) {
      expect(r.printedAfter.has(c.id), `${c.title} still prints`).toBe(true);
    }
  }
  expect(r.heads).not.toContain('Section 1.0 Section 1');
};
const ASK = 'Delete Section 1.0 and its 3 subsections?\n\n';
const go = (n: number) =>
  `It will drop from the body and the Table of Contents, together with the ${n === 1 ? '1 section' : `${n} sections`} you added under it. Restoring it later from the section list brings ${n === 1 ? 'that section' : 'those sections'} back too.`;
const PLAIN = 'It will drop from the body and the Table of Contents. You can restore it later from the section list.';

describe('deleting a template major (RO Template book: 3 template subsections and 9 added sections under 1.0)', () => {
  it('the RO book as is: the major, its 3 template subsections and its 9 added sections leave the body and the TOC together', async () => {
    const r = await afterDelete();
    expect(r.sections).toHaveLength(9);
    expect([...r.hidden].sort()).toEqual(r.sections.map((c) => c.id).sort());
    printsRest(r);
    // The rest of the book moves up a number, as for any deleted major.
    expect(r.tocLines[0]).toBe('1.0System Description');
    expect(majorSubsectionCount(getOmTemplate('TRT', r.book.ctx as never).fixed, MAJOR, r.book.sectionOverrides)).toBe(3);
    expect(r.text()).toBe(ASK + go(9));
  }, 60_000);

  it('an added level-1 first: it and the 9 sections it heads stay and print as before; nothing goes but the template sections', async () => {
    const r = await afterDelete((l) => [{ ...l[0], id: 'l1', title: 'Site Notes', level: 1, sectionNum: '1' }, ...l]);
    expect(r.plan.hide).toEqual([]);
    printsRest(r);
    expect(r.heads).toContain(`Section ${MAJOR}.0 Site Notes`);
    expect(toc(r.html).find((t) => t.num === `${MAJOR}.0`)?.line).toBe('1.0Site Notes');
    expect(r.text()).toBe(ASK + PLAIN + '\n\nYour added level-1 section "Site Notes" stays in the book, with the 9 sections under it (it becomes Section 1.0).');
  }, 60_000);

  it('two added level-1 sections: the 2 sections before the second print under the first, so all stay', async () => {
    const r = await afterDelete((l) => [
      { ...l[0], id: 'first-l1', title: 'First L1', level: 1, sectionNum: '1' },
      l[0],
      l[1],
      { ...l[0], id: 'second-l1', title: 'Second L1', level: 1, sectionNum: '1.5' },
      ...l.slice(2),
    ]);
    expect(r.plan.hide).toEqual([]);
    printsRest(r);
    expect(r.tocLines.slice(0, 4)).toEqual(['1.0First L1', '1.1Purpose', '1.2Disclaimer and Limitations', '2.0Second L1']);
    expect(r.text()).toBe(ASK + PLAIN + '\n\nYour 2 added level-1 sections stay in the book, with the 9 sections under them (they become Sections 1.0 and 2.0).');
  }, 60_000);

  const late = (l: CS[]): CS => ({ ...l.find((c) => !c.box)!, id: 'late-l1', title: 'Late L1', level: 1, sectionNum: '1.6' });
  const box = (l: CS[]): CS => ({ ...l[0], id: 'box-0', title: '', box: true, level: 2, sectionNum: l[0].sectionNum });

  it('late level-1 at 1.6: the 9 before it go with the major; the level-1 stays and prints as 1.0', async () => {
    const r = await afterDelete((l) => [...l, late(l)]);
    expect(r.plan.hide).toHaveLength(9);
    printsRest(r);
    expect(r.heads).toContain('Section 1.0 Late L1');
    expect(r.text()).toBe(ASK + go(9) + '\n\nYour added level-1 section "Late L1" stays in the book (it becomes Section 1.0).');
  }, 60_000);

  it('mid level-1 at 1.4: the ones before it go, the ones it heads stay; the confirm counts match print', async () => {
    const r = await afterDelete((l) => [...l, { ...late(l), id: 'mid-l1', title: 'Mid L1', sectionNum: '1.4' }]);
    printsRest(r);
    expect(r.plan.hide.length).toBeGreaterThan(0);
    const stayed = r.sections.filter((c) => !r.hidden.has(c.id) && c.level !== 1 && r.printedAfter.has(c.id));
    expect(r.plan.stayUnder).toBe(stayed.length);
    expect(r.text()).toBe(ASK + go(r.plan.hide.length) + `\n\nYour added level-1 section "Mid L1" stays in the book${stayed.length ? `, with the ${stayed.length === 1 ? '1 section' : `${stayed.length} sections`} under it` : ''} (it becomes Section 1.0).`);
  }, 60_000);

  it('a text box is not a section: it is not counted and stays', async () => {
    const r = await afterDelete((l) => [box(l), ...l, late(l)]);
    expect(r.plan.hide).toHaveLength(9);
    expect(r.hidden.has('box-0')).toBe(false);
    printsRest(r);
  }, 60_000);

  it('one added section, either kind: an x.y goes with the major; a lone level-1 stays', async () => {
    const one = await afterDelete((l) => [l[0]]);
    printsRest(one);
    expect(one.text()).toBe(ASK + go(1));
    const l1 = await afterDelete((l) => [{ ...late(l), id: 'only-l1', title: 'Only L1' }]);
    printsRest(l1);
    expect(l1.text()).toBe(ASK + PLAIN + '\n\nYour added level-1 section "Only L1" stays in the book (it becomes Section 1.0).');
  }, 60_000);

  it('the kept level-1 line names the number print gives it after the Delete, and the one it printed with before', async () => {
    const cases = [
      (l: CS[]) => [{ ...l[0], id: 'l1', title: 'Site Notes', level: 1, sectionNum: '1' } as CS, ...l],
      (l: CS[]) => [...l, late(l)],
      (l: CS[]) => [...l, { ...late(l), id: 'mid-l1', title: 'Mid L1', sectionNum: '1.4' }],
    ];
    for (const mut of cases) {
      const r = await afterDelete(mut);
      expect(r.plan.stayAs).toHaveLength(r.plan.stayL1.length);
      r.plan.stayL1.forEach((c, i) => {
        expect(r.heads).toContain(`Section ${r.plan.stayAs[i].num} ${c.title}`);
        expect(headings(r.before)).toContain(`Section ${r.plan.stayAs[i].was} ${c.title}`);
      });
      expect(r.text()).toContain(`(it becomes Section ${r.plan.stayAs[0].num}).`);
    }
  }, 120_000);

  it('a page-flag section before a late level-1: it hides with the major it sits in; nothing else that is not hidden is lost from print', async () => {
    const r = await afterDelete((l) => [{ ...l[0], id: 'pg', title: 'A page', page: true } as CS, late(l)]);
    const stashed = new Set((r.edit.sectionOverrides.hiddenCustoms || []).map((h) => h.section.id));
    expect(stashed.has('pg')).toBe(true);
    expect(r.printedAfter.has('pg')).toBe(false);
    for (const id of r.printedBefore) if (r.sections.some((c) => c.id === id) && !r.hidden.has(id) && !stashed.has(id)) expect(r.printedAfter.has(id)).toBe(true);
  }, 60_000);
});
