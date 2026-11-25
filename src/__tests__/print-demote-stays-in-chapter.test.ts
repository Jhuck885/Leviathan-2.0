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
import { parentOf, depthOf } from '@/lib/om-section-numbering';
import { levelChangeConfirmText } from '@/lib/om-change-level';
import { builderEditState, changeLevelEdit } from '@/lib/om-builder-edits';
import type { CustomSection } from '@/components/OmSectionInsert';
import {
  DROP_BUILDER_CASES,
  changeLevelInBook,
  lateL1AfterDeletedMajor,
  lateL1AfterEmptyMajor,
  loneL1AfterHidingMajors,
  deleteMajor,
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
const bodyHeadings = (html: string) =>
  [...new DOMParser().parseFromString(html, 'text/html').querySelectorAll('h2[data-sec], h3[data-sec], h4[data-sec], h5[data-sec]')]
    .map((e) => /^Section (\S+) (.*)$/.exec((e.textContent || '').replace(/\s+/g, ' ').trim()))
    .filter((m): m is RegExpExecArray => !!m)
    .map((m) => ({ num: m[1], title: m[2] }));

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

async function canvasCustoms(book: Book, ids: Set<string>): Promise<string[]> {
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

function applyDemote(book: Book, level: 2 | 3): Book {
  const next = changeLevelInBook(book, 'Late L1', level);
  if (!next || 'refused' in next) throw new Error(`demote to L${level} refused: ${!next ? 'null' : next.refused}`);
  return next;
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
    ['to level 2, becomes the next level-2 in that chapter (1.5, never 2.1)', 2],
    ['to level 3, sits under the last level-2 in that chapter (1.4.1, never 2.1.1)', 3],
  ] as const)('%s', async (_name, level) => {
    const start = await lateL1AfterDeletedMajor(caseKey, true);
    const a4 = byTitle(start, 'A4');
    const chapter = chapterOf(a4.sectionNum);
    const late0 = byTitle(start, 'Late L1');
    expect(late0.level).toBe(1);
    expect(chapterOf(late0.sectionNum)).not.toBe(chapter);

    const book = applyDemote(start, level);
    const late = byTitle(book, 'Late L1');
    expect(chapterOf(late.sectionNum), late.sectionNum).toBe(chapter);
    if (level === 2) {
      const parts = a4.sectionNum.split('.');
      expect(late).toMatchObject({ level: 2, sectionNum: `${parts[0]}.${Number(parts[1]) + 1}` });
    } else {
      expect(late).toMatchObject({ level: 3, sectionNum: `${a4.sectionNum}.1` });
    }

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
    expect(review?.bar).toMatch(/Section 2\.0 /);
    expect(review?.after, JSON.stringify(labels)).toBe('2');
    expect(labels.filter((l) => l.after && l.bar).every((l) => {
      const shown = /Section (\S+)/.exec(l.bar)?.[1] || '';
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
      `Change "${late.title}" to Level 2? It can't go to Level 3 here: there's no Level 2 section above it in this chapter. It becomes ${e.placedNum}. TOC and numbering will update.`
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
    expect(levelChangeConfirmText(target, 2, 2, { level: 2, num: '1.10' })).toBe(
      'Change "Late L1" to Level 2? Its 2 subsection(s) move with it, one level down each, and keep their text. It becomes 1.10. TOC and numbering will update.'
    );
    expect(levelChangeConfirmText({ ...target, level: 2 }, 3, 0, { level: 3, num: '1.4.1' })).toBe(
      'Change "Late L1" to Level 3? TOC and numbering will update.'
    );
  });
});

describe.each(DROP_BUILDER_CASES)('lone L1 shown as 1 demotes to 1.1, never refused (%s)', (caseKey) => {
  it.each([
    ['A: add in major 1, make L1, delete major 1, then L2', 'first', 2],
    ['A: add in major 1, make L1, delete major 1, then L3', 'first', 3],
    ['B: lone L1 in major 1, delete all majors, then L2', 'all', 2],
    ['B: lone L1 in major 1, delete all majors, then L3', 'all', 3],
  ] as const)('%s', async (_name, which, level) => {
    const start = await loneL1AfterHidingMajors(caseKey, which);
    const late0 = byTitle(start, 'Late L1');
    expect(late0.level).toBe(1);
    expect(chapterOf(late0.sectionNum)).toBe('1');
    expect(late0.sectionNum.replace(/\.0$/, '')).toBe('1');
    const book = applyDemote(start, level);
    const late = byTitle(book, 'Late L1');
    expect(late.level, `${late.sectionNum} L${late.level}`).toBe(2);
    expect(late.sectionNum).toBe('1.1');
    const { html, ownToc } = expectSurfacesAgree(book, (t) => t === 'Late L1');
    expect(ownToc).toEqual(['1.1 Late L1']);
    expect(skippedLevels(html)).toEqual([]);
    const titleOf = new Map(customsOf(book).map((c) => [c.id, String(c.title)]));
    const painted = await canvasCustoms(book, new Set(titleOf.keys()));
    expect(painted.map((id) => titleOf.get(id)).filter((t) => t === 'Late L1')).toEqual(['Late L1']);
  }, 180_000);
});

describe.each(DROP_BUILDER_CASES)('confirm text matches the placed result for every cap (%s)', (caseKey) => {
  it.each([
    ['empty major 1, L3', 'empty-1'],
    ['A: L1 shown as 1, L3', 'a'],
    ['B: all majors deleted, L3', 'b'],
    ['after emptied major 2, L3', 'empty-2'],
  ] as const)('%s', async (_name, kind) => {
    const ctxMajor = kind === 'empty-2' ? 2 : 1;
    if (kind === 'empty-2') {
      const probe = await printBook(PRINT_CASES[caseKey]);
      const tpl = getOmTemplate(String((probe.ctx as { projectType?: string }).projectType || ''), probe.ctx as never);
      if (tpl.majorSectionCount < 2) return;
    }
    const start =
      kind === 'a' || kind === 'b'
        ? await loneL1AfterHidingMajors(caseKey, kind === 'a' ? 'first' : 'all')
        : await lateL1AfterEmptyMajor(caseKey, ctxMajor);
    const late = byTitle(start, 'Late L1');
    const tpl = getOmTemplate(String((start.ctx as { projectType?: string }).projectType || ''), start.ctx as never);
    const so = start.sectionOverrides || { numbers: {}, hidden: [] };
    const buckets = (start.customSections || {}) as Record<number, CustomSection[]>;
    const major = Number(Object.keys(buckets).find((k) => (buckets[Number(k)] || []).some((c) => c.id === late.id)));
    const e = changeLevelEdit(tpl.fixed, builderEditState(buckets, { numbers: so.numbers || {}, hidden: so.hidden || [] }), { major, id: late.id, level: 3 });
    if (!e || 'refused' in e) throw new Error(`cap edit refused: ${!e ? 'null' : e.refused}`);
    // empty-1 / A / B always cap at L2. After an emptied major 2 some books still have
    // an L2 above (RO presets); then the request is not capped and lands at L3.
    if (kind !== 'empty-2') expect(e.placedLevel).toBe(2);
    const text = levelChangeConfirmText(late, 3, 0, { level: e.placedLevel, num: e.placedNum });
    if (e.placedLevel !== 3) {
      expect(text).toBe(
        `Change "${late.title}" to Level 2? It can't go to Level 3 here: there's no Level 2 section above it in this chapter. It becomes ${e.placedNum}. TOC and numbering will update.`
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
