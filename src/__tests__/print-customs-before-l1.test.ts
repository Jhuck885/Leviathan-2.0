// @vitest-environment jsdom
// Deleting major 1.0 keeps its added sections in the book. Sections numbered before the bucket's first
// added level-1 section used to have no heading step, so the TOC listed them and the body dropped them.
// For every builder and book type: every added section the TOC lists prints in the body, in the TOC's
// order and under the TOC's number, and only the deleted template sections stop printing.
import { describe, expect, it } from 'vitest';
import type { CustomSection } from '@/components/OmSectionInsert';
import {
  DROP_BUILDER_CASES,
  DROP_CASES,
  DROP_MAJOR,
  ZERO_DROP_CASES,
  customsWithoutStep,
  deleteMajor,
  dropBook,
  printOf,
  tocAndBodyCustoms,
} from './fixtures/print-drop-cases';

const ALL_CASES = [...DROP_CASES, ...ZERO_DROP_CASES];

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
