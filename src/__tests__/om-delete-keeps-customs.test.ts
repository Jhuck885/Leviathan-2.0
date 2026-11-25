// @vitest-environment jsdom
// Deleting a major keeps the sections added under it. With a chapter shown before them they join it (as before).
// With none (the first chapter deleted, or every one before it), they join the NEXT chapter, which takes the
// deleted one's number: its first subsections, ahead of its own, in order, no level skipped. Never the untitled
// "Section 1" stand-in. Restore puts everything back byte-identical. Every builder and book type (the 9999997 test
// fixtures; no database book).
import { describe, expect, it } from 'vitest';
import type { CustomSection } from '@/components/OmSectionInsert';
import { addCustomEdit, builderEditState, changeLevelEdit, zipBuilderEdit, type BuilderEdit } from '@/lib/om-builder-edits';
import { hideSectionsBookEdit, majorDeleteJoin, movedRestoreLabels, restoreSectionsBookEdit, standInGroups, type KeepsBook } from '@/lib/om-delete-keeps';
import { removedItems } from '@/lib/om-restore-removed';
import { majorDeleteConfirmText } from '@/components/OmFieldBlock';
import { applyDraftToState, type LoadedDraft, type OmBuilderContext } from '@/lib/om-builder-model';
import { idsForMajor } from '@/lib/om-hide-sections';
import { majorOfSectionNum } from '@/lib/om-custom-buckets';
import { compareSectionNums, depthOf } from '@/lib/om-section-numbering';
import { getOmTemplate } from '@/lib/om-template';
import { majorHeadingsFromState } from '@/lib/om-major-headings';
import { listXrefTargets } from '@/lib/om-xref';
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { normalizeSectionOverrides, type SectionOverrides } from '@/lib/om-section-overrides';
import { PRINT_CASES, printBook, type PrintBook } from './fixtures/builder-print-cases';
import { DROP_BUILDER_CASES } from './fixtures/print-drop-cases';

export type Add = { major: number; title: string; level?: 1 | 2 | 3; after?: string };
const tplOf = (b: PrintBook) => {
  const c = b.ctx as unknown as Record<string, unknown>;
  return getOmTemplate(String(c.projectType || ''), c as never);
};
const clean = (e: Element) => (e.textContent || '').replace(/\s+/g, ' ').trim();

/** The fixture book with `adds` made through the builder's own add and level edits. */
async function bookWith(caseKey: string, adds: Add[]): Promise<{ book: PrintBook; keeps: KeepsBook }> {
  const book = await printBook(PRINT_CASES[caseKey]);
  const tpl = tplOf(book);
  const so0 = { ...(book.sectionOverrides as SectionOverrides) };
  let buckets = { ...((book.customSections || {}) as Record<number, CustomSection[]>) };
  let numbers: Record<string, string> = { ...(so0.numbers || {}) };
  const hidden = [...(so0.hidden || [])];
  const apply = (e: BuilderEdit | { refused: string } | null) => {
    if (!e) return;
    if ('refused' in e) throw new Error(`${caseKey}: ${e.refused}`);
    buckets = zipBuilderEdit(buckets, e, tpl.fixed);
    numbers = e.numbers;
  };
  const state = () => builderEditState(buckets, { numbers, hidden });
  const byTitle = (t: string) => Object.values(buckets).flat().find((c) => c.title === t) as CustomSection;
  const lastOf = (m: number) => {
    const own = Object.values(buckets).flat().filter((c) => !c.box && !c.page && majorOfSectionNum(c.sectionNum, 0) === m && c.level > 1);
    const fixedNums = tpl.fixed.filter(([id, , num]) => !hidden.includes(id) && num.startsWith(m + '.')).map(([id, , num]) => numbers[id] || num);
    const all = [...fixedNums, ...own.map((c) => c.sectionNum)].sort((a, b) => compareSectionNums(a, b));
    return all[all.length - 1] || String(m);
  };
  for (const a of adds) {
    const t = Date.now();
    while (Date.now() === t) {
      /* new ids are 'c' + Date.now(): let the clock tick */
    }
    const sub = a.level === 3 && !!a.after;
    const ctxNum = a.after ? byTitle(a.after)?.sectionNum ?? a.after : lastOf(a.major);
    apply(addCustomEdit(tpl.fixed, state(), { major: a.major, contextNum: ctxNum, level: sub ? 3 : 2, title: a.title, content: 'Text of ' + a.title }));
    if (a.level && a.level !== 2 && !sub) {
      const c = byTitle(a.title);
      apply(changeLevelEdit(tpl.fixed, state(), { major: majorOfSectionNum(c.sectionNum, a.major), id: c.id, level: a.level }));
    }
  }
  const so = { ...so0, numbers, hidden };
  return { book: withState(book, buckets, so), keeps: { tpl, customSections: buckets, sectionOverrides: so } };
}

function withState(book: PrintBook, customSections: Record<number, CustomSection[]>, so: SectionOverrides): PrintBook {
  const ctx = book.ctx as unknown as Record<string, unknown> & { sectionOverrides?: Record<string, unknown> };
  return {
    ...book,
    customSections,
    sectionOverrides: so,
    ctx: { ...ctx, ...(ctx.sectionOverrides ? { sectionOverrides: { ...ctx.sectionOverrides, numbers: so.numbers, hidden: so.hidden } } : {}) },
  } as PrintBook;
}

const html = (b: PrintBook) => buildOmDocumentHtml({ ...b } as never);

/** Body headings and TOC lines as "num title". */
function outline(h: string) {
  const doc = new DOMParser().parseFromString(h, 'text/html');
  const body = [...doc.querySelectorAll('h2[data-sec], h3[data-sec], h4[data-sec], h5[data-sec]')]
    .map((e) => /^Section (\S+) (.*)$/.exec(clean(e)))
    .filter((m): m is RegExpExecArray => !!m)
    .map((m) => `${m[1]} ${m[2]}`);
  const toc = [...doc.querySelectorAll('.om-toc .toc-line')].map((e) => {
    const num = clean(e.querySelector('.toc-num')!);
    return `${num} ${clean(e).slice(num.length).trim().replace(/\s*\.{2,}.*$/, '').replace(/\s+\d+$/, '')}`;
  });
  return { body, toc };
}

/** Delete `majors` as the major bar's Delete does (one shared edit), and the state after it. */
function del(k: KeepsBook, majors: number[], joinNext = true): KeepsBook {
  let cur = k;
  for (const m of majors) cur = { ...cur, ...hideSectionsBookEdit(cur, idsForMajor(cur.tpl.fixed, m), { joinNext }) };
  return cur;
}
const restore = (k: KeepsBook, majors: number[]): KeepsBook => {
  let cur = k;
  for (const m of majors) cur = { ...cur, ...restoreSectionsBookEdit(cur, [`s${m}`]) };
  return cur;
};
/** Saved and reopened: the overrides go through the same normalize the load uses. */
const reopen = (k: KeepsBook): KeepsBook => ({ ...k, sectionOverrides: normalizeSectionOverrides(JSON.parse(JSON.stringify(k.sectionOverrides))) });
const kept = (lines: string[]) => lines.filter((l) => / K\S*$/.test(l));

type Scenario = { name: string; adds: Add[]; del: number[]; expect?: string[] };
const SCENARIOS: Scenario[] = [
  {
    name: 'K1 two added sections, the second with a subsection',
    adds: [{ major: 1, title: 'KA' }, { major: 1, title: 'KB' }, { major: 1, title: 'KB3', level: 3, after: 'KB' }],
    del: [1],
    expect: ['1.1 KA', '1.2 KB', '1.2.1 KB3'],
  },
  {
    name: 'K1a the first has its own subsection',
    adds: [{ major: 1, title: 'KA' }, { major: 1, title: 'KA3', level: 3, after: 'KA' }, { major: 1, title: 'KB' }],
    del: [1],
    expect: ['1.1 KA', '1.1.1 KA3', '1.2 KB'],
  },
  {
    name: 'K3 two added sections and a late level-1 (the next chapter is the added one)',
    adds: [{ major: 1, title: 'KA' }, { major: 1, title: 'KB' }, { major: 1, title: 'KL1', level: 1 }],
    del: [1],
    expect: ['1.0 KL1', '1.1 KA', '1.2 KB'],
  },
  { name: 'K4 delete 1.0 and 2.0 with sections under both', adds: [{ major: 1, title: 'KA' }, { major: 2, title: 'KB' }], del: [1, 2], expect: ['1.1 KA', '1.2 KB'] },
  { name: 'K2 delete 2.0 (a chapter before it)', adds: [{ major: 2, title: 'KA' }, { major: 2, title: 'KB' }], del: [2] },
  { name: 'no added sections, delete 1.0', adds: [], del: [1] },
];

const majorsOf = (h: string) => outline(h).body.filter((l) => /^\d+\.0 /.test(l));

describe('Delete keeps added sections in the next chapter when none is before them; Restore is exact (every builder)', () => {
  for (const key of DROP_BUILDER_CASES) {
    for (const sc of SCENARIOS) {
      it(`${key}: ${sc.name}`, async () => {
        const probe = await printBook(PRINT_CASES[key]);
        const groups = tplOf(probe).sectionGroups;
        // Single-chapter books have no 2.0 to add under or delete.
        if (![...sc.del, ...sc.adds.map((a) => a.major)].every((m) => groups.some((g) => g.major === m))) return;
        // Only chapters the book shows have a Delete (the RO Template preset already removed template 2.0).
        if (sc.del.some((m) => ((probe.sectionOverrides?.hidden || []) as string[]).includes(`s${m}`))) return;
        const { book, keeps } = await bookWith(key, sc.adds);
        const before = html(book);
        const plain = del(keeps, sc.del, false);
        const after = del(keeps, sc.del);
        const plainHtml = html(withState(book, plain.customSections, plain.sectionOverrides));
        const afterHtml = html(withState(book, after.customSections, after.sectionOverrides));
        const o = outline(afterHtml);
        // The same book with none of these added sections, after the same Delete: its chapters are the ones it should have.
        const bare = await printBook(PRINT_CASES[key]);
        const bareK: KeepsBook = { tpl: keeps.tpl, customSections: (bare.customSections || {}) as Record<number, CustomSection[]>, sectionOverrides: bare.sectionOverrides as SectionOverrides };
        const bareAfter = del(bareK, sc.del);
        const bareMajors = majorsOf(html(withState(bare, bareAfter.customSections, bareAfter.sectionOverrides)));
        const nextChapter = bareMajors.length > 0 || sc.adds.some((a) => a.level === 1);
        if (!nextChapter) {
          // Nothing after it to join (a one-chapter book): exactly the plain Delete.
          expect(afterHtml).toBe(plainHtml);
        } else {
          // No stand-in: every added section prints under a listed, numbered heading; body = TOC = nav.
          expect(standInGroups(after)).toEqual([]);
          expect(o.body.some((l) => /^\d+\.0 Section \d+$/.test(l))).toBe(false);
          expect(majorHeadingsFromState(after).filter((h) => h.customOnly && /^Section \d+$/.test(h.title))).toEqual([]);
          // No added section becomes a chapter: the chapters are the plain book's, plus any added level-1.
          const titles = (ls: string[]) => ls.filter((l) => !/ K\S*$/.test(l)).map((l) => l.slice(l.indexOf(' ') + 1));
          expect(titles(majorsOf(afterHtml))).toEqual(titles(bareMajors));
          expect(majorsOf(afterHtml).map((l) => parseInt(l, 10))).toEqual(majorsOf(afterHtml).map((_, i) => i + 1));
        }
        expect(kept(o.toc)).toEqual(kept(o.body));
        const nav = listXrefTargets({ fixed: keeps.tpl.fixed, customSections: after.customSections, overrides: after.sectionOverrides, parentHeadings: keeps.tpl.parentHeadings })
          .filter((t) => /^K/.test(String(t.title)))
          .map((t) => `${String(t.num).includes('.') ? t.num : t.num + '.0'} ${t.title}`);
        expect(nav).toEqual(kept(o.body));
        // The exact numbers, in books with no added sections of their own under 1.0 (the RO preset's come first there).
        if (sc.expect && nextChapter && !((probe.customSections || {}) as Record<number, CustomSection[]>)[1]?.length) expect(kept(o.body)).toEqual(sc.expect);
        // The moved sections are the chapter's FIRST subsections, ahead of its own.
        if (nextChapter && sc.del[0] === 1 && sc.adds.length && !sc.adds.some((a) => a.level === 1) && !((probe.customSections || {}) as Record<number, CustomSection[]>)[1]?.length) {
          const firstSub = o.body.find((l) => /^1\.1 /.test(l));
          expect(firstSub).toMatch(/ K\S*$/);
        }
        // No level skipped anywhere.
        let prev = 1;
        for (const l of o.body) {
          const d = depthOf(l.split(' ')[0].replace(/\.0$/, ''));
          expect(d, l).toBeLessThanOrEqual(prev + 1);
          prev = d;
        }
        // A chapter before them, or no added section under the deleted chapter: print is exactly the plain Delete's.
        const ownUnder = sc.del.some((m) => (((probe.customSections || {}) as Record<number, CustomSection[]>)[m] || []).length);
        if (sc.name.startsWith('K2') || (!sc.adds.length && !ownUnder)) expect(afterHtml).toBe(plainHtml);
        // Nothing for a stand-in to hold in the plain Delete: nothing moves.
        if (!standInGroups(plain).length) {
          expect(afterHtml).toBe(plainHtml);
          expect(after.sectionOverrides.movedOnDelete).toBeUndefined();
        }
        // Restore, with and without a save and reopen, is byte-identical to before the Delete.
        const back = restore(after, [...sc.del].reverse());
        expect(html(withState(book, back.customSections, back.sectionOverrides))).toBe(before);
        expect(back.sectionOverrides.movedOnDelete).toBeUndefined();
        // Restore brings back only what this Delete removed: what the book (the RO Template preset) hid before stays hidden.
        expect([...back.sectionOverrides.hidden].sort()).toEqual([...keeps.sectionOverrides.hidden].sort());
        const back2 = restore(reopen(after), [...sc.del].reverse());
        expect(html(withState(book, back2.customSections, back2.sectionOverrides))).toBe(before);
        // The stored sections (numbers, anchors, list order) are byte-identical too.
        expect(JSON.stringify(back.customSections)).toBe(JSON.stringify(keeps.customSections));
        expect(JSON.stringify(back2.customSections)).toBe(JSON.stringify(keeps.customSections));
      }, 60000);
    }
  }
});

const printed = (book: PrintBook, k: KeepsBook) => kept(outline(html(withState(book, k.customSections, k.sectionOverrides))).body);
const chapter1 = (book: PrintBook, k: KeepsBook) => outline(html(withState(book, k.customSections, k.sectionOverrides))).body.find((l) => l.startsWith('1.0 '))!.slice(4);
const multi = (probe: PrintBook) => tplOf(probe).sectionGroups.some((g) => g.major === 2) && !((probe.customSections || {}) as Record<number, CustomSection[]>)[1]?.length && !((probe.sectionOverrides?.hidden || []) as string[]).includes('s1');

describe('Delete 1.0: the edge cases', () => {
  for (const key of DROP_BUILDER_CASES) {
    it(`${key}: a level-3 first, with no level 2 before it, joins as 1.1 (no level skipped)`, async () => {
      const probe = await printBook(PRINT_CASES[key]);
      const tpl = tplOf(probe);
      const hidden = ((probe.sectionOverrides?.hidden || []) as string[]);
      const sub = tpl.fixed.find(([id, , num]) => num === '1.1' && !hidden.includes(id));
      if (!sub || !multi(probe)) return;
      const { book, keeps } = await bookWith(key, [{ major: 1, title: 'KA3', level: 3, after: '1.1' }, { major: 1, title: 'KB' }]);
      expect(Object.values(keeps.customSections).flat().find((c) => c.title === 'KA3')?.level).toBe(3);
      const after = del(keeps, [1]);
      expect(printed(book, after)).toEqual(['1.1 KA3', '1.2 KB']);
      expect(standInGroups(after)).toEqual([]);
      const back = restore(after, [1]);
      expect(html(withState(book, back.customSections, back.sectionOverrides))).toBe(html(book));
    }, 60000);

    it(`${key}: the first kept section is already a level 1: nothing changes`, async () => {
      const probe = await printBook(PRINT_CASES[key]);
      if (!multi(probe)) return;
      const { book, keeps } = await bookWith(key, [{ major: 1, title: 'KL', level: 1 }]);
      const plain = del(keeps, [1], false);
      const after = del(keeps, [1]);
      expect(standInGroups(plain)).toEqual([]);
      expect(after.sectionOverrides.movedOnDelete).toBeUndefined();
      expect(html(withState(book, after.customSections, after.sectionOverrides))).toBe(html(withState(book, plain.customSections, plain.sectionOverrides)));
    }, 60000);

    it(`${key}: the confirm and the Restore row name the numbers print gives`, async () => {
      const probe = await printBook(PRINT_CASES[key]);
      if (!multi(probe)) return;
      const cases: [Add[], (n: string[], ch: string) => string][] = [
        [[{ major: 1, title: 'KA' }], (n, ch) => `Your added section "KA" stays in the book and moves into Section 1.0 "${ch}" as ${n[0]}.`],
        [[{ major: 1, title: 'KA' }, { major: 1, title: 'KB' }], (n, ch) => `Your 2 added sections stay in the book and move into Section 1.0 "${ch}" as ${n[0]} and ${n[1]}.`],
        [[{ major: 1, title: 'KA' }, { major: 1, title: 'KB' }, { major: 1, title: 'KB3', level: 3, after: 'KB' }], (n, ch) => `Your 3 added sections stay in the book and move into Section 1.0 "${ch}", starting at ${n[0]}.`],
      ];
      for (const [adds, want] of cases) {
        const { book, keeps } = await bookWith(key, adds);
        const ids = idsForMajor(keeps.tpl.fixed, 1);
        const join = majorDeleteJoin(keeps, ids);
        const text = majorDeleteConfirmText('1', 'Introduction', 0, { count: adds.length, heading: null, listed: true, join });
        const after = del(keeps, [1]);
        const nums = printed(book, after).map((l) => l.split(' ')[0]);
        expect(nums[0]).toBe('1.1');
        expect(text).toContain(want(nums, chapter1(book, after)));
        expect(text).not.toContain('(s)');
        expect(text).not.toMatch(/"Section 1"/);
        // Restore row for the deleted chapter.
        const items = removedItems(keeps.tpl.fixed, after.sectionOverrides.hidden, () => 'Introduction');
        expect(movedRestoreLabels(after, items).s1).toBe('Section 1.0 \u2014 Introduction (restoring moves your added sections back)');
      }
    }, 120000);
  }
});
describe('Delete 1.0 with an added level 1 after 2.0: print, TOC, canvas and the confirm agree (every builder)', () => {
  const majorsToc = (h: string) => outline(h).toc.filter((l) => /^\d+\.0 /.test(l));
  for (const key of DROP_BUILDER_CASES) {
    for (const withKa of [false, true]) {
      it(`${key}: ${withKa ? 'an added section under 1.0 and ' : ''}a late level 1 at the end of 2.0, then Delete 1.0`, async () => {
        const probe = await printBook(PRINT_CASES[key]);
        if (!multi(probe)) return;
        const adds: Add[] = [...(withKa ? [{ major: 1, title: 'KA' }] : []), { major: 2, title: 'KL', level: 1 }];
        const { book, keeps } = await bookWith(key, adds);
        const chapter2 = majorsOf(html(book)).find((l) => l.startsWith('2.0 '))!.slice(4);
        const join = majorDeleteJoin(keeps, idsForMajor(keeps.tpl.fixed, 1));
        const after = del(keeps, [1]);
        const h = html(withState(book, after.customSections, after.sectionOverrides));
        const body = majorsOf(h);
        // The next chapter takes 1.0 under its own heading; the late level 1 prints as 2.0, after it.
        expect(body[0]).toBe(`1.0 ${chapter2}`);
        expect(body[1]).toBe('2.0 KL');
        expect(majorsToc(h)).toEqual(body);
        expect(majorHeadingsFromState(after).map((m) => `${m.num} ${m.title}`)).toEqual(body);
        expect(standInGroups(after)).toEqual([]);
        if (withKa) {
          expect(join?.chapterTitle).toBe(chapter2);
          expect(join?.chapterNum).toBe('1.0');
          expect(kept(outline(h).body)).toEqual(['1.1 KA', '2.0 KL']);
          expect(kept(outline(h).toc)).toEqual(['1.1 KA', '2.0 KL']);
          const text = majorDeleteConfirmText('1', 'Introduction', 0, { count: 1, heading: null, listed: true, join });
          expect(text).toContain(`moves into Section 1.0 "${chapter2}" as 1.1.`);
        }
        const back = restore(after, [1]);
        expect(html(withState(book, back.customSections, back.sectionOverrides))).toBe(html(book));
      }, 60000);
    }
  }
});

/** Every order of `xs`. */
function orders<T>(xs: T[]): T[][] {
  if (xs.length <= 1) return [xs];
  return xs.flatMap((x, i) => orders([...xs.slice(0, i), ...xs.slice(i + 1)]).map((r) => [x, ...r]));
}
const stored = (k: KeepsBook) => JSON.stringify({ customSections: k.customSections, sectionOverrides: k.sectionOverrides });
/** What differs between two stored states, part by part (empty when they are byte-identical). */
function storedDiff(x: KeepsBook, y: KeepsBook): string {
  const a = JSON.parse(stored(x));
  const b = JSON.parse(stored(y));
  const out: string[] = [];
  for (const part of ['customSections', 'sectionOverrides']) {
    new Set([...Object.keys(a[part]), ...Object.keys(b[part])]).forEach((k) => {
      if (JSON.stringify(a[part][k]) !== JSON.stringify(b[part][k])) out.push(`${part}.${k}: ${JSON.stringify(a[part][k])} vs ${JSON.stringify(b[part][k])}`);
    });
    if (!out.length && JSON.stringify(a[part]) !== JSON.stringify(b[part])) out.push(`${part} key order: ${Object.keys(a[part])} vs ${Object.keys(b[part])}`);
  }
  return out.join('\n');
}

describe('Two Deletes, and Delete all: every Restore order is exact, stored and printed (every builder)', () => {
  type Multi = { name: string; adds: Add[]; dels: (shown: number[]) => number[][]; restores: (deleted: number[]) => number[][] };
  const CASES: Multi[] = [
    {
      name: 'sections under 1.0 and 2.0; Delete 1.0 and 2.0 in either order',
      adds: [{ major: 1, title: 'KA' }, { major: 1, title: 'KA3', level: 3, after: 'KA' }, { major: 2, title: 'KB' }],
      dels: () => [[1, 2], [2, 1]],
      restores: (d) => orders(d),
    },
    {
      name: 'a late level 1 too; Delete 1.0 and 2.0 in either order',
      adds: [{ major: 1, title: 'KA' }, { major: 2, title: 'KB' }, { major: 2, title: 'KL', level: 1 }],
      dels: () => [[1, 2], [2, 1]],
      restores: (d) => orders(d),
    },
    {
      // Deleting 2.0 first moves nothing (a level 1 is a chapter of its own); its numbering still comes back.
      name: 'a late level 1 the only one after 2.0; Delete 1.0 and 2.0 in either order',
      adds: [{ major: 1, title: 'KA' }, { major: 2, title: 'KL', level: 1 }],
      dels: () => [[1, 2], [2, 1]],
      restores: (d) => orders(d),
    },
    {
      name: 'sections under 2.0 only; Delete 1.0 and 2.0 in either order',
      adds: [{ major: 2, title: 'KA' }, { major: 2, title: 'KB' }],
      dels: () => [[1, 2], [2, 1]],
      restores: (d) => orders(d),
    },
    {
      name: 'Delete every chapter (first to last, and last to first)',
      adds: [{ major: 1, title: 'KA' }, { major: 2, title: 'KB' }],
      dels: (shown) => [shown, [...shown].reverse()],
      // Every order of the chapters whose Deletes moved sections (1.0, 2.0, the last), the rest after them;
      // and the whole book first to last and last to first.
      restores: (d) => {
        const key = [...new Set([1, 2, d[d.length - 1]])].filter((m) => d.includes(m));
        const rest = d.filter((m) => !key.includes(m)).sort((a, b) => a - b);
        const asc = [...d].sort((a, b) => a - b);
        return [...orders(key).map((o) => [...o, ...rest]), asc, [...asc].reverse()];
      },
    },
  ];
  for (const key of DROP_BUILDER_CASES) {
    for (const c of CASES) {
      it(`${key}: ${c.name}`, async () => {
        const probe = await printBook(PRINT_CASES[key]);
        if (!multi(probe)) return;
        const tpl = tplOf(probe);
        const hidden0 = (probe.sectionOverrides?.hidden || []) as string[];
        const shown = tpl.sectionGroups.map((g) => g.major).filter((m) => !hidden0.includes(`s${m}`));
        if (!shown.includes(1) || !shown.includes(2)) return;
        const { book, keeps } = await bookWith(key, c.adds);
        const before = html(book);
        for (const dels of c.dels(shown)) {
          let after = keeps;
          for (const m of dels) after = del(after, [m]);
          expect(after.sectionOverrides.hidden).toEqual(expect.arrayContaining(dels.map((m) => `s${m}`)));
          for (const order of c.restores(dels)) {
            for (const saved of [false, true]) {
              let back = saved ? reopen(after) : after;
              for (const m of order) back = restore(saved ? reopen(back) : back, [m]);
              const label = `delete ${dels.join(',')} restore ${order.join(',')}${saved ? ' (saved between)' : ''}`;
              expect(html(withState(book, back.customSections, back.sectionOverrides)), label).toBe(before);
              expect(storedDiff(back, saved ? reopen(keeps) : keeps), label).toBe('');
            }
          }
        }
      }, 180000);
    }
  }
});

describe('Delete 1.0 with an older-style text box (anchored by its number only)', () => {
  for (const key of DROP_BUILDER_CASES) {
    it(`${key}: the box on an added section, and one on the major itself, go with them; Restore is exact`, async () => {
      const probe = await printBook(PRINT_CASES[key]);
      if (!multi(probe)) return;
      const { book: b0, keeps: k0 } = await bookWith(key, [{ major: 1, title: 'KA' }]);
      const ka = Object.values(k0.customSections).flat().find((c) => c.title === 'KA')!;
      const boxes = [
        { id: 'box-old-ka', sectionNum: ka.sectionNum, title: '', content: 'BOXKA', level: 2, box: true },
        { id: 'box-old-major', sectionNum: '1', title: '', content: 'BOXMAJOR', level: 2, box: true },
      ] as CustomSection[];
      const keeps: KeepsBook = { ...k0, customSections: { ...k0.customSections, 1: [...(k0.customSections[1] || []), ...boxes] } };
      const book = withState(b0, keeps.customSections, keeps.sectionOverrides);
      const before = html(book);
      const after = del(keeps, [1]);
      expect(standInGroups(after)).toEqual([]);
      const h = html(withState(book, after.customSections, after.sectionOverrides));
      expect(majorsOf(h).some((l) => /^\d+\.0 Section \d+$/.test(l))).toBe(false);
      expect(printed(book, after)[0]).toBe('1.1 KA');
      // Both boxes go with KA, in the same list, on its new number (the one on the major sat on the stand-in).
      const all = Object.entries(after.customSections).flatMap(([b, l]) => l.map((c) => ({ b, c })));
      const kaNow = all.find((x) => x.c.id === ka.id)!;
      for (const id of ['box-old-ka', 'box-old-major']) {
        const bx = all.find((x) => x.c.id === id)!;
        expect(bx.b).toBe(kaNow.b);
        expect(bx.c.sectionNum).toBe(kaNow.c.sectionNum);
        expect(bx.c.insertAfter).toBeUndefined();
      }
      const moved = Object.values(after.sectionOverrides.movedOnDelete || {}).flatMap((r) => r.items.map((it) => it.id));
      expect(moved).toEqual(expect.arrayContaining([ka.id, 'box-old-ka', 'box-old-major']));
      const back = restore(after, [1]);
      expect(html(withState(book, back.customSections, back.sectionOverrides))).toBe(before);
      expect(storedDiff(back, keeps)).toBe('');
    }, 60000);
  }
});

describe('Books saved with a stand-in before this change', () => {
  const ctxOf = (b: PrintBook) => b.ctx as unknown as OmBuilderContext;
  /** Open as the builder does: the draft through applyDraftToState, the state it sets. */
  function open(book: PrintBook, k: KeepsBook): KeepsBook {
    const out: Partial<KeepsBook> = {};
    applyDraftToState(
      ctxOf(book),
      { fields: { ...(book.fields || {}) }, customSections: JSON.parse(JSON.stringify(k.customSections)), sectionOverrides: JSON.parse(JSON.stringify(k.sectionOverrides)), ctx: { ...(book.ctx as object) } } as unknown as LoadedDraft,
      {
        setFields: () => {}, setMediaMap: () => {}, setCover: () => {}, setRevisionRows: () => {}, setCtx: () => {},
        setCustomSections: (v: KeepsBook['customSections']) => (out.customSections = v),
        setSectionOverrides: (v: SectionOverrides) => (out.sectionOverrides = v),
      } as unknown as Parameters<typeof applyDraftToState>[2]
    );
    return { tpl: k.tpl, customSections: out.customSections!, sectionOverrides: out.sectionOverrides! };
  }

  for (const key of DROP_BUILDER_CASES) {
    it(`${key}: opening never changes it (no repair on open)`, async () => {
      const probe = await printBook(PRINT_CASES[key]);
      if (!multi(probe)) return;
      const { book, keeps } = await bookWith(key, [{ major: 1, title: 'KA' }, { major: 1, title: 'KB' }]);
      const old = del(keeps, [1], false); // saved by the old Delete: KA and KB under a "Section 1" stand-in
      expect(standInGroups(old).length).toBe(1);
      const oldHtml = html(withState(book, old.customSections, old.sectionOverrides));
      const opened = open(book, old);
      expect(html(withState(book, opened.customSections, opened.sectionOverrides))).toBe(oldHtml);
      expect(standInGroups(opened).length).toBe(1);
      expect(opened.sectionOverrides.movedOnDelete).toBeUndefined();
    }, 60000);
  }


});
