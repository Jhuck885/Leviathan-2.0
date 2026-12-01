// @vitest-environment jsdom
// Deleting major 1.0 keeps its added sections in the book. Sections numbered before the bucket's first
// added level-1 section used to have no heading step, so the TOC listed them and the body dropped them.
// For every builder and book type: every added section the TOC lists prints in the body, in the TOC's
// order and under the TOC's number, and only the deleted template sections stop printing.
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it } from 'vitest';
import { OmBuilderCanvas } from '@/components/OmBuilderCanvas';
import { listXrefTargets } from '@/lib/om-xref';
import { getOmTemplate } from '@/lib/om-template';
import type { CustomSection } from '@/components/OmSectionInsert';
import {
  DROP_BUILDER_CASES,
  DROP_CASES,
  DROP_MAJOR,
  ZERO_DROP_CASES,
  allCustomsWithoutStep,
  customsWithoutStep,
  deleteMajor,
  deletedMajorsBook,
  dropBook,
  moveInBook,
  parsePrintHtml,
  printOf,
  tocAndBodyCustoms,
  twoMajorBook,
} from './fixtures/print-drop-cases';

const ALL_CASES = [...DROP_CASES, ...ZERO_DROP_CASES];

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
type Book = Awaited<ReturnType<typeof twoMajorBook>>;
const customsOf = (book: Book) =>
  Object.values((book.customSections || {}) as Record<number, CustomSection[]>)
    .flat()
    .filter((c) => !c.box && !c.page && !(book.sectionOverrides?.hidden || []).includes(c.id));
/** The body's major headings ("Section 1.0 ..."), in order. */
const majorHeadings = (html: string) =>
  [...parsePrintHtml(html).querySelectorAll('h2[data-sec], h3[data-sec]')]
    .map((e) => /^Section (\d+)\.0\b/.exec((e.textContent || '').replace(/\s+/g, ' ').trim())?.[1])
    .filter((n): n is string => !!n);
/** The added sections the editor canvas paints, in order (every major open). */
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

// Majors 1 and 2 both deleted, each with added sections and a later level-1 section (SG's M1), built
// through the builder's own edits; and major 2 alone deleted in a saved book whose sections were never
// refiled (S3). One heading per major, every added section printed and painted once, in TOC order.
describe.each(DROP_BUILDER_CASES)('deleting majors 1 and 2 with added sections (%s)', (caseKey) => {
  it.each([
    ['both deleted, through the edits', 'both', false],
    ['major 2 deleted, sections not refiled', 'two', true],
  ] as const)('%s', async (_name, deleted, raw) => {
    const book = await twoMajorBook(caseKey, deleted, raw);
    const customs = customsOf(book);
    expect(customs.map((c) => c.title)).toEqual(expect.arrayContaining(['Two M1 A', 'Two M2 A', 'Two M2 Late L1']));
    expect(allCustomsWithoutStep(book).map((s) => s.title)).toEqual([]);
    const { html, printedIds } = printOf(book);
    // No second untitled heading for a major another step already heads.
    const heads = majorHeadings(html);
    expect(heads.filter((n, i) => heads.indexOf(n) !== i)).toEqual([]);
    customs.forEach((c) => expect(printedIds.has(c.id), c.title).toBe(true));
    const { toc, body } = tocAndBodyCustoms(html, customs);
    expect(toc.length).toBeGreaterThan(0);
    expect(body).toEqual(toc);
    // The editor canvas paints each added section once, and the test's own sections in the TOC's order
    // (book sections can share a title with a template section, so order is checked on the test's own).
    const titleOf = new Map(customs.map((c) => [c.id, String(c.title)]));
    const painted = await canvasCustoms(book, new Set(titleOf.keys()));
    expect([...painted].sort()).toEqual([...titleOf.keys()].sort());
    const own = (l: (string | undefined)[]) => l.filter((t) => t?.startsWith('Two '));
    expect(own(painted.map((id) => titleOf.get(id)))).toEqual(own(toc.map((t) => t.slice(t.indexOf(' ') + 1))));
    expect(own(toc.map((t) => t.slice(t.indexOf(' ') + 1)))).toHaveLength(5);
  }, 180_000);
});

describe.each(DROP_BUILDER_CASES)('print after deleting 1.0 keeps every added section the TOC lists (%s)', (caseKey) => {
  it.each(ALL_CASES.map((c) => [c.name, c] as const))('%s', async (_name, c) => {
    const book = await dropBook(caseKey, c.mut);
    const customs = ((book.customSections || {})[DROP_MAJOR] || []) as CustomSection[];
    const before = printOf(book);
    const { book: deleted, hiddenIds } = deleteMajor(book);
    const after = printOf(deleted);

    // Print's own steps head every added section (the predicate the drop was measured with).
    expect(customsWithoutStep(deleted).map((s) => s.title)).toEqual([]);
    // printedIds before vs after the Delete: only the deleted template sections stop printing.
    const hidden = new Set(hiddenIds);
    const stopped = [...before.printedIds].filter((id) => !after.printedIds.has(id));
    const customIds = new Set(customs.map((s) => s.id));
    expect(stopped.filter((id) => customIds.has(id))).toEqual([]);
    // (Besides idsForMajor, the deleted major's parent intros such as s1_3 stop printing with it.)
    expect(stopped.filter((id) => !hidden.has(id) && !id.startsWith(`s${DROP_MAJOR}_`))).toEqual([]);
    // Every added section printed before still prints after.
    customs.filter((s) => before.printedIds.has(s.id)).forEach((s) => expect(after.printedIds.has(s.id), s.title).toBe(true));
    // Deleted template sections are gone from print.
    expect([...after.printedIds].filter((id) => hidden.has(id))).toEqual([]);
    // TOC and body list the same added sections, same order, same numbers.
    const { toc, body } = tocAndBodyCustoms(after.html, customs);
    expect(toc.length).toBeGreaterThan(0);
    expect(body).toEqual(toc);
  }, 180_000);
});

// Both majors deleted, then Move up / Move down across the two buckets' sections (SG's M2): print, TOC
// and the editor canvas all show the sections in the same shown-number order, one heading per major.
describe.each(DROP_BUILDER_CASES)('moving sections after deleting majors 1 and 2 (%s)', (caseKey) => {
  it.each([
    ['Move up on major 2\'s first section', 'Two M2 A', -1],
    ['Move down on major 1\'s last section', 'Two M1 B', 1],
  ] as const)('%s', async (_name, title, dir) => {
    const deleted = await twoMajorBook(caseKey, 'both');
    const own = (l: (string | undefined)[]) => l.filter((t) => t?.startsWith('Two '));
    const tocOf = (b: Book) => tocAndBodyCustoms(printOf(b).html, customsOf(b)).toc;
    const moved = moveInBook(deleted, title, dir);
    // Books whose deleted majors' sections already sit in other majors (RO Template seed) have no
    // sibling there to swap with; the move is refused and nothing changes.
    const book = moved || deleted;
    const customs = customsOf(book);
    expect(allCustomsWithoutStep(book).map((s) => s.title)).toEqual([]);
    const { html, printedIds } = printOf(book);
    const heads = majorHeadings(html);
    expect(heads.filter((n, i) => heads.indexOf(n) !== i)).toEqual([]);
    customs.forEach((c) => expect(printedIds.has(c.id), c.title).toBe(true));
    const { toc, body } = tocAndBodyCustoms(html, customs);
    expect(body).toEqual(toc);
    const tocOwn = own(toc.map((t) => t.slice(t.indexOf(' ') + 1)));
    expect(tocOwn).toHaveLength(5);
    // The move took effect in print (in most books the two buckets' sections now interleave:
    // Two M1 A, Two M2 A, Two M1 B, Two M2 B).
    if (moved) expect(toc).not.toEqual(tocOf(deleted));
    const titleOf = new Map(customs.map((c) => [c.id, String(c.title)]));
    const painted = await canvasCustoms(book, new Set(titleOf.keys()));
    expect([...painted].sort()).toEqual([...titleOf.keys()].sort());
    expect(own(painted.map((id) => titleOf.get(id)))).toEqual(tocOwn);
  }, 180_000);
});

// Deleted majors whose own added sections have no level-1 section (SG's M3): their sections are numbered
// under another major (1.3, 1.4, ...). They print, paint and list in the nav under the numbers the TOC
// shows, under one heading per major, whether the bucket never had an L1 or lost it after the Delete.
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
describe.each(DROP_BUILDER_CASES)('deleted majors without an added level-1 section (%s)', (caseKey) => {
  it.each([
    ['(a) majors 1 and 2 deleted, no added L1', { majors: [1, 2], deleted: [1, 2] }, 4],
    ['(b) majors 1 and 2 deleted, then the L1 deleted', { majors: [1, 2], lateL1In: 2, deleted: [1, 2], then: 'delete-l1' }, 4],
    ['(b) majors 1 and 2 deleted, then the L1 changed to L2', { majors: [1, 2], lateL1In: 2, deleted: [1, 2], then: 'level-2' }, 5],
    ['(b) majors 1 and 2 deleted, then the L1 changed to L3', { majors: [1, 2], lateL1In: 2, deleted: [1, 2], then: 'level-3' }, 5],
    ['(c) majors 1, 2 and 3 deleted, only major 3 has an L1', { majors: [1, 2, 3], lateL1In: 3, deleted: [1, 2, 3] }, 7],
  ] as const)('%s', async (_name, spec, count) => {
    const book = await deletedMajorsBook(caseKey, spec);
    const customs = customsOf(book);
    expect(allCustomsWithoutStep(book).map((s) => s.title)).toEqual([]);
    const { html, printedIds } = printOf(book);
    const heads = majorHeadings(html);
    expect(heads.filter((n, i) => heads.indexOf(n) !== i)).toEqual([]);
    customs.forEach((c) => expect(printedIds.has(c.id), c.title).toBe(true));
    const { toc, body } = tocAndBodyCustoms(html, customs);
    expect(body).toEqual(toc);
    const ownOf = (l: string[]) => l.filter((t) => t.slice(t.indexOf(' ') + 1).startsWith('Two '));
    const tocOwn = ownOf(toc);
    expect(tocOwn).toHaveLength(count);
    // The nav pane lists them under the same numbers, in the same order.
    // (The nav labels a major "2" where the TOC prints "2.0".)
    const major0 = (l: string[]) => l.map((t) => t.replace(/^(\d+) /, '$1.0 '));
    expect(major0(ownOf(navCustoms(book, new Set(customs.map((c) => c.id)))))).toEqual(tocOwn);
    // The editor canvas paints each added section once, the test's own in the TOC's order.
    const titleOf = new Map(customs.map((c) => [c.id, String(c.title)]));
    const painted = await canvasCustoms(book, new Set(titleOf.keys()));
    expect([...painted].sort()).toEqual([...titleOf.keys()].sort());
    expect(painted.map((id) => titleOf.get(id)).filter((t) => t?.startsWith('Two '))).toEqual(tocOwn.map((t) => t.slice(t.indexOf(' ') + 1)));
  }, 180_000);
});
