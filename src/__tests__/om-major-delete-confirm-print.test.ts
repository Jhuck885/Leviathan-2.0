// @vitest-environment jsdom
// Every template major's Delete confirm names where its added sections go, as print really prints them:
// the untitled "Section n" stand-in, the template major they move into (a deleted major with no added
// level-1 section prints its sections under the major before it, e.g. PS 11.1 as 10.1), an added level-1
// heading, or (more than one heading) "under their own headings". The expected text is read from the printed
// body after the builder's own Delete edit (hideSectionsEdit), never from the confirm's own data.
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CustomSection } from '@/components/OmSectionInsert';
import { confirmRemoveTemplateSection } from '@/components/OmFieldBlock';
import { builderEditState, hideSectionsEdit, zipBuilderEdit } from '@/lib/om-builder-edits';
import { idsForMajor } from '@/lib/om-hide-sections';
import { majorDeleteKeeps } from '@/lib/om-major-headings';
import { getOmTemplate } from '@/lib/om-template';
import type { PrintBook } from './fixtures/builder-print-cases';
import { deletedMajorsBook, printOf } from './fixtures/print-drop-cases';

const TAIL = 'It will drop from the body and the Table of Contents. You can restore it later from the section list.';
const tplOf = (book: PrintBook) => {
  const ctx = book.ctx as unknown as Record<string, unknown>;
  return getOmTemplate(String(ctx.projectType || ''), ctx as never);
};
const clean = (e: Element) => (e.textContent || '').replace(/\s+/g, ' ').trim();

/** The book after major `m`'s Delete, as the builder applies it (hideSectionsEdit renumbers and refiles). */
function applyDelete(book: PrintBook, m: number): PrintBook {
  const tpl = tplOf(book);
  const so = book.sectionOverrides || ({} as NonNullable<PrintBook['sectionOverrides']>);
  const buckets = (book.customSections || {}) as Record<number, CustomSection[]>;
  const e = hideSectionsEdit(tpl, builderEditState(buckets, { numbers: so.numbers || {}, hidden: so.hidden || [] }), idsForMajor(tpl.fixed, m));
  const ctx = book.ctx as unknown as Record<string, unknown> & { sectionOverrides?: Record<string, unknown> };
  return {
    ...book,
    customSections: zipBuilderEdit(buckets, e, tpl.fixed),
    sectionOverrides: { ...so, numbers: e.numbers, hidden: e.hidden },
    ctx: { ...ctx, ...(ctx.sectionOverrides ? { sectionOverrides: { ...ctx.sectionOverrides, numbers: e.numbers, hidden: e.hidden } } : {}) } as PrintBook['ctx'],
  } as PrintBook;
}

/** The confirm's kept-sections sentence for major `m` of `book` (the canvas's call: majorDeleteKeeps on the state before the Delete). */
function confirmSentence(book: PrintBook, m: number): string {
  const tpl = tplOf(book);
  const keeps = majorDeleteKeeps(
    { tpl, customSections: (book.customSections || {}) as never, sectionOverrides: (book.sectionOverrides || {}) as never },
    m,
    idsForMajor(tpl.fixed, m)
  );
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
  confirmRemoveTemplateSection(`${m}.0`, 'Major', 2, keeps);
  const text = String(confirm.mock.calls[0][0]);
  confirm.mockRestore();
  return text.slice(text.indexOf(TAIL) + TAIL.length).trim();
}

/** Where print puts each of `titles` after the Delete: its printed number and the major heading over it. */
function printedPlaces(html: string, titles: string[]) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const tocNums = new Set([...doc.querySelectorAll('.om-toc .toc-line .toc-num')].map(clean));
  let major: { num: string; title: string } | null = null;
  const at = new Map<string, { num: string; major: { num: string; title: string; listed: boolean } }>();
  for (const h of doc.querySelectorAll('h2[data-sec], h3[data-sec], h4[data-sec], h5[data-sec]')) {
    const m = /^Section (\S+) (.*)$/.exec(clean(h));
    if (!m) continue;
    if (h.tagName === 'H2') major = { num: m[1], title: m[2] };
    if (titles.includes(m[2]) && major && !at.has(m[2])) at.set(m[2], { num: m[1], major: { ...major, listed: tocNums.has(major.num) } });
  }
  return at;
}

/**
 * The sentence the confirm must show, from print alone. Per printed major heading over the kept sections:
 * an added level-1 heading the TOC lists ("under a heading named"), the stand-in the TOC does not list
 * ("print under a heading named … which the Table of Contents does not list"), or a template major they move
 * into ("move into Section N"). One heading: that form for all. More: K of N for the one that isn't a listed
 * level-1, else "under their own headings".
 */
function expectedSentence(before: PrintBook, afterHtml: string, m: number, addedL1Titles: Set<string>): string {
  const kept = (((before.customSections || {}) as Record<number, CustomSection[]>)[m] || []).filter((c) => !c.box);
  const n = kept.length;
  if (!n) return '';
  const places = printedPlaces(afterHtml, kept.map((c) => String(c.title)));
  expect(places.size, 'every kept section prints').toBe(kept.filter((c) => !c.page).length);
  const groups = new Map<string, { title: string; listed: boolean; nums: string[] }>();
  for (const p of places.values()) {
    const g = groups.get(p.major.num) || { title: p.major.title, listed: p.major.listed, nums: [] };
    g.nums.push(p.num);
    groups.set(p.major.num, g);
  }
  const kind = (num: string, g: { title: string; listed: boolean }) =>
    addedL1Titles.has(g.title) && g.listed ? 'l1' : !g.listed ? 'standin' : `into:${num.replace(/\.0$/, '')}`;
  const stay = n === 1 ? 'Your 1 added section stays' : `Your ${n} added sections stay`;
  const say = (num: string, g: { title: string; listed: boolean; nums: string[] }, k: number) => {
    const kd = kind(num, g);
    const lead = (s1: string, sN: string) => (k < n ? `${k} of them ${k === 1 ? s1 : sN}` : n === 1 ? `It ${s1}` : `They ${sN}`);
    if (kd === 'l1') return `${stay} in the book under a heading named "${g.title}".`;
    if (kd === 'standin') return `${stay} in the book. ${lead('prints', 'print')} under a heading named "${g.title}", which the Table of Contents does not list.`;
    return `${stay} in the book. ${lead('moves', 'move')} into Section ${kd.slice(5)}${k === 1 ? ` as ${g.nums[0]}` : ''}.`;
  };
  const entries = [...groups.entries()];
  if (entries.length === 1) return say(entries[0][0], entries[0][1], n);
  const unlisted = entries.filter(([num, g]) => kind(num, g) !== 'l1');
  if (unlisted.length === 1) return say(unlisted[0][0], unlisted[0][1], unlisted[0][1].nums.length);
  return `${stay} in the book under their own headings.`;
}

type Scenario = { name: string; majors: number[]; prev: number[]; m: number; lateL1In?: number; one?: boolean };
const lastMajor = -1;
const SCENARIOS: Scenario[] = [
  { name: 'delete 1 only', majors: [1], prev: [], m: 1 },
  { name: 'delete 2 only', majors: [2], prev: [], m: 2 },
  { name: 'delete 3 only', majors: [3], prev: [], m: 3 },
  { name: 'delete the last major', majors: [lastMajor], prev: [], m: lastMajor },
  { name: 'delete 2 only, one added section', majors: [2], prev: [], m: 2, one: true },
  { name: 'delete the last major, one added section', majors: [lastMajor], prev: [], m: lastMajor, one: true },
  { name: 'delete 1 then 2 (no level-1)', majors: [1, 2], prev: [1], m: 2 },
  { name: 'delete 1 then 2, one added section in 2', majors: [1, 2], prev: [1], m: 2, one: true },
  { name: 'delete 2 then 3 (the major before is deleted too)', majors: [2, 3], prev: [2], m: 3 },
  { name: 'delete 3 then 2', majors: [2, 3], prev: [3], m: 2 },
  { name: 'delete 2, added sections in 1 and 2', majors: [1, 2], prev: [], m: 2 },
  { name: 'delete 1, added sections in 1 and 2', majors: [1, 2], prev: [], m: 1 },
  { name: 'delete 1 with a late level-1 in 1', majors: [1], prev: [], m: 1, lateL1In: 1 },
  { name: 'delete 2 with a late level-1 in 2', majors: [2], prev: [], m: 2, lateL1In: 2 },
  { name: 'delete 1 then 2 with a late level-1 in 2', majors: [1, 2], prev: [1], m: 2, lateL1In: 2 },
  { name: 'delete 3 with a late level-1 in 3', majors: [3], prev: [], m: 3, lateL1In: 3 },
];
const BUILDERS = ['ps-go-by', 'trt-plh-goby', 'trt-ro-preset', 'cp-vms-omm', 'fb-omm', 'eng-omm', 'wsp-ps-endurance', 'pcn-template'] as const;

/** The book before major `s.m`'s Delete (added sections under `s.majors`, `s.prev` already deleted), or null when the template has too few majors. */
async function beforeDelete(key: string, s: Scenario): Promise<{ book: PrintBook; m: number } | null> {
  const probe = tplOf((await deletedMajorsBook(key, { majors: [], deleted: [] })) as PrintBook);
  const real = probe.sectionGroups.map((g) => g.major).sort((a, b) => a - b);
  const last = real[real.length - 1];
  const fix = (x: number) => (x === lastMajor ? last : x);
  const majors = s.majors.map(fix);
  if (!majors.every((x) => real.includes(x)) || new Set(majors).size !== majors.length) return null;
  const m = fix(s.m);
  let book = (await deletedMajorsBook(key, { majors, lateL1In: s.lateL1In, deleted: s.prev })) as PrintBook;
  if (s.one) {
    const buckets = { ...((book.customSections || {}) as Record<number, CustomSection[]>) };
    buckets[m] = (buckets[m] || []).filter((c) => c.title !== `Two M${m} B`);
    book = { ...book, customSections: buckets } as PrintBook;
  }
  return { book, m };
}

afterEach(() => vi.restoreAllMocks());

describe('every major Delete confirm says where print puts the added sections (8 builders)', () => {
  for (const key of BUILDERS) {
    it(`${key}: each scenario's confirm matches the printed heading`, async () => {
      const seen: string[] = [];
      for (const s of SCENARIOS) {
        const got = await beforeDelete(key, s);
        if (!got) continue;
        const { book, m } = got;
        const after = applyDelete(book, m);
        const { html } = printOf(after);
        const l1Titles = new Set(Object.values((book.customSections || {}) as Record<number, CustomSection[]>).flat().filter((c) => c.level === 1 && !c.box).map((c) => String(c.title)));
        const want = expectedSentence(book, html, m, l1Titles);
        expect(confirmSentence(book, m), `${key} / ${s.name}`).toBe(want);
        seen.push(s.name);
      }
      expect(seen.length).toBeGreaterThanOrEqual(4);
    }, 240_000);
  }
});

describe('a deleted major with no added level-1 section: its sections move into the major before it', () => {
  it('PS (9999997 test book): deleting 11.0 with one added section says it moves into Section 10 as 10.1, and print prints it as 10.1', async () => {
    const got = (await beforeDelete('ps-go-by', { name: '', majors: [11], prev: [], m: 11, one: true }))!;
    expect(confirmSentence(got.book, 11)).toBe('Your 1 added section stays in the book. It moves into Section 10 as 10.1.');
    const places = printedPlaces(printOf(applyDelete(got.book, 11)).html, ['Two M11 A']);
    expect(places.get('Two M11 A')).toMatchObject({ num: '10.1', major: { num: '10.0', title: 'Mechanical and Electrical Drawings' } });
  }, 60_000);

  it('PS: deleting 4.0 with two added sections (4.8, 4.9) says they move into Section 3, and print prints them as 3.6 and 3.7', async () => {
    const got = (await beforeDelete('ps-go-by', { name: '', majors: [4], prev: [], m: 4 }))!;
    const nums = (got.book.customSections as Record<number, CustomSection[]>)[4].map((c) => c.sectionNum);
    expect(nums).toEqual(['4.8', '4.9']);
    expect(confirmSentence(got.book, 4)).toBe('Your 2 added sections stay in the book. They move into Section 3.');
    const places = printedPlaces(printOf(applyDelete(got.book, 4)).html, ['Two M4 A', 'Two M4 B']);
    expect([...places.values()].map((p) => `${p.num} under ${p.major.num}`)).toEqual(['3.6 under 3.0', '3.7 under 3.0']);
  }, 60_000);

  it('delete 1 then 2 with no level-1: the stand-in form, naming the "Section 1" heading that prints', async () => {
    const got = (await beforeDelete('ps-go-by', { name: '', majors: [1, 2], prev: [1], m: 2 }))!;
    const text = confirmSentence(got.book, 2);
    expect(text).toMatch(/^Your \d+ added sections stay in the book\. (They|\d+ of them) prints? under a heading named "Section 1", which the Table of Contents does not list\.$/);
  }, 60_000);
});

describe('the real canvas (one canvas for every builder) asks the same confirm', () => {
  it('PS: the 11.0 bar\u2019s \u22ef Delete says its one added section moves into Section 10 as 10.1', async () => {
    const { act, createElement, useState } = await import('react');
    const { createRoot } = await import('react-dom/client');
    const { OmBuilderCanvas } = await import('@/components/OmBuilderCanvas');
    const { emptyCover } = await import('@/lib/om-front-matter');
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    const { book } = (await beforeDelete('ps-go-by', { name: '', majors: [11], prev: [], m: 11, one: true }))!;
    const tpl = tplOf(book);
    const noop = () => {};
    function Canvas() {
      const [overrides, setOverrides] = useState(book.sectionOverrides);
      const props = {
        ctx: book.ctx, fields: { ...tpl.emptyFieldMap(), ...(book.fields as object) }, setField: noop,
        customSections: book.customSections, setCustomSections: noop,
        mediaMap: book.mediaMap, onMediaChange: noop, cover: emptyCover(), setCover: noop, revisionRows: [], setRevisionRows: noop,
        sectionOverrides: overrides, setSectionOverrides: setOverrides, setCtx: noop,
        handleDocumentNumberChange: noop, handleAddSection: noop, handleDeleteCustom: noop, handleMoveCustom: noop, canMove: () => false,
        extraMajors: [], openMajors: Object.fromEntries(Array.from({ length: 20 }, (_, i) => [i + 1, true])),
        openSubs: new Proxy({}, { get: () => true }), setOpenMajors: noop, setOpenSubs: noop,
        toggleMajor: noop, toggleSub: noop, hideIds: noop, renameSection: noop, deleteSection: noop,
        showPreview: false, previewRef: { current: null }, buildPreviewHTML: () => '', generatePreview: noop, generatePdf: noop, saveDraft: noop,
        saveBusy: false, pdfBusy: false, draftStatus: '',
      };
      return createElement(OmBuilderCanvas as never, props as never);
    }
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    await act(async () => root.render(createElement(Canvas)));
    const majorId = tpl.fixed.find(([, , n]) => n === '11')?.[0] || `major-11`;
    const bar = host.querySelector<HTMLElement>(`[data-om-major-bar][data-om-bar-for="${majorId}"]`)
      || [...host.querySelectorAll<HTMLElement>('[data-om-major-bar]')].find((b) => /SECTION 11\b/.test(b.textContent || ''))!;
    expect(bar).toBeTruthy();
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const more = [...bar.querySelectorAll('button')].find((b) => (b.getAttribute('aria-label') || '').startsWith('More actions'))!;
    await act(async () => more.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    const del = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find((b) => b.textContent === 'Delete section\u2026')!;
    await act(async () => del.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    expect(confirm).toHaveBeenCalledOnce();
    expect(String(confirm.mock.calls[0][0])).toMatch(/^Delete Section 11\.0/);
    expect(String(confirm.mock.calls[0][0]).endsWith('\n\nYour 1 added section stays in the book. It moves into Section 10 as 10.1.')).toBe(true);
    act(() => root.unmount());
    host.remove();
  }, 60_000);
});
