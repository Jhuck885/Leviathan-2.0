// @vitest-environment jsdom
// Demoting a late level-1 section after deleting major 1 keeps it in the chapter it sits in:
// after added 1.1–1.4, level 2 is 1.5 and level 3 is 1.4.1, never 2.1 or 2.1.1, and a level is
// never skipped. Print, TOC, nav and the editor canvas agree, in every builder and book type.
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it } from 'vitest';
import { OmBuilderCanvas } from '@/components/OmBuilderCanvas';
import { listXrefTargets } from '@/lib/om-xref';
import { getOmTemplate } from '@/lib/om-template';
import { parentOf, depthOf, compareSectionNums } from '@/lib/om-section-numbering';
import { deleteSectionConfirmText, levelChangeConfirmText } from '@/lib/om-change-level';
import { builderEditState, changeLevelEdit } from '@/lib/om-builder-edits';
import type { CustomSection } from '@/components/OmSectionInsert';
import {
  DROP_BUILDER_CASES,
  changeLevelInBook,
  lateL1AfterDeletedMajor,
  lateL1AfterEmptyMajor,
  e1ThenLateL1AtChapterEnd,
  loneL1AfterHidingMajors,
  deleteMajor,
  parsePrintHtml,
  printOf,
  tocAndBodyCustoms,
} from './fixtures/print-drop-cases';
import { PRINT_CASES, printBook } from './fixtures/builder-print-cases';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
type Book = Awaited<ReturnType<typeof lateL1AfterDeletedMajor>>;

const OWN = ['A1', 'A2', 'A3', 'A4', 'Late L1'] as const;
const ownTitle = (t: string) => OWN.includes(t as (typeof OWN)[number]);

const customsOf = (book: Book) =>
  Object.values((book.customSections || {}) as Record<number, CustomSection[]>)
    .flat()
    .filter((c) => !c.box && !c.page && !(book.sectionOverrides?.hidden || []).includes(c.id));

const byTitle = (book: Book, title: string) => customsOf(book).find((c) => c.title === title)!;

const chapterOf = (num: string) => num.replace(/\.0$/, '').split('.')[0];

/** Body headings "Section N ...", in order. */
const BODY_HEADINGS_LIMIT = 20;
const bodyHeadingsMemo = new Map<string, { num: string; title: string }[]>();
const bodyHeadings = (html: string) => {
  const hit = bodyHeadingsMemo.get(html);
  if (hit) {
    bodyHeadingsMemo.delete(html);
    bodyHeadingsMemo.set(html, hit);
    return hit;
  }
  const hs = [...parsePrintHtml(html).querySelectorAll('h2[data-sec], h3[data-sec], h4[data-sec], h5[data-sec]')]
    .map((e) => /^Section (\S+) (.*)$/.exec((e.textContent || '').replace(/\s+/g, ' ').trim()))
    .filter((m): m is RegExpExecArray => !!m)
    .map((m) => ({ num: m[1], title: m[2] }));
  bodyHeadingsMemo.set(html, hs);
  if (bodyHeadingsMemo.size > BODY_HEADINGS_LIMIT) {
    bodyHeadingsMemo.delete(bodyHeadingsMemo.keys().next().value!);
  }
  return hs;
};

/**
 * A demote must not move the target relative to anything printed before it.
 * The printed order of every heading is identical before and after, except the
 * target's own number and level. Headings after the target may renumber when a
 * level-1 is folded into the previous chapter.
 *
 * When densify prints a late L1 first (stored "2" shown as 1.0), nothing appears
 * before it in the HTML. In that case the headings of the chapter it sits after
 * (shown major 1) must still print before it after the demote, in the same order
 * and with the same numbers — otherwise stock sections of that chapter would be
 * dragged behind it.
 *
 * The only exception is a hidden-sibling hole: among same-parent same-depth
 * printed headings, a heading whose last integer is more than one greater than
 * the previous printed sibling's (1.1 then 1.7 Warranty; not 1.2 then 1.3).
 * previousShownNum does not always count those holes, so a heading that kept
 * its number, sits in such a hole, and already sorts after the target's new
 * number may appear after it. Every other heading printed before the target
 * must still print before it — a kept number alone is not enough.
 */
const titlesOf = (hs: { num: string; title: string }[]) => hs.map((h) => h.title);

const normNum = (num: string) => num.replace(/\.0$/, '');
const lastInt = (num: string) => {
  const parts = normNum(num).split('.');
  return Number(parts[parts.length - 1]);
};

/** True when `h` is a printed sibling sitting after a numbering gap from a hidden sibling. */
function isHiddenSiblingHole(headings: { num: string; title: string }[], h: { num: string; title: string }): boolean {
  const parent = parentOf(normNum(h.num));
  const depth = depthOf(normNum(h.num));
  const siblings = headings.filter((x) => parentOf(normNum(x.num)) === parent && depthOf(normNum(x.num)) === depth);
  const i = siblings.findIndex((x) => x.num === h.num && x.title === h.title);
  if (i < 0) return false;
  const prevTail = i === 0 ? 0 : lastInt(siblings[i - 1].num);
  return lastInt(h.num) > prevTail + 1;
}

function expectDemoteKeepsPlace(beforeHtml: string, afterHtml: string, targetTitle: string) {
  const before = bodyHeadings(beforeHtml);
  const after = bodyHeadings(afterHtml);
  const bi = before.findIndex((h) => h.title === targetTitle);
  const ai = after.findIndex((h) => h.title === targetTitle);
  expect(bi, `not printed before demote: ${targetTitle}`).toBeGreaterThanOrEqual(0);
  expect(ai, `not printed after demote: ${targetTitle}`).toBeGreaterThanOrEqual(0);
  const targetAfter = after[ai];
  const afterByTitle = new Map(after.filter((h) => h.title !== targetTitle).map((h) => [h.title, h]));
  // A heading that printed before the target and then changed number has been
  // shifted as a sibling — it must still print before the target. A heading
  // may appear after it only when it kept its number, already sorts after the
  // target's new number, and sits in a hidden-sibling hole (ps-blank/ps-mnt
  // 1.7 Warranty). Kept-number stock headings moved by lastCustomInChapter
  // (1.8.3 → 1.2.1) must still fail.
  const mustStayBefore = (pre: { num: string; title: string }[]) =>
    pre.filter((h) => {
      const n = afterByTitle.get(h.title);
      if (!n) return true;
      if (
        n.num === h.num &&
        compareSectionNums(n.num, targetAfter.num) > 0 &&
        isHiddenSiblingHole(before, h)
      ) {
        return false;
      }
      return true;
    });
  const pre = before.slice(0, bi);
  if (pre.length) {
    const stay = mustStayBefore(pre);
    expect(after.slice(0, ai)).toEqual(stay);
    const skip = new Set(pre.filter((h) => !stay.some((s) => s.title === h.title)).map((h) => h.title));
    expect(titlesOf(after.filter((h) => !skip.has(h.title))), 'heading order').toEqual(
      titlesOf(before.filter((h) => !skip.has(h.title)))
    );
    return;
  }
  const priorChapter = before.filter((h) => h.title !== targetTitle && chapterOf(h.num) === '1');
  const stay = mustStayBefore(priorChapter);
  const afterPre = after.slice(0, ai);
  for (const h of stay) {
    expect(afterPre.map((x) => x.title), `moved after ${targetTitle}: ${h.num} ${h.title}`).toContain(h.title);
  }
  stay.forEach((h, i) => {
    if (i === 0) return;
    const prev = afterPre.find((x) => x.title === stay[i - 1].title);
    const cur = afterPre.find((x) => x.title === h.title);
    expect(afterPre.indexOf(cur!), `${h.title} left the chapter-1 order`).toBeGreaterThan(afterPre.indexOf(prev!));
  });
}

/** A level-3 (or deeper) heading whose parent number is not also a heading — a skipped level. */
const skippedLevels = (html: string): string[] => {
  const nums = bodyHeadings(html).map((h) => h.num.replace(/\.0$/, ''));
  const set = new Set(nums);
  return nums.filter((n) => {
    if (depthOf(n) < 3) return false;
    const p = parentOf(n);
    return !set.has(p) && !set.has(p + '.0');
  });
};

const navCustoms = (book: Book, ids: Set<string>) => {
  const ctx = book.ctx as unknown as Record<string, unknown>;
  const tpl = getOmTemplate(String(ctx.projectType || ''), ctx as never);
  return listXrefTargets({
    fixed: tpl.fixed,
    customSections: (book.customSections || {}) as Record<number, CustomSection[]>,
    overrides: book.sectionOverrides as never,
    parentHeadings: tpl.parentHeadings,
  })
    .filter((t) => ids.has(t.id))
    .map((t) => `${t.num} ${t.title}`);
};

const major0 = (l: string[]) => l.map((t) => t.replace(/^(\d+) /, '$1.0 '));

const canvasCustomsMemo = new WeakMap<Book, Map<string, Promise<string[]>>>();
async function canvasCustoms(book: Book, ids: Set<string>): Promise<string[]> {
  const k = [...ids].sort().join('\0');
  let by = canvasCustomsMemo.get(book);
  if (!by) {
    by = new Map();
    canvasCustomsMemo.set(book, by);
  }
  const hit = by.get(k);
  if (hit) return hit;
  const built = canvasCustomsUncached(book, ids);
  by.set(k, built);
  return built;
}

async function canvasCustomsUncached(book: Book, ids: Set<string>): Promise<string[]> {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const root = createRoot(host);
  const noop = () => {};
  const open = new Proxy({}, { get: () => true });
  const ctx = book.ctx as unknown as Record<string, unknown>;
  const props = {
    ctx, fields: book.fields || {}, setField: noop, customSections: book.customSections || {}, setCustomSections: noop,
    mediaMap: {}, onMediaChange: noop, cover: book.cover, setCover: noop, revisionRows: [], setRevisionRows: noop,
    sectionOverrides: book.sectionOverrides, setSectionOverrides: noop, setCtx: noop,
    handleDocumentNumberChange: noop, handleAddSection: noop, handleDeleteCustom: noop, handleMoveCustom: noop, canMove: () => false,
    extraMajors: [], openMajors: open, openSubs: open, setOpenMajors: noop, setOpenSubs: noop,
    toggleMajor: noop, toggleSub: noop, hideIds: noop, renameSection: noop, deleteSection: noop,
    showPreview: false, previewRef: { current: null }, buildPreviewHTML: () => '', generatePreview: noop, generatePdf: noop, saveDraft: noop,
    saveBusy: false, pdfBusy: false, draftStatus: '',
  };
  await act(async () => root.render(createElement(OmBuilderCanvas as never, props as never)));
  const seen = [...host.querySelectorAll('[data-om-section]')].map((e) => e.getAttribute('data-om-section') || '').filter((id) => ids.has(id));
  act(() => root.unmount());
  host.remove();
  return seen;
}

async function canvasAddLabels(book: Book): Promise<{ bar: string; after: string }[]> {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const root = createRoot(host);
  const noop = () => {};
  const open = new Proxy({}, { get: () => true });
  const ctx = book.ctx as unknown as Record<string, unknown>;
  const props = {
    ctx, fields: book.fields || {}, setField: noop, customSections: book.customSections || {}, setCustomSections: noop,
    mediaMap: {}, onMediaChange: noop, cover: book.cover, setCover: noop, revisionRows: [], setRevisionRows: noop,
    sectionOverrides: book.sectionOverrides, setSectionOverrides: noop, setCtx: noop,
    handleDocumentNumberChange: noop, handleAddSection: noop, handleDeleteCustom: noop, handleMoveCustom: noop, canMove: () => false,
    extraMajors: [], openMajors: open, openSubs: open, setOpenMajors: noop, setOpenSubs: noop,
    toggleMajor: noop, toggleSub: noop, hideIds: noop, renameSection: noop, deleteSection: noop,
    showPreview: false, previewRef: { current: null }, buildPreviewHTML: () => '', generatePreview: noop, generatePdf: noop, saveDraft: noop,
    saveBusy: false, pdfBusy: false, draftStatus: '',
  };
  await act(async () => root.render(createElement(OmBuilderCanvas as never, props as never)));
  const majors = [...host.querySelectorAll('[data-om-major]')];
  const out = majors.map((el) => {
    const bar = (el.querySelector('[data-om-major-bar] h2')?.textContent || '').replace(/\s+/g, ' ').trim();
    // The "+ Add Section after N" bar is a sibling of the major block, in the same wrapper.
    const scope = el.parentElement || el;
    const add = [...scope.querySelectorAll('button')].find((b) => /\+ Add Section after /.test((b.textContent || '').replace(/\s+/g, ' ')));
    const after = /after (\S+)\s*$/.exec((add?.textContent || '').replace(/\s+/g, ' ').trim())?.[1] || '';
    return { bar, after };
  });
  act(() => root.unmount());
  host.remove();
  return out;
}

function applyDemote(book: Book, level: 2 | 3 | 4): Book {
  const next = changeLevelInBook(book, 'Late L1', level);
  if (!next || 'refused' in next) throw new Error(`demote to L${level} refused: ${!next ? 'null' : next.refused}`);
  return next;
}

function draftSnapshot(book: Book): string {
  return JSON.stringify({
    customSections: book.customSections,
    sectionOverrides: {
      numbers: book.sectionOverrides?.numbers || {},
      hidden: [...(book.sectionOverrides?.hidden || [])],
    },
  });
}

const isMajorNum = (num: string) => num.replace(/\.0$/, '').split('.').length === 1;

/** The major the section sits under in print. A level-1 belongs to the previous heading's major. */
function belongingMajor(book: Book, title: string): { chapter: string; title: string } {
  const headings = bodyHeadings(printOf(book).html);
  const i = headings.findIndex((h) => h.title === title);
  if (i < 0) throw new Error(`not printed: ${title}`);
  const majorAt = (idx: number) => {
    for (let j = idx; j >= 0; j--) {
      if (isMajorNum(headings[j].num)) {
        return { chapter: chapterOf(headings[j].num), title: headings[j].title };
      }
    }
    return { chapter: chapterOf(headings[idx].num), title: headings[idx].title };
  };
  if (isMajorNum(headings[i].num) && i > 0) return majorAt(i - 1);
  return majorAt(i);
}

function expectSurfacesAgree(book: Book, own: (t: string) => boolean) {
  const customs = customsOf(book);
  const { html, printedIds } = printOf(book);
  customs.forEach((c) => expect(printedIds.has(c.id), c.title).toBe(true));
  const { toc, body } = tocAndBodyCustoms(html, customs);
  expect(body).toEqual(toc);
  expect(skippedLevels(html)).toEqual([]);
  const ownToc = toc.filter((t) => own(t.slice(t.indexOf(' ') + 1)));
  const nav = major0(navCustoms(book, new Set(customs.map((c) => c.id))).filter((t) => own(t.slice(t.indexOf(' ') + 1))));
  expect(nav).toEqual(ownToc);
  return { html, toc, body, ownToc, customs };
}

describe.each(DROP_BUILDER_CASES)('demoting a late L1 after deleting major 1 stays in the chapter (%s)', (caseKey) => {
  it.each([
    ['host next, to level 2, stays in that chapter (never 2.1)', 2, 'next'],
    ['host next, to level 3, stays in that chapter (never 2.1.1)', 3, 'next'],
    ['host deleted, to level 2, stays in that chapter (never 2.1)', 2, 'deleted'],
    ['host deleted, to level 3, stays in that chapter (never 2.1.1)', 3, 'deleted'],
  ] as const)('%s', async (_name, level, host) => {
    const start = await lateL1AfterDeletedMajor(caseKey, true, host);
    const a4 = byTitle(start, 'A4');
    const chapter = chapterOf(a4.sectionNum);
    const late0 = byTitle(start, 'Late L1');
    expect(late0.level).toBe(1);
    expect(chapterOf(late0.sectionNum)).not.toBe(chapter);

    const html0 = printOf(start).html;
    const book = applyDemote(start, level);
    const late = byTitle(book, 'Late L1');
    expect(chapterOf(late.sectionNum), late.sectionNum).toBe(chapter);
    expectDemoteKeepsPlace(html0, printOf(book).html, 'Late L1');

    const own = (t: string) => ownTitle(t);
    const { html, ownToc } = expectSurfacesAgree(book, own);
    expect(ownToc).toHaveLength(5);
    const titleOf = new Map(customsOf(book).map((c) => [c.id, String(c.title)]));
    const painted = await canvasCustoms(book, new Set(titleOf.keys()));
    expect([...painted].sort()).toEqual([...titleOf.keys()].sort());
    expect(painted.map((id) => titleOf.get(id)).filter((t) => t && own(t))).toEqual(ownToc.map((t) => t.slice(t.indexOf(' ') + 1)));

    // pcn-template and ps-mnt used to print 2.1.1 directly under 2.0.
    expect(bodyHeadings(html).some((h) => h.title === 'Late L1' && (h.num === '2.1' || h.num === '2.1.1'))).toBe(false);
  }, 180_000);
});

describe.each(DROP_BUILDER_CASES)('demoting a late L1 to L3 caps at L2 when the chapter has no level-2 (%s)', (caseKey) => {
  it('becomes 1.1 in that chapter, never 1.1.1 under 1.0 or 2.1.1 under 2.0', async () => {
    const start = await lateL1AfterEmptyMajor(caseKey, 1);
    const late0 = byTitle(start, 'Late L1');
    expect(late0.level).toBe(1);
    const chapter = '1';
    expect(chapterOf(late0.sectionNum)).not.toBe(chapter);
    const book = applyDemote(start, 3);
    const late = byTitle(book, 'Late L1');
    expect(late.level, `${late.sectionNum} L${late.level}`).toBe(2);
    expect(late.sectionNum).toBe('1.1');
    const { html, ownToc } = expectSurfacesAgree(book, (t) => t === 'Late L1');
    expect(ownToc).toEqual(['1.1 Late L1']);
    expect(skippedLevels(html)).toEqual([]);
    expect(bodyHeadings(html).some((h) => h.title === 'Late L1' && /^(2\.1|2\.1\.1|1\.1\.1)$/.test(h.num))).toBe(false);
    const titleOf = new Map(customsOf(book).map((c) => [c.id, String(c.title)]));
    const painted = await canvasCustoms(book, new Set(titleOf.keys()));
    expect(painted.map((id) => titleOf.get(id)).filter((t) => t === 'Late L1')).toEqual(['Late L1']);
  }, 180_000);
});

describe('Add Section after N uses the shown number, not the template number', () => {
  it('pcn-template: after major 1 is deleted, Review and Approval shows as 2.0 and the bar says after 2', async () => {
    const book = deleteMajor(await printBook(PRINT_CASES['pcn-template'])).book;
    const labels = await canvasAddLabels(book);
    const review = labels.find((l) => /Review and Approval/i.test(l.bar));
    // Shown number 2.0: 'Section 2.0 ' here, 'SECTION 2.0—' after #230.
    expect(review?.bar).toMatch(/section\s+2\.0/i);
    expect(review?.after, JSON.stringify(labels)).toBe('2');
    expect(labels.filter((l) => l.after && l.bar).every((l) => {
      const shown = /section\s+(\d+(?:\.\d+)*)/i.exec(l.bar)?.[1] || '';
      const shownMajor = shown.replace(/\.0$/, '').split('.')[0];
      const afterMajor = l.after.replace(/\.0$/, '').split('.')[0];
      return afterMajor === shownMajor;
    })).toBe(true);
  }, 180_000);
});


describe.each(DROP_BUILDER_CASES)('cap confirm says it capped (%s)', (caseKey) => {
  it("names Level 2, why it can't go to Level 3, and the printed number", async () => {
    const start = await lateL1AfterEmptyMajor(caseKey, 1);
    const late = byTitle(start, 'Late L1');
    const tpl = getOmTemplate(String((start.ctx as { projectType?: string }).projectType || ''), start.ctx as never);
    const so = start.sectionOverrides || { numbers: {}, hidden: [] };
    const buckets = (start.customSections || {}) as Record<number, CustomSection[]>;
    const major = Number(Object.keys(buckets).find((k) => (buckets[Number(k)] || []).some((c) => c.id === late.id)));
    const e = changeLevelEdit(tpl.fixed, builderEditState(buckets, { numbers: so.numbers || {}, hidden: so.hidden || [] }), { major, id: late.id, level: 3 });
    if (!e || 'refused' in e) throw new Error(`cap edit refused: ${!e ? 'null' : e.refused}`);
    const text = levelChangeConfirmText(late, 3, 0, { level: e.placedLevel, num: e.placedNum });
    expect(text).toBe(
      `Change "${late.title}" to Level 2? It becomes ${e.placedNum}. It can't go to Level 3 here: there's no Level 2 section above it in this chapter. TOC and numbering will update.`
    );
    const book = applyDemote(start, 3);
    const printed = bodyHeadings(printOf(book).html).find((h) => h.title === 'Late L1')?.num;
    expect(printed).toBe(e.placedNum);
    expect(text).toContain(`It becomes ${printed}.`);
  }, 180_000);
});

describe('level-change confirm drops the stored number', () => {
  it('a non-cap change asks by title and the placed level, not the stored section number', () => {
    const target = { id: 'x', title: 'Late L1', sectionNum: '2', level: 1, content: '' } as CustomSection;
    expect(levelChangeConfirmText(target, 2, 0, { level: 2, num: '1.5' })).toBe(
      'Change "Late L1" to Level 2? It becomes 1.5. TOC and numbering will update.'
    );
    expect(levelChangeConfirmText(target, 2, 1, { level: 2, num: '1.5' })).toBe(
      'Change "Late L1" to Level 2? It becomes 1.5. Its subsection moves with it, one level down, and keeps its text. TOC and numbering will update.'
    );
    expect(levelChangeConfirmText(target, 2, 2, { level: 2, num: '1.10' })).toBe(
      'Change "Late L1" to Level 2? It becomes 1.10. Its 2 subsections move with it, one level down each, and keep their text. TOC and numbering will update.'
    );
    expect(levelChangeConfirmText({ ...target, level: 2 }, 3, 0, { level: 3, num: '1.4.1' })).toBe(
      'Change "Late L1" to Level 3? It becomes 1.4.1. TOC and numbering will update.'
    );
    expect(levelChangeConfirmText({ ...target, level: 2 }, 3, 1, { level: 3, num: '1.3.1' })).toBe(
      'Change "Late L1" to Level 3? It becomes 1.3.1. Its subsection moves with it, one level down, and keeps its text. TOC and numbering will update.'
    );
    expect(levelChangeConfirmText(target, 3, 0, { level: 2, num: '1.1' })).toBe(
      'Change "Late L1" to Level 2? It becomes 1.1. It can\'t go to Level 3 here: there\'s no Level 2 section above it in this chapter. TOC and numbering will update.'
    );
    expect(deleteSectionConfirmText('1.4', 'A4', 0)).toBe(
      'Delete section 1.4 "A4"? TOC and numbering will update.'
    );
    expect(deleteSectionConfirmText('1.4', 'A4', 1)).toBe(
      'Delete section 1.4 "A4" and its subsection? TOC and numbering will update.'
    );
    expect(deleteSectionConfirmText('1.4', 'A4', 2)).toBe(
      'Delete section 1.4 "A4" and 2 subsections? TOC and numbering will update.'
    );
  });
});


describe.each(DROP_BUILDER_CASES)('lone L1 shown as 1 is refused and the book is unchanged (%s)', (caseKey) => {
  it.each([
    ['A: add in major 1, make L1, delete major 1, then L2', 'first', 2],
    ['A: add in major 1, make L1, delete major 1, then L3', 'first', 3],
    ['A: add in major 1, make L1, delete major 1, then L4', 'first', 4],
    ['B: lone L1 in major 1, delete all majors, then L2', 'all', 2],
    ['B: lone L1 in major 1, delete all majors, then L3', 'all', 3],
    ['B: lone L1 in major 1, delete all majors, then L4', 'all', 4],
  ] as const)('%s', async (_name, which, level) => {
    const start = await loneL1AfterHidingMajors(caseKey, which);
    const late0 = byTitle(start, 'Late L1');
    expect(late0.level).toBe(1);
    expect(chapterOf(late0.sectionNum)).toBe('1');
    expect(late0.sectionNum.replace(/\.0$/, '')).toBe('1');
    const draft0 = draftSnapshot(start);
    const print0 = printOf(start).html;
    const belong0 = belongingMajor(start, 'Late L1');
    const { ownToc } = expectSurfacesAgree(start, (t) => t === 'Late L1');
    const titleOf = new Map(customsOf(start).map((c) => [c.id, String(c.title)]));
    const painted0 = await canvasCustoms(start, new Set(titleOf.keys()));
    const next = changeLevelInBook(start, 'Late L1', level);
    expect(next && 'refused' in next ? next.refused : next).toBe(
      `Can't change "Late L1" to Level ${level}: there is no section above it to put it under.`
    );
    expect(draftSnapshot(start)).toBe(draft0);
    expect(printOf(start).html).toBe(print0);
    expect(belongingMajor(start, 'Late L1')).toEqual(belong0);
    expect(byTitle(start, 'Late L1')).toMatchObject({ level: 1, title: 'Late L1' });
    const again = expectSurfacesAgree(start, (t) => t === 'Late L1');
    expect(again.ownToc).toEqual(ownToc);
    const painted = await canvasCustoms(start, new Set(titleOf.keys()));
    expect(painted).toEqual(painted0);
  }, 180_000);
});

describe('Designer Case A is refused in trt-plh-goby, pcn-template and ps-mnt', () => {
  it.each(['trt-plh-goby', 'pcn-template', 'ps-mnt'] as const)('%s keeps Late L1 first and does not join the next chapter', async (caseKey) => {
    const start = await loneL1AfterHidingMajors(caseKey, 'first');
    const before = bodyHeadings(printOf(start).html);
    expect(before[0]?.title).toBe('Late L1');
    expect(before[0]?.num.replace(/\.0$/, '')).toBe('1');
    const draft0 = draftSnapshot(start);
    const html0 = printOf(start).html;
    for (const level of [2, 3, 4] as const) {
      const next = changeLevelInBook(start, 'Late L1', level);
      expect(next && 'refused' in next ? next.refused : next).toMatch(
        /there is no section above it to put it under\.$/
      );
      expect(draftSnapshot(start)).toBe(draft0);
      expect(printOf(start).html).toBe(html0);
    }
    const after = bodyHeadings(printOf(start).html);
    expect(after).toEqual(before);
    expect(after.some((h) => h.title === 'Late L1' && /^1\.1/.test(h.num))).toBe(false);
  }, 180_000);
});

describe.each(DROP_BUILDER_CASES)('confirm text matches the placed result for every cap (%s)', (caseKey) => {
  it.each([
    ['empty major 1, L3', 'empty-1'],
    ['after emptied major 2, L3', 'empty-2'],
  ] as const)('%s', async (_name, kind) => {
    const ctxMajor = kind === 'empty-2' ? 2 : 1;
    if (kind === 'empty-2') {
      const probe = await printBook(PRINT_CASES[caseKey]);
      const tpl = getOmTemplate(String((probe.ctx as { projectType?: string }).projectType || ''), probe.ctx as never);
      if (tpl.majorSectionCount < 2) return;
    }
    const start = await lateL1AfterEmptyMajor(caseKey, ctxMajor);
    const late = byTitle(start, 'Late L1');
    const tpl = getOmTemplate(String((start.ctx as { projectType?: string }).projectType || ''), start.ctx as never);
    const so = start.sectionOverrides || { numbers: {}, hidden: [] };
    const buckets = (start.customSections || {}) as Record<number, CustomSection[]>;
    const major = Number(Object.keys(buckets).find((k) => (buckets[Number(k)] || []).some((c) => c.id === late.id)));
    const e = changeLevelEdit(tpl.fixed, builderEditState(buckets, { numbers: so.numbers || {}, hidden: so.hidden || [] }), { major, id: late.id, level: 3 });
    if (!e || 'refused' in e) throw new Error(`cap edit refused: ${!e ? 'null' : e.refused}`);
    if (kind !== 'empty-2') expect(e.placedLevel).toBe(2);
    const text = levelChangeConfirmText(late, 3, 0, { level: e.placedLevel, num: e.placedNum });
    if (e.placedLevel !== 3) {
      expect(text).toBe(
        `Change "${late.title}" to Level 2? It becomes ${e.placedNum}. It can't go to Level 3 here: there's no Level 2 section above it in this chapter. TOC and numbering will update.`
      );
    } else {
      expect(text).toBe(
        `Change "${late.title}" to Level 3? It becomes ${e.placedNum}. TOC and numbering will update.`
      );
    }
    const next = changeLevelInBook(start, 'Late L1', 3);
    if (!next || 'refused' in next) throw new Error('apply refused');
    const printed = bodyHeadings(printOf(next).html).find((h) => h.title === 'Late L1')?.num;
    expect(printed).toBe(e.placedNum);
    expect(text).toContain(`It becomes ${printed}.`);
  }, 180_000);
});

describe.each(DROP_BUILDER_CASES)('a level change stays under the same major (%s)', (caseKey) => {
  it.each([
    ['after A1–A4 and major 1 deleted, L2', 'deleted', 2],
    ['after A1–A4 and major 1 deleted, L3', 'deleted', 3],
    ['after A1–A4 and major 1 deleted, L4', 'deleted', 4],
    ['empty major 1, L2', 'empty', 2],
    ['empty major 1, L3', 'empty', 3],
    ['empty major 1, L4', 'empty', 4],
    ['A: first in the book, L2', 'a', 2],
    ['A: first in the book, L3', 'a', 3],
    ['A: first in the book, L4', 'a', 4],
    ['B: all majors deleted, L2', 'b', 2],
    ['B: all majors deleted, L3', 'b', 3],
    ['B: all majors deleted, L4', 'b', 4],
  ] as const)('%s', async (_name, kind, level) => {
    const start =
      kind === 'a' || kind === 'b'
        ? await loneL1AfterHidingMajors(caseKey, kind === 'a' ? 'first' : 'all')
        : kind === 'empty'
          ? await lateL1AfterEmptyMajor(caseKey, 1)
          : await lateL1AfterDeletedMajor(caseKey, true, 'deleted');
    const belong0 = belongingMajor(start, 'Late L1');
    const draft0 = draftSnapshot(start);
    const next = changeLevelInBook(start, 'Late L1', level);
    if (kind === 'a' || kind === 'b') {
      expect(next && 'refused' in next ? next.refused : next).toMatch(/there is no section above it to put it under\.$/);
      expect(draftSnapshot(start)).toBe(draft0);
      expect(belongingMajor(start, 'Late L1')).toEqual(belong0);
      return;
    }
    if (!next || 'refused' in next) throw new Error(`allowed change refused: ${!next ? 'null' : next.refused}`);
    const belong = belongingMajor(next, 'Late L1');
    expect(belong).toEqual(belong0);
    const late = byTitle(next, 'Late L1');
    expect(chapterOf(late.sectionNum)).toBe(belong0.chapter);
  }, 180_000);
});

describe('changeLevelEdit does not return a placement when the level does not change', () => {
  it('returns null, so confirm cannot be built as Level undefined / It becomes .', async () => {
    const start = await lateL1AfterEmptyMajor('pcn-template', 1);
    const late = byTitle(start, 'Late L1');
    const tpl = getOmTemplate(String((start.ctx as { projectType?: string }).projectType || ''), start.ctx as never);
    const so = start.sectionOverrides || { numbers: {}, hidden: [] };
    const buckets = (start.customSections || {}) as Record<number, CustomSection[]>;
    const major = Number(Object.keys(buckets).find((k) => (buckets[Number(k)] || []).some((c) => c.id === late.id)));
    const e = changeLevelEdit(tpl.fixed, builderEditState(buckets, { numbers: so.numbers || {}, hidden: so.hidden || [] }), {
      major,
      id: late.id,
      level: late.level as 1,
    });
    expect(e).toBeNull();
    const partial = { level: undefined as unknown as 2, num: '' };
    const text = `Change "${late.title}" to Level ${partial.level}? It becomes ${partial.num}.`;
    expect(text).toContain('Level undefined');
    expect(text).toMatch(/It becomes \./);
    // The edit path never hands that placement to the confirm helper.
    expect(e && !('refused' in e) ? e.placedLevel : null).toBeNull();
  }, 180_000);
});

describe('ps-go-by: E1 after 1.1, Late at the end of chapter 1, then demote', () => {
  it.each([
    [2, '1.9'],
    [3, '1.8.3'],
    [4, '1.8.2.1'],
  ] as const)('to L%s becomes %s and does not move past headings printed before it', async (level, num) => {
    const start = await e1ThenLateL1AtChapterEnd('ps-go-by');
    const late0 = byTitle(start, 'Late L1');
    expect(late0.level).toBe(1);
    const html0 = printOf(start).html;
    const heads0 = bodyHeadings(html0);
    const lateH = heads0.find((h) => h.title === 'Late L1');
    expect(lateH?.num.replace(/\.0$/, '')).toBe('2');
    expect(heads0.some((h) => h.title === 'E1')).toBe(true);
    const book = applyDemote(start, level);
    const printed = bodyHeadings(printOf(book).html).find((h) => h.title === 'Late L1');
    expect(printed?.num).toBe(num);
    expectDemoteKeepsPlace(html0, printOf(book).html, 'Late L1');
    const tpl = getOmTemplate(String((start.ctx as { projectType?: string }).projectType || ''), start.ctx as never);
    const so = start.sectionOverrides || { numbers: {}, hidden: [] };
    const buckets = (start.customSections || {}) as Record<number, CustomSection[]>;
    const major = Number(Object.keys(buckets).find((k) => (buckets[Number(k)] || []).some((c) => c.id === late0.id)));
    const e = changeLevelEdit(tpl.fixed, builderEditState(buckets, { numbers: so.numbers || {}, hidden: so.hidden || [] }), {
      major,
      id: late0.id,
      level,
    });
    if (!e || 'refused' in e) throw new Error(`demote to L${level} refused: ${!e ? 'null' : e.refused}`);
    expect(e.placedNum).toBe(printed?.num);
    expect(levelChangeConfirmText(late0, level, 0, { level: e.placedLevel, num: e.placedNum })).toContain(`It becomes ${printed?.num}.`);
  }, 180_000);
});

describe.each(DROP_BUILDER_CASES)('demote keeps heading order and confirm equals print (%s)', (caseKey) => {
  it.each([
    ['next', 2],
    ['next', 3],
    ['next', 4],
    ['deleted', 2],
    ['deleted', 3],
    ['deleted', 4],
    ['e1', 2],
    ['e1', 3],
    ['e1', 4],
  ] as const)('shape %s to L%s: confirm It becomes N equals print, and refuse stays refused', async (shape, level) => {
    const start = shape === 'e1' ? await e1ThenLateL1AtChapterEnd(caseKey) : await lateL1AfterDeletedMajor(caseKey, true, shape);
    const draft0 = draftSnapshot(start);
    const html0 = printOf(start).html;
    const tpl = getOmTemplate(String((start.ctx as { projectType?: string }).projectType || ''), start.ctx as never);
    const so = start.sectionOverrides || { numbers: {}, hidden: [] };
    const buckets = (start.customSections || {}) as Record<number, CustomSection[]>;
    const late0 = byTitle(start, 'Late L1');
    const major = Number(Object.keys(buckets).find((k) => (buckets[Number(k)] || []).some((c) => c.id === late0.id)));
    const e = changeLevelEdit(tpl.fixed, builderEditState(buckets, { numbers: so.numbers || {}, hidden: so.hidden || [] }), {
      major,
      id: late0.id,
      level,
    });
    const next = changeLevelInBook(start, 'Late L1', level);
    if (e && 'refused' in e) {
      expect(next && 'refused' in next ? next.refused : next).toBe(e.refused);
      expect(e.refused).toBe(
        `Can't change "Late L1" to Level ${level}: there is no section above it to put it under.`
      );
      expect(draftSnapshot(start)).toBe(draft0);
      return;
    }
    if (!e || !next || 'refused' in next) throw new Error(`demote to L${level} refused: ${!next ? 'null' : 'refused' in next ? next.refused : 'edit missing'}`);
    const html1 = printOf(next).html;
    const printed = bodyHeadings(html1).find((h) => h.title === 'Late L1')?.num;
    expect(printed).toBe(e.placedNum);
    expect(levelChangeConfirmText(late0, level, 0, { level: e.placedLevel, num: e.placedNum })).toContain(`It becomes ${printed}.`);
    expectDemoteKeepsPlace(html0, html1, 'Late L1');
    expectSurfacesAgree(next, (t) => t === 'Late L1' || t === 'E1' || ownTitle(t));
  }, 180_000);
});
