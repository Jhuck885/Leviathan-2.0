// @vitest-environment jsdom
// After any sequence of major Deletes and Restores, in every builder: every template major heading the book
// printed and that is not deleted prints exactly once, every added level-1 section prints once as a major
// heading of its own, major numbers run 1, 2, 3... with no gap, and the Table of Contents lists exactly the
// majors the body prints (number and title). An added level-1 numbered after its template major (also when
// an earlier Delete moved that major down a number) is a major of its own: it never takes the template
// major's heading.
import { describe, expect, it } from 'vitest';
import type { CustomSection } from '@/components/OmSectionInsert';
import * as Edits from '@/lib/om-builder-edits';
import { addCustomEdit, builderEditState, changeLevelEdit, hideSectionsEdit, zipBuilderEdit } from '@/lib/om-builder-edits';
import { idsForMajor } from '@/lib/om-hide-sections';
import * as Restore from '@/lib/om-restore-removed';
import { recordRemoved, recordRemovedUnder, removedItems, restoreRemoved, restoredEdit, withRemovedAfter, withRemovedUnder } from '@/lib/om-restore-removed';
import { resolveSectionTitle, type SectionOverrides } from '@/lib/om-section-overrides';
import { getOmTemplate, majorBodyFieldId } from '@/lib/om-template';
import { PRINT_CASES, printBook, type PrintBook } from './fixtures/builder-print-cases';
import { DROP_BUILDER_CASES, printOf } from './fixtures/print-drop-cases';

type Book = { customSections: Record<number, CustomSection[]>; sectionOverrides: SectionOverrides };
const tplOf = (b: PrintBook) => getOmTemplate(String((b.ctx as unknown as Record<string, unknown>).projectType || ''), b.ctx as never);
const so = (b: PrintBook) => (b.sectionOverrides || {}) as SectionOverrides;
const cs = (b: PrintBook) => (b.customSections || {}) as Book['customSections'];
const clean = (e: Element) => (e.textContent || '').replace(/\s+/g, ' ').trim();

function withSections(b: PrintBook, next: Book): PrintBook {
  const ctx = b.ctx as unknown as Record<string, unknown> & { sectionOverrides?: unknown };
  return {
    ...b,
    customSections: next.customSections,
    sectionOverrides: next.sectionOverrides,
    ctx: { ...ctx, ...(ctx.sectionOverrides ? { sectionOverrides: next.sectionOverrides } : {}) },
  } as unknown as PrintBook;
}

// The builder's major Delete and Restore (the shared edits; on a build without them, what the builder did before).
type Shared = {
  majorDeleteEdit?: (tpl: unknown, book: Book, major: number) => Book;
  restoreSectionsBookEdit?: (tpl: unknown, book: Book, ids: string[]) => Book;
};
const shared = Edits as unknown as Shared;
function del(b: PrintBook, m: number): PrintBook {
  const tpl = tplOf(b);
  const bk = { customSections: cs(b), sectionOverrides: so(b) };
  if (shared.majorDeleteEdit) return withSections(b, shared.majorDeleteEdit(tpl, bk, m));
  const st = builderEditState(bk.customSections, { numbers: bk.sectionOverrides.numbers, hidden: bk.sectionOverrides.hidden });
  const e = hideSectionsEdit(tpl, st, idsForMajor(tpl.fixed, m));
  const layout = { fixed: tpl.fixed, customs: st.customs, numberOverrides: st.numbers, parentTitles: tpl.parentHeadings };
  const ra = recordRemoved(layout, bk.sectionOverrides.hidden, e.hidden, bk.sectionOverrides.removedAfter);
  const ru = recordRemovedUnder(layout, bk.sectionOverrides.hidden, e.hidden, bk.sectionOverrides.removedUnder);
  return withSections(b, {
    customSections: zipBuilderEdit(bk.customSections, e, tpl.fixed),
    sectionOverrides: withRemovedUnder(withRemovedAfter({ ...bk.sectionOverrides, hidden: e.hidden, numbers: e.numbers }, ra), ru),
  });
}
function restore(b: PrintBook, m: number): PrintBook {
  const tpl = tplOf(b);
  const bk = { customSections: cs(b), sectionOverrides: so(b) };
  const ids = [majorBodyFieldId(m)];
  if (shared.restoreSectionsBookEdit) return withSections(b, shared.restoreSectionsBookEdit(tpl, bk, ids));
  const s = bk.sectionOverrides;
  const res = restoreRemoved({ fixed: tpl.fixed, customs: Object.values(bk.customSections).flat(), numberOverrides: s.numbers || {}, parentTitles: tpl.parentHeadings }, s.hidden, ids, s.removedAfter, s.removedUnder);
  const e = restoredEdit({ numbers: s.numbers || {}, hidden: s.hidden }, res);
  return withSections(b, {
    customSections: zipBuilderEdit(bk.customSections, e, tpl.fixed),
    sectionOverrides: withRemovedUnder(withRemovedAfter({ ...s, hidden: res.hidden, numbers: res.numberOverrides }, res.removedAfter), res.removedUnder),
  });
}
function add(b: PrintBook, major: number, contextNum: string, level: 2 | 3, title: string): PrintBook {
  const tpl = tplOf(b);
  const t = Date.now();
  while (Date.now() === t) {
    /* new ids carry the clock: let it tick */
  }
  const e = addCustomEdit(tpl.fixed, builderEditState(cs(b), { numbers: so(b).numbers, hidden: so(b).hidden }), { major, contextNum, level, title, content: `Text of ${title}` });
  if ('refused' in e) throw new Error(e.refused);
  return withSections(b, { customSections: zipBuilderEdit(cs(b), e, tpl.fixed), sectionOverrides: { ...so(b), numbers: e.numbers, hidden: e.hidden } });
}
const byTitle = (b: PrintBook, t: string) => Object.values(cs(b)).flat().find((c) => c.title === t)!;
const bucketOf = (b: PrintBook, id: string) => Number(Object.keys(cs(b)).find((k) => (cs(b)[Number(k)] || []).some((c) => c.id === id)));
function toL1(b: PrintBook, title: string): PrintBook {
  const tpl = tplOf(b);
  const c = byTitle(b, title);
  const e = changeLevelEdit(tpl.fixed, builderEditState(cs(b), { numbers: so(b).numbers, hidden: so(b).hidden }), { major: bucketOf(b, c.id), id: c.id, level: 1 });
  if (!e || 'refused' in e) throw new Error(`level 1 refused for ${title}`);
  return withSections(b, { customSections: zipBuilderEdit(cs(b), e, tpl.fixed), sectionOverrides: { ...so(b), numbers: e.numbers, hidden: e.hidden } });
}
/** The section number to add after: the major's first (or last) shown template subsection, else the major itself. */
function subOf(b: PrintBook, m: number, which: 'first' | 'last' = 'first'): string {
  const subs = tplOf(b).fixed.filter(([id, , n]) => n.startsWith(m + '.') && !(so(b).hidden || []).includes(id)).map(([, , n]) => n);
  return (which === 'first' ? subs[0] : subs[subs.length - 1]) || String(m);
}

/** Major headings as the body prints them, and as the TOC lists them: [number, title]. */
function majors(b: PrintBook) {
  const doc = new DOMParser().parseFromString(printOf(b).html, 'text/html');
  const split = (s: string) => {
    const m = /^(?:Section )?(\d+(?:\.0)?) (.*)$/.exec(s);
    return m ? [m[1].replace(/\.0$/, ''), m[2]] : ['', s];
  };
  const body = [...doc.querySelectorAll('h2.om-major-heading')].map((h) => split(clean(h)));
  const toc = [...doc.querySelectorAll('.om-toc .toc-line.l1')].map((e) => [clean(e.querySelector('.toc-num')!).replace(/\.0$/, ''), clean(e.querySelector('.toc-title')!)]);
  return { body, toc };
}
const templateTitle = (b: PrintBook, m: number) => {
  const tpl = tplOf(b);
  return resolveSectionTitle(majorBodyFieldId(m), tpl.majorTitles[m] || `Section ${m}`, so(b));
};
/** The template majors the book prints. */
const printedTemplateMajors = (b: PrintBook) => {
  const titles = majors(b).body.map(([, t]) => t);
  return tplOf(b).sectionGroups.map((g) => g.major).filter((m) => !(so(b).hidden || []).includes(majorBodyFieldId(m)) && titles.includes(templateTitle(b, m)));
};

/** The invariant after each step. `expected` are the template majors that must print (printed at the start, not deleted). */
function holds(b: PrintBook, expected: number[], label: string) {
  const { body, toc } = majors(b);
  const titles = body.map(([, t]) => t);
  for (const m of expected) expect(titles.filter((t) => t === templateTitle(b, m)), `${label}: template major ${m} "${templateTitle(b, m)}" prints once`).toHaveLength(1);
  const l1s = Object.values(cs(b)).flat().filter((c) => c.level === 1 && !c.box && !c.page);
  for (const c of l1s) expect(titles.filter((t) => t === c.title), `${label}: added level-1 "${c.title}" prints once as a major`).toHaveLength(1);
  const nums = body.map(([n]) => n).filter((n) => n);
  if (nums.length) expect(nums, `${label}: major numbers run without a gap`).toEqual(nums.map((_, i) => String(i + 1)));
  expect(toc, `${label}: TOC = body`).toEqual(body);
}

type Step = ['del' | 'restore', 0 | 1 | 2];
const SEQUENCES: { name: string; steps: Step[] }[] = [
  { name: 'delete the 1st', steps: [['del', 0]] },
  { name: 'delete the 2nd', steps: [['del', 1]] },
  { name: 'delete the 1st, then the 2nd', steps: [['del', 0], ['del', 1]] },
  { name: 'delete the 2nd, then the 1st, restore the 2nd', steps: [['del', 1], ['del', 0], ['restore', 1]] },
  { name: 'delete the 1st and the 3rd, restore the 1st, restore the 3rd', steps: [['del', 0], ['del', 2], ['restore', 0], ['restore', 2]] },
  { name: 'delete the 1st, restore it', steps: [['del', 0], ['restore', 0]] },
];

/** The stock book with the review's edits on its first three shown template majors (S[0], S[1], S[2]). */
async function edited(key: string) {
  const stock = (await printBook(PRINT_CASES[key])) as PrintBook;
  const S = printedTemplateMajors(stock);
  if (S.length < 3) return null;
  const [m1, m2, m3] = S;
  let b = add(stock, m1, subOf(stock, m1), 2, 'One L2');
  b = add(b, m2, subOf(b, m2), 2, 'A');
  b = add(b, m2, byTitle(b, 'A').sectionNum, 3, 'A3');
  b = add(b, m2, byTitle(b, 'A3').sectionNum, 2, 'C');
  b = add(b, m2, byTitle(b, 'C').sectionNum, 2, 'D');
  b = toL1(b, 'C');
  b = add(b, m3, subOf(b, m3, 'last'), 2, 'Three L2');
  return { stock, b, S: [m1, m2, m3] as const };
}

describe('the review repro: an added level-1 in the 2nd major, then Delete of the 1st (every builder)', () => {
  for (const key of DROP_BUILDER_CASES) {
    it(`${key}: the 2nd major's heading still prints; C prints as its own major right after it; numbers have no gap; TOC = body`, async () => {
      const e = await edited(key);
      if (!e) return;
      const { b, S } = e;
      const before = printedTemplateMajors(b);
      expect(before).toEqual(printedTemplateMajors(e.stock));
      holds(b, before, 'before');
      const after = del(b, S[0]);
      holds(after, before.filter((m) => m !== S[0]), 'after Delete');
      // The 2nd major is now 1.0 and C follows it as 2.0, with D under C and A under the 2nd major.
      const { body } = majors(after);
      const at = body.findIndex(([, t]) => t === templateTitle(b, S[1]));
      expect(body[at + 1]?.[1]).toBe('C');
      if (body[at][0]) expect([body[at][0], body[at + 1][0]]).toEqual(['1', '2']);
    }, 120_000);
  }
});

describe('the #235 review case: Delete of the 1st, then an added section of the major now shown as 1 made level 1 (every builder)', () => {
  for (const key of DROP_BUILDER_CASES) {
    it(`${key}: the TOC and print put it in the same place, as its own major after the one it was under`, async () => {
      const stock = (await printBook(PRINT_CASES[key])) as PrintBook;
      const S = printedTemplateMajors(stock);
      if (S.length < 2) return;
      let b = add(stock, S[1], subOf(stock, S[1], 'last'), 2, 'M2 A');
      b = del(b, S[0]);
      b = toL1(b, 'M2 A');
      holds(b, S.slice(1), 'after level 1');
      const { body } = majors(b);
      const at = body.findIndex(([, t]) => t === templateTitle(b, S[1]));
      expect(body[at + 1]?.[1]).toBe('M2 A');
    }, 120_000);
  }
});

describe('after any Delete / Restore sequence: every template major prints once, numbers have no gap, TOC = body (every builder)', () => {
  for (const key of DROP_BUILDER_CASES) {
    for (const seq of SEQUENCES) {
      it(`${key}: ${seq.name}`, async () => {
        const e = await edited(key);
        if (!e) return;
        const { S } = e;
        let b = e.b;
        const deleted = new Set<number>();
        const start = printedTemplateMajors(b);
        holds(b, start, 'start');
        for (const [op, i] of seq.steps) {
          b = op === 'del' ? del(b, S[i]) : restore(b, S[i]);
          if (op === 'del') deleted.add(S[i]);
          else deleted.delete(S[i]);
          holds(b, start.filter((m) => !deleted.has(m)), `${op} ${S[i]}`);
        }
        // Everything restored: each major's added sections are stored in the order they had before.
        if (!deleted.size) for (const m of Object.keys(cs(e.b))) expect((cs(b)[Number(m)] || []).map((c) => c.id), `bucket ${m} order`).toEqual((cs(e.b)[Number(m)] || []).map((c) => c.id));
      }, 120_000);
    }
  }
});

type Plan = { stayL1: CustomSection[]; stayAs?: { num: string; was: string }[] };
describe('the Delete confirm names the number print gives a kept added level-1 (every builder)', () => {
  for (const key of DROP_BUILDER_CASES) {
    it(`${key}: "it becomes Section N.0" is the number the body and TOC print after the Delete`, async () => {
      const stock = (await printBook(PRINT_CASES[key])) as PrintBook;
      const S = printedTemplateMajors(stock);
      if (S.length < 2) return;
      let b = add(stock, S[0], subOf(stock, S[0], 'last'), 2, 'Keep L1');
      b = toL1(b, 'Keep L1');
      const was = majors(b).body.find(([, t]) => t === 'Keep L1')![0];
      const edit = shared.majorDeleteEdit!(tplOf(b), { customSections: cs(b), sectionOverrides: so(b) }, S[0]) as Book & { plan: Plan };
      const after = withSections(b, edit);
      const now = majors(after).body.find(([, t]) => t === 'Keep L1')![0];
      expect(edit.plan.stayL1.map((c) => c.title)).toEqual(['Keep L1']);
      expect(edit.plan.stayAs?.map((a) => [a.num.replace(/\.0$/, ''), a.was.replace(/\.0$/, '')])).toEqual([[now, was]]);
    }, 120_000);
  }
});

type WithAdded = (items: ReturnType<typeof removedItems>, o: SectionOverrides) => { id: string; label?: string; added?: number }[];
describe('the Restore entry shows the number the book showed at Delete time (every builder)', () => {
  for (const key of DROP_BUILDER_CASES) {
    it(`${key}: delete the 1st, then the 2nd (shown as the 1st by then); an old book without the record falls back to the template number`, async () => {
      const e = await edited(key);
      if (!e) return;
      const { S } = e;
      const shownOf = (bk: PrintBook, m: number) => majors(bk).body.find(([, t]) => t === templateTitle(bk, m))![0];
      const shown0 = shownOf(e.b, S[0]);
      const once = del(e.b, S[0]);
      const shown1 = shownOf(once, S[1]);
      const twice = del(once, S[1]);
      const tpl = tplOf(twice);
      const rows = (o: SectionOverrides) =>
        (Restore as unknown as { removedItemsWithAdded: WithAdded }).removedItemsWithAdded(removedItems(tpl.fixed, o.hidden || [], (id) => resolveSectionTitle(id, tpl.majorTitles[Number(id.slice(1))] || id, o)), o);
      const row = (o: SectionOverrides, m: number) => rows(o).find((r) => r.id === majorBodyFieldId(m))!;
      const label = (num: string, m: number) => `Section ${num}.0 — ${templateTitle(twice, m)}`;
      if (shown0) expect(row(so(twice), S[0]).label).toBe(label(shown0, S[0]));
      if (shown1) expect(row(so(twice), S[1]).label).toBe(label(shown1, S[1]));
      const stashed = (so(twice).hiddenCustoms || []).filter((h) => h.with === majorBodyFieldId(S[1]) && !h.section.page).length;
      expect(row(so(twice), S[1]).added || 0).toBe(stashed);
      const old = { ...so(twice), removedShown: undefined };
      const tnum = (m: number) => tpl.fixed.find(([id]) => id === majorBodyFieldId(m))![2].replace(/\.0$/, '');
      expect(row(old, S[1]).label).toBe(`Section ${tnum(S[1])}.0 — ${templateTitle(twice, S[1])}`);
    }, 120_000);
  }
});
