// @vitest-environment jsdom
// A template major's Delete hides the sections added under it (x.y and below) together with the major, in
// every builder and template, through the builder's one shared edit (majorDeleteEdit); Restore brings them
// back together, as they were, also after a save and reopen. An added level-1 section under the major, and
// the sections under it, stay and print as before. What should hide is read from the printed book before the
// Delete (the major heading each added section prints under), never from the edit's own plan.
import * as Restore from '@/lib/om-restore-removed';
import { describe, expect, it } from 'vitest';
import type { CustomSection } from '@/components/OmSectionInsert';
import * as Edits from '@/lib/om-builder-edits';
import { addCustomEdit, builderEditState, hideSectionsEdit, zipBuilderEdit } from '@/lib/om-builder-edits';
import { applyDraftToState, normalizeContext, type LoadedDraft } from '@/lib/om-builder-model';
import { idsForMajor } from '@/lib/om-hide-sections';
import { recordRemoved, recordRemovedUnder, restoreRemoved, restoredEdit, withRemovedAfter, withRemovedUnder } from '@/lib/om-restore-removed';
import type { SectionOverrides } from '@/lib/om-section-overrides';
import { getOmTemplate, majorBodyFieldId } from '@/lib/om-template';
import { displayDensifiedFromState } from '@/lib/om-major-headings';
import { withoutHiddenSections } from '@/lib/om-toc-paginate';
import type { PrintBook } from './fixtures/builder-print-cases';
import { DROP_BUILDER_CASES, deletedMajorsBook, printOf, tocAndBodyCustoms } from './fixtures/print-drop-cases';

type Book = { customSections: Record<number, CustomSection[]>; sectionOverrides: SectionOverrides };
const tplOf = (book: PrintBook) => {
  const ctx = book.ctx as unknown as Record<string, unknown>;
  return getOmTemplate(String(ctx.projectType || ''), ctx as never);
};
const clean = (e: Element) => (e.textContent || '').replace(/\s+/g, ' ').trim();
const so = (book: PrintBook) => (book.sectionOverrides || {}) as SectionOverrides;

/** The book with its sections replaced by an edit's outcome (and the ctx copy of the overrides, when it keeps one). */
function withSections(book: PrintBook, next: Book): PrintBook {
  const ctx = book.ctx as unknown as Record<string, unknown> & { sectionOverrides?: Record<string, unknown> };
  return {
    ...book,
    customSections: next.customSections,
    sectionOverrides: next.sectionOverrides,
    ctx: { ...ctx, ...(ctx.sectionOverrides ? { sectionOverrides: next.sectionOverrides } : {}) },
  } as unknown as PrintBook;
}

// The builder's major Delete and Restore. On a build without the shared edits these fall back to what the
// builder did before (template sections only), so the tests fail there on what the book shows.
type Shared = {
  majorDeleteEdit?: (tpl: unknown, book: Book, major: number) => Book;
  restoreSectionsBookEdit?: (tpl: unknown, book: Book, ids: string[]) => Book & { restored: string[] };
};
const shared = Edits as unknown as Shared;
function deleteMajor(book: PrintBook, m: number): PrintBook {
  const tpl = tplOf(book);
  const b = { customSections: book.customSections as Book['customSections'], sectionOverrides: so(book) };
  if (shared.majorDeleteEdit) return withSections(book, shared.majorDeleteEdit(tpl, b, m));
  return plainDelete(book, m);
}
/** A major's Delete as it was before: its template sections only, with every added section kept in the book. */
function plainDelete(book: PrintBook, m: number): PrintBook {
  const tpl = tplOf(book);
  const b = { customSections: book.customSections as Book['customSections'], sectionOverrides: so(book) };
  const st = builderEditState(b.customSections, { numbers: b.sectionOverrides.numbers, hidden: b.sectionOverrides.hidden });
  const e = hideSectionsEdit(tpl, st, idsForMajor(tpl.fixed, m));
  const layout = { fixed: tpl.fixed, customs: st.customs, numberOverrides: st.numbers, parentTitles: tpl.parentHeadings };
  const ra = recordRemoved(layout, b.sectionOverrides.hidden, e.hidden, b.sectionOverrides.removedAfter);
  const ru = recordRemovedUnder(layout, b.sectionOverrides.hidden, e.hidden, b.sectionOverrides.removedUnder);
  return withSections(book, {
    customSections: zipBuilderEdit(b.customSections, e, tpl.fixed),
    sectionOverrides: withRemovedUnder(withRemovedAfter({ ...b.sectionOverrides, hidden: e.hidden, numbers: e.numbers }, ra), ru),
  });
}
function restore(book: PrintBook, ids: string[]): PrintBook {
  const tpl = tplOf(book);
  const b = { customSections: book.customSections as Book['customSections'], sectionOverrides: so(book) };
  if (shared.restoreSectionsBookEdit) return withSections(book, shared.restoreSectionsBookEdit(tpl, b, ids));
  return plainRestore(book, ids);
}
function plainRestore(book: PrintBook, ids: string[]): PrintBook {
  const tpl = tplOf(book);
  const b = { customSections: book.customSections as Book['customSections'], sectionOverrides: so(book) };
  const s = b.sectionOverrides;
  const res = restoreRemoved({ fixed: tpl.fixed, customs: Object.values(b.customSections).flat(), numberOverrides: s.numbers || {}, parentTitles: tpl.parentHeadings }, s.hidden, ids, s.removedAfter, s.removedUnder);
  const e = restoredEdit({ numbers: s.numbers || {}, hidden: s.hidden }, res);
  return withSections(book, {
    customSections: zipBuilderEdit(b.customSections, e, tpl.fixed),
    sectionOverrides: withRemovedUnder(withRemovedAfter({ ...s, hidden: res.hidden, numbers: res.numberOverrides }, res.removedAfter), res.removedUnder),
  });
}

/** Save and reopen: the book as JSON, opened through the builder's own open path (applyDraftToState). */
function saveAndReopen(book: PrintBook): PrintBook {
  const stored = JSON.parse(JSON.stringify({ ctx: book.ctx, fields: book.fields, customSections: book.customSections, sectionOverrides: book.sectionOverrides, mediaMap: book.mediaMap, cover: book.cover, revisionRows: book.revisionRows, updatedAt: '2026-11-24T12:00:00.000Z' }));
  const noop = () => {};
  const slice = applyDraftToState(normalizeContext(stored.ctx as Record<string, unknown>)!, stored as LoadedDraft, {
    setFields: noop, setMediaMap: noop, setCustomSections: noop, setCover: noop, setRevisionRows: noop, setCtx: noop, setSectionOverrides: noop,
  });
  return withSections({ ...book, fields: slice.fields as PrintBook['fields'], mediaMap: slice.mediaMap as PrintBook['mediaMap'] }, { customSections: slice.customSections, sectionOverrides: slice.sectionOverrides });
}

/** Adds an added section after `contextNum` through the builder's own add edit. */
function add(book: PrintBook, major: number, contextNum: string, level: 2 | 3, title: string): PrintBook {
  const tpl = tplOf(book);
  const s = so(book);
  const t = Date.now();
  while (Date.now() === t) {
    /* new ids carry the clock: let it tick */
  }
  const e = addCustomEdit(tpl.fixed, builderEditState(book.customSections as Book['customSections'], { numbers: s.numbers, hidden: s.hidden }), { major, contextNum, level, title, content: `Text of ${title}` });
  if ('refused' in e) throw new Error(e.refused);
  return withSections(book, { customSections: zipBuilderEdit(book.customSections as Book['customSections'], e, tpl.fixed), sectionOverrides: { ...s, numbers: e.numbers, hidden: e.hidden } });
}

/** Each added section's printed number and the major heading over it, in print order. */
function printedPlaces(html: string) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const out: { title: string; num: string; major: string }[] = [];
  let major = '';
  for (const h of doc.querySelectorAll('h2[data-sec], h3[data-sec], h4[data-sec], h5[data-sec]')) {
    const m = /^Section (\S+) (.*)$/.exec(clean(h));
    if (!m) continue;
    if (h.tagName === 'H2') major = `${m[1]} ${m[2]}`;
    out.push({ title: m[2], num: m[1], major });
  }
  return out;
}
const tocTitles = (html: string) =>
  [...new DOMParser().parseFromString(html, 'text/html').querySelectorAll('.om-toc .toc-line')].map((e) => clean(e).slice(clean(e.querySelector('.toc-num')!).length).trim());
const standIns = (html: string) => printedPlaces(html).filter((p) => /^\S+ Section \d+$/.test(p.major) && p.title === p.major.replace(/^\S+ /, '')).map((p) => p.major);
const sections = (book: PrintBook) =>
  Object.values(book.customSections as Book['customSections']).flat().map((c) => ({ id: c.id, title: c.title, content: c.content, level: c.level, sectionNum: c.sectionNum })).sort((a, b) => a.id.localeCompare(b.id));

type Scenario = { name: string; m: number | 'last'; n: 0 | 1 | 2; nested?: boolean; lateL1?: boolean; prev?: number[] };
const SCENARIOS: Scenario[] = [
  { name: 'no added sections', m: 2, n: 0 },
  { name: 'one added section (x.y)', m: 2, n: 1 },
  { name: 'two added sections, last major', m: 'last', n: 2 },
  { name: 'nested x.y.z under an added x.y', m: 1, n: 2, nested: true },
  { name: 'mixed: x.y sections, then an added level-1 with a section under it', m: 2, n: 2, lateL1: true },
  { name: 'delete 1, then 2 with its added sections', m: 2, n: 2, prev: [1] },
];

async function scenarioBook(key: string, s: Scenario): Promise<{ book: PrintBook; m: number } | null> {
  const probe = (await deletedMajorsBook(key, { majors: [], deleted: [] })) as PrintBook;
  const real = tplOf(probe).sectionGroups.map((g) => g.major).sort((a, b) => a - b);
  const m = s.m === 'last' ? real[real.length - 1] : s.m;
  // Only majors the book shows have a bar to delete (the RO Template preset already hides 2.0 and up for its own level-1 sections).
  const shown = (x: number) => real.includes(x) && !(so(probe).hidden || []).includes(majorBodyFieldId(x));
  if (!shown(m) || (s.prev || []).some((p) => !shown(p) || p === m)) return null;
  let book = (await deletedMajorsBook(key, { majors: s.n ? [m] : [], lateL1In: s.lateL1 ? m : undefined, deleted: [] })) as PrintBook;
  const byTitle = (t: string) => Object.values(book.customSections as Book['customSections']).flat().find((c) => c.title === t);
  if (s.n === 1) {
    const B = byTitle(`Two M${m} B`)!;
    book = withSections(book, { customSections: { ...book.customSections, [m]: (book.customSections as Book['customSections'])[m].filter((c) => c.id !== B.id) }, sectionOverrides: so(book) });
  }
  if (s.nested) book = add(book, m, byTitle(`Two M${m} B`)!.sectionNum, 3, `Two M${m} B Nested`);
  if (s.lateL1) book = add(book, m, byTitle(`Two M${m} Late L1`)!.sectionNum, 2, `Two M${m} Under Late`);
  for (const p of s.prev || []) book = deleteMajor(book, p);
  return { book, m };
}

describe('a major Delete hides its added x.y sections with it; Restore brings them back (every builder, one shared edit)', () => {
  for (const key of DROP_BUILDER_CASES) {
    for (const s of SCENARIOS) {
      it(`${key}: ${s.name}`, async () => {
        const got = await scenarioBook(key, s);
        if (!got) return;
        const { book, m } = got;
        const before = printOf(book).html;
        // From print before the Delete: added sections under the template major (not under an added level-1) go with it.
        const ownTitles = new Set(((book.customSections as Book['customSections'])[m] || []).filter((c) => !c.box && !c.page).map((c) => String(c.title)));
        const l1Titles = new Set(Object.values(book.customSections as Book['customSections']).flat().filter((c) => c.level === 1).map((c) => String(c.title)));
        const places = printedPlaces(before).filter((p) => ownTitles.has(p.title));
        const underL1 = (p: { major: string }) => l1Titles.has(p.major.replace(/^\S+ /, ''));
        const goes = places.filter((p) => !underL1(p) && !l1Titles.has(p.title)).map((p) => p.title);
        const stays = places.filter((p) => underL1(p) || l1Titles.has(p.title)).map((p) => p.title);

        const deleted = deleteMajor(book, m);
        const after = printOf(deleted).html;
        const afterTitles = new Set(printedPlaces(after).map((p) => p.title));
        const afterToc = tocTitles(after);
        for (const t of goes) {
          expect(afterTitles.has(t), `${t} leaves the body`).toBe(false);
          expect(afterToc.includes(t), `${t} leaves the TOC`).toBe(false);
        }
        for (const t of stays) {
          expect(afterTitles.has(t), `${t} still prints`).toBe(true);
          expect(afterToc.includes(t), `${t} still in the TOC`).toBe(true);
        }
        // No untitled "Section n" heading that the book did not already print.
        expect(standIns(after).filter((h) => !standIns(before).includes(h))).toEqual([]);
        // Body and TOC agree for every added section still in the book.
        const left = Object.values(deleted.customSections as Book['customSections']).flat();
        const tb = tocAndBodyCustoms(after, left);
        expect(tb.body).toEqual(tb.toc);

        // Saved and reopened while deleted: it prints the same, and Restore still brings everything back as it was.
        // (Opening a book can add its stock media, so the reopened book is compared with the book reopened before the Delete.)
        const reopened = saveAndReopen(deleted);
        expect(sections(reopened)).toEqual(sections(deleted));
        expect(so(reopened).hiddenCustoms).toEqual(so(deleted).hiddenCustoms);
        // Restore puts every section back as it was. The one exception is older than this change: in the RO
        // Template preset, a plain Delete and Restore of 1.0 (every added section kept) already renumbers its
        // added sections; there the hidden sections come back exactly as that plain round trip puts them.
        const plain = plainRestore(plainDelete(book, m), [majorBodyFieldId(m)]);
        const exact = sections(plain).every((c, i) => JSON.stringify(c) === JSON.stringify(sections(book)[i]));
        if (!exact) expect(`${key} ${m}`).toMatch(/^(trt-ro-preset|wet-master-ro-preset) 1$/);
        const want = exact ? book : plain;
        const back = restore(reopened, [majorBodyFieldId(m)]);
        expect(sections(back)).toEqual(sections(want));
        expect(printOf(back).html).toBe(printOf(saveAndReopen(want)).html);
        // Restore without a reopen too.
        expect(printOf(restore(deleted, [majorBodyFieldId(m)])).html).toBe(printOf(want).html);
      }, 120_000);
    }
  }
});

describe('editing while a major is deleted', () => {
  for (const key of DROP_BUILDER_CASES) {
    it(`${key}: a section added under the level-1 that stayed keeps its place when the major comes back`, async () => {
      const s = await scenarioBook(key, { name: '', m: 2, n: 2, lateL1: true });
      if (!s) return;
      const { book, m } = s;
      const deleted = deleteMajor(book, m);
      const l1 = (deleted.customSections as Book['customSections'])[m].find((c) => c.level === 1 && !c.box);
      expect(l1, 'the added level-1 stays').toBeDefined();
      const edited = add(deleted, m, String(l1!.sectionNum), 2, 'Added While Deleted');
      const back = restore(saveAndReopen(edited), [majorBodyFieldId(m)]);
      const list = (back.customSections as Book['customSections'])[m];
      // Every section is back with its content, plus the new one; no two share a number.
      const has = new Map(sections(back).map((c) => [c.id, c]));
      for (const c of sections(book)) expect(has.get(c.id)?.content).toBe(c.content);
      expect(list.some((c) => c.title === 'Added While Deleted')).toBe(true);
      const nums = list.filter((c) => !c.box).map((c) => c.sectionNum);
      expect(new Set(nums).size).toBe(nums.length);
      expect(so(back).hiddenCustoms).toBeUndefined();
      // Print lists in the TOC what it prints in the body.
      const html = printOf(back).html;
      const tb = tocAndBodyCustoms(html, Object.values(back.customSections as Book['customSections']).flat());
      expect(tb.body).toEqual(tb.toc);
      expect(printedPlaces(html).some((p) => p.title === 'Added While Deleted')).toBe(true);
    }, 120_000);
  }
});

describe('full pages placed at anything in the deleted major hide with it and come back exactly (every builder)', () => {
  for (const key of DROP_BUILDER_CASES) {
    it(`${key}: pages after an added section (by id), after a template subsection and after the major`, async () => {
      const s = await scenarioBook(key, { name: '', m: 2, n: 2 });
      if (!s) return;
      const { m } = s;
      const tpl = tplOf(s.book);
      const added = (s.book.customSections as Book['customSections'])[m].filter((c) => !c.box);
      // A page stores the number the book shows for a template subsection.
      const shownNums = displayDensifiedFromState({ tpl, customSections: s.book.customSections as Book['customSections'], sectionOverrides: so(s.book) }).numbers;
      const subId = tpl.fixed.find(([id, , n]) => n.startsWith(m + '.') && !(so(s.book).hidden || []).includes(id))?.[0];
      const sub = subId ? (shownNums[subId] || '').trim() || tpl.fixed.find(([id]) => id === subId)![2] : undefined;
      const page = (id: string, insertAfter: string) => ({ id, sectionNum: '0', title: `Page ${id}`, level: 1, content: `PGBODY-${id}`, insertAfter, page: true }) as CustomSection;
      const pages = [page('pgadd', added[0].id), page('pgmaj', String(m)), ...(sub ? [page('pgsub', sub)] : [])];
      const cs0 = s.book.customSections as Book['customSections'];
      const book = withSections(s.book, { customSections: { ...cs0, 0: [...(cs0[0] || []), ...pages] }, sectionOverrides: so(s.book) });
      const before = printOf(book).html;
      for (const p of pages) expect(before, `${p.id} prints before`).toContain(`PGBODY-${p.id}`);
      const deleted = deleteMajor(book, m);
      const after = printOf(deleted).html;
      for (const p of pages) expect(after, `${p.id} hides with the major`).not.toContain(`PGBODY-${p.id}`);
      // Kept whole with the major (anchor and all), and through a save and reopen.
      const stashed = (so(deleted).hiddenCustoms || []).filter((h) => h.section.page);
      expect(stashed.map((h) => [h.with, h.section])).toEqual(pages.map((p) => [majorBodyFieldId(m), p]));
      const reopened = saveAndReopen(deleted);
      expect(so(reopened).hiddenCustoms).toEqual(so(deleted).hiddenCustoms);
      expect(printOf(reopened).html).not.toContain('PGBODY-');
      // The Restore entry counts them: "(with 2 added sections and N pages)".
      const o = so(reopened);
      const row = Restore.removedItemsWithAdded(Restore.removedItems(tpl.fixed, o.hidden || [], (id) => id), o).find((r) => r.id === majorBodyFieldId(m))!;
      expect([row.added, row.pages]).toEqual([2, pages.length]);
      // Restore: byte-identical to the book before the Delete (reopened the same way), with and without a reopen.
      expect(printOf(restore(reopened, [majorBodyFieldId(m)])).html).toBe(printOf(saveAndReopen(book)).html);
      const back = restore(deleted, [majorBodyFieldId(m)]);
      expect(printOf(back).html).toBe(before);
      expect((back.customSections as Book['customSections'])[0]).toEqual(book.customSections && (book.customSections as Book['customSections'])[0]);
    }, 120_000);
  }
});

describe('PS 9999997: the design review page cases (4.8 and 4.9 added, a page placed by number)', () => {
  for (const at of ['4.8', '4.9', '4.3', '4']) {
    it(`a page after ${at}: hidden with 4.0 (not at the end of the book), back in the same spot on Restore`, async () => {
      const { book: b0 } = (await scenarioBook('ps-go-by', { name: '', m: 4, n: 2 }))!;
      const pg = { id: 'zpg', sectionNum: '0', title: 'ZPG', level: 1, content: 'ZPGBODY', insertAfter: at, page: true } as CustomSection;
      const cs0 = b0.customSections as Book['customSections'];
      const book = withSections(b0, { customSections: { ...cs0, 0: [...(cs0[0] || []), pg] }, sectionOverrides: so(b0) });
      const before = printOf(book).html;
      expect(before).toContain('ZPGBODY');
      const deleted = deleteMajor(book, 4);
      expect(printOf(deleted).html).not.toContain('ZPGBODY');
      expect(printOf(restore(saveAndReopen(deleted), ['s4'])).html).toBe(printOf(saveAndReopen(book)).html);
      expect(printOf(restore(deleted, ['s4'])).html).toBe(before);
    }, 60_000);
  }
});

describe('the hidden sections keep their content, attachments and place', () => {
  it('PS 9999997: deleting 4.0 hides 4.8, 4.9 and 4.9.1 whole; their attachments leave the book with them and come back on Restore of a 4.x subsection', async () => {
    let { book } = (await scenarioBook('ps-go-by', { name: '', m: 4, n: 2, nested: true }))!;
    const own = (book.customSections as Book['customSections'])[4];
    expect(own.map((c) => c.sectionNum)).toEqual(['4.8', '4.9', '4.9.1']);
    const a = own[0];
    const pdf = { id: 'pdf-a', fileName: 'a.pdf', dataUrl: 'data:application/pdf;base64,' + 'A'.repeat(64), pageCount: 1 };
    book = { ...book, mediaMap: { ...(book.mediaMap as object), [a.id]: { images: [], tables: [], alerts: [], pdfs: [pdf], hmiPlates: [] } } } as unknown as PrintBook;
    const deleted = deleteMajor(book, 4);
    expect(Object.values(deleted.customSections as Book['customSections']).flat().some((c) => own.some((o) => o.id === c.id))).toBe(false);
    const hidden = (so(deleted) as SectionOverrides & { hiddenCustoms?: { with: string; section: CustomSection }[] }).hiddenCustoms || [];
    expect(hidden.map((h) => [h.with, h.section.title, h.section.content])).toEqual(own.map((c) => ['s4', c.title, c.content]));
    // Its media stays in the book's media map (nothing lost), but no attachment of it is published.
    expect((deleted.mediaMap as Record<string, unknown>)[a.id]).toBeDefined();
    expect(Object.keys(withoutHiddenSections(deleted.mediaMap as never, so(deleted)))).not.toContain(a.id);
    // Restoring one of 4.0's template subsections brings the major back, and its added sections with it.
    const tpl = tplOf(book);
    const sub = tpl.fixed.find(([, , num]) => num === '4.1')![0];
    const back = restore(saveAndReopen(deleted), [sub]);
    // 4.2 to 4.7 stay removed, so the added sections come back in their order, renumbered after 4.1.
    const strip = (b: PrintBook) => sections(b).map((c) => ({ ...c, sectionNum: undefined }));
    expect(strip(back)).toEqual(strip(book));
    expect((back.customSections as Book['customSections'])[4].map((c) => c.sectionNum)).toEqual(['4.2', '4.3', '4.3.1']);
    expect((so(back) as { hiddenCustoms?: unknown }).hiddenCustoms).toBeUndefined();
    expect(Object.keys(withoutHiddenSections(back.mediaMap as never, so(back)))).toContain(a.id);
  }, 60_000);
});
