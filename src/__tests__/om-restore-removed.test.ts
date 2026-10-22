// Restore removed (n): section delete, Keep Introduction only and Remove all sections hide template
// sections (sectionOverrides.hidden) and keep their text and images; a restore brings them back to
// their own place. These run the builder's own calls (reflow + record + zip for a remove, restore +
// zip for a restore, applyDraftToState on reopen) and print through buildOmDocumentHtml.
import { describe, it, expect } from 'vitest';
import type { CustomSection } from '@/components/OmSectionInsert';
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { applyDraftToState } from '@/lib/om-builder-model';
import { emptyCover, defaultRevisionRows } from '@/lib/om-front-matter';
import { buildEffectiveToc, emptySectionOverrides, normalizeSectionOverrides, type SectionOverrides } from '@/lib/om-section-overrides';
import { getOmTemplate } from '@/lib/om-template';
import { inferReservedParents, insertCustomAfter, reflowSectionNumbers, sectionRowsInOrder } from '@/lib/om-section-numbering';
import { changeCustomLevel } from '@/lib/om-change-level';
import { zipCustomSections } from '@/lib/om-custom-buckets';
import { idsExceptIntroduction, idsForAllSections, idsForMajor, mergeHidden } from '@/lib/om-hide-sections';
import { recordRemoved, recordRemovedUnder, removedItems, restoreClosure, restoreRemoved, withRemovedAfter, withRemovedUnder } from '@/lib/om-restore-removed';
import type { MediaMap } from '@/lib/om-media';

type Buckets = Record<number, CustomSection[]>;
type State = { customs: Buckets; overrides: SectionOverrides };

const PS = { documentNumber: 'MCI-PS-9999997-RRT-OMM-REV0', projectType: 'PS', docType: 'OMM', psTemplateId: 'ps-go-by' };
const TRT = { documentNumber: 'MCI-TRT-9999997-RRT-OMM-REV0', projectType: 'TRT', docType: 'OMM', wetTemplateId: 'standard' };
type Ctx = typeof PS | typeof TRT;
const tplOf = (c: Ctx) => getOmTemplate(c.projectType, c as never);
const flat = (m: Buckets) => Object.values(m).flat();
const layoutOf = (tpl: ReturnType<typeof tplOf>, st: State) => ({
  fixed: tpl.fixed,
  customs: flat(st.customs),
  numberOverrides: st.overrides.numbers || {},
  parentTitles: tpl.parentHeadings,
});

/** OmBuilder hideIds / deleteSection: reflow, record where each removed row sat, zip. */
function remove(tpl: ReturnType<typeof tplOf>, st: State, ids: string[]): State {
  const hidden = mergeHidden(st.overrides.hidden, ids);
  const flowed = reflowSectionNumbers(tpl.fixed, flat(st.customs), st.overrides.numbers || {}, hidden, tpl.parentHeadings);
  const removedAfter = recordRemoved(layoutOf(tpl, st), st.overrides.hidden, hidden, st.overrides.removedAfter);
  const removedUnder = recordRemovedUnder(layoutOf(tpl, st), st.overrides.hidden, hidden, st.overrides.removedUnder);
  const customs = zipCustomSections(st.customs, flowed.customs, { fixed: tpl.fixed, numberOverrides: flowed.numberOverrides, hiddenIds: hidden });
  return { customs, overrides: withRemovedUnder(withRemovedAfter({ ...st.overrides, hidden, numbers: flowed.numberOverrides }, removedAfter), removedUnder) };
}

/** OmBuilder restoreSections. */
function restore(tpl: ReturnType<typeof tplOf>, st: State, ids: string[], useRecord = true): State {
  const res = restoreRemoved(layoutOf(tpl, st), st.overrides.hidden, ids, useRecord ? st.overrides.removedAfter : undefined, useRecord ? st.overrides.removedUnder : undefined);
  const customs = zipCustomSections(st.customs, res.customs, { fixed: tpl.fixed, numberOverrides: res.numberOverrides, hiddenIds: res.hidden });
  return { customs, overrides: withRemovedUnder(withRemovedAfter({ ...st.overrides, hidden: res.hidden, numbers: res.numberOverrides }, res.removedAfter), res.removedUnder) };
}

function addCustom(tpl: ReturnType<typeof tplOf>, st: State, group: number, contextNum: string, level: 2 | 3, title: string): State {
  const result = insertCustomAfter({
    major: group,
    contextNum,
    level,
    title,
    content: 'Body of ' + title,
    fixed: tpl.fixed,
    customs: flat(st.customs),
    numberOverrides: st.overrides.numbers || {},
    hiddenIds: st.overrides.hidden,
  });
  const customs = zipCustomSections(st.customs, result.customs, { fixed: tpl.fixed, numberOverrides: result.numberOverrides, hiddenIds: st.overrides.hidden });
  return { customs, overrides: { ...st.overrides, numbers: result.numberOverrides } };
}

const IMG = 'data:image/png;base64,' + 'iVBORw0KGgo'.repeat(4);
function html(c: Ctx, st: State, mediaMap: MediaMap = {}) {
  const tpl = tplOf(c);
  const fields = Object.fromEntries(tpl.fixed.map(([id]) => [id, 'Body of ' + id]));
  return buildOmDocumentHtml({
    ctx: c as never,
    cover: emptyCover(),
    revisionRows: defaultRevisionRows(c as never),
    fields,
    fixed: tpl.fixed,
    customSections: st.customs as never,
    mediaMap,
    sectionOverrides: st.overrides,
  });
}
const strip = (x: string) => x.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
function headings(h: string) {
  const k = h.indexOf('<div class="om-body"');
  const body = [...h.slice(k).matchAll(/<h([234])\b[^>]*>([\s\S]*?)<\/h\1>/g)].map((m) => strip(m[2]).replace(/^Section /, ''));
  const toc = [...h.slice(0, k).matchAll(/class="toc-num"[^>]*>([^<]*)<[\s\S]*?class="toc-title"[^>]*>([\s\S]*?)<\/span>/g)].map(
    (m) => m[1].trim() + ' ' + strip(m[2])
  );
  return { body, toc };
}
/** Same numbers and customs as `a`, whatever the bookkeeping (an override equal to the template number is no change). */
function sameBook(tpl: ReturnType<typeof tplOf>, a: State, b: State) {
  const tnum = Object.fromEntries(tpl.fixed.map(([id, , n]) => [id, n]));
  const eff = (st: State) => {
    const out: Record<string, string> = {};
    tpl.fixed.forEach(([id]) => {
      if (!st.overrides.hidden.includes(id)) out[id] = (st.overrides.numbers[id] || '').trim() || tnum[id];
    });
    return out;
  };
  expect(eff(b)).toEqual(eff(a));
  const cs = (st: State) => Object.fromEntries(Object.entries(st.customs).map(([k, l]) => [k, l.map((s) => s.id + '@' + s.sectionNum)]).filter(([, l]) => l.length));
  expect(cs(b)).toEqual(cs(a));
  expect(b.overrides.hidden).toEqual(a.overrides.hidden);
}

/** A PS go-by book with custom sections among the template ones and an image in 4.2. */
function psBook(): { tpl: ReturnType<typeof tplOf>; st: State; media: MediaMap } {
  const tpl = tplOf(PS);
  let st: State = { customs: {}, overrides: emptySectionOverrides() };
  st = addCustom(tpl, st, 4, '4.2', 2, 'Custom After 4.2');
  st = addCustom(tpl, st, 4, '4.3', 3, 'Custom Under 4.3');
  st = addCustom(tpl, st, 2, '2.1', 2, 'Custom After 2.1');
  const media: MediaMap = { s4_2: { images: [{ id: 'img52', dataUrl: IMG, caption: 'Figure in 4.2' }], tables: [], alerts: [] } as never };
  return { tpl, st, media };
}
const firstSub = (tpl: ReturnType<typeof tplOf>, major: number) => tpl.fixed.find(([, lvl, n]) => lvl === 2 && n.startsWith(major + '.'))![0];

describe('Restore removed: back in place with text, images, numbers and the TOC', () => {
  it('section delete then Restore: the book prints exactly as before (position, text, image, numbering, TOC)', () => {
    const { tpl, st, media } = psBook();
    const before = html(PS, st, media);
    const del = remove(tpl, st, ['s4_2']);
    expect(del.overrides.hidden).toEqual(['s4_2']);
    expect(del.overrides.removedAfter).toBeTruthy();
    const gone = html(PS, del, media);
    expect(gone).not.toContain('Figure in 4.2');
    expect(gone).not.toContain('Body of s4_2');
    const back = restore(tpl, del, ['s4_2']);
    expect(back.overrides.hidden).toEqual([]);
    expect(back.overrides.removedAfter).toBeUndefined();
    sameBook(tpl, st, back);
    const after = html(PS, back, media);
    expect(after).toBe(before);
    expect(after).toContain('Figure in 4.2');
    expect(after).toContain('Body of s4_2');
  });

  it('the custom section that sat after the removed one stays after it; one that sat before stays before', () => {
    const { tpl, st } = psBook();
    // Custom After 4.2 sits between template 4.2 and template 4.3.
    for (const id of ['s4_2', 's4_3', 's4_4']) {
      const back = restore(tpl, remove(tpl, st, [id]), [id]);
      sameBook(tpl, st, back);
      expect(html(PS, back)).toBe(html(PS, st));
    }
  });

  it('Keep Introduction only then Restore all: same book, same print, same TOC; customs back in their buckets', () => {
    const { tpl, st, media } = psBook();
    const kept = remove(tpl, st, idsExceptIntroduction(tpl.fixed));
    expect(kept.overrides.hidden.length).toBeGreaterThan(20);
    const { body } = headings(html(PS, kept, media));
    expect(body.some((h) => /Introduction/.test(h))).toBe(true);
    const all = restore(tpl, kept, kept.overrides.hidden);
    sameBook(tpl, st, all);
    expect(all.overrides.removedAfter).toBeUndefined();
    const before = html(PS, st, media);
    expect(html(PS, all, media)).toBe(before);
    const h = headings(before);
    expect(h.body.filter((x) => !h.toc.includes(x))).toEqual([]);
    // TOC model (the builder's TOC panel) the same as before.
    const toc = (s: State) => buildEffectiveToc(tpl.officialToc, tpl.fixed, s.overrides, s.customs as never);
    expect(toc(all)).toEqual(toc(st));
  });

  it('Keep Introduction only then Restore Section 3: it comes back whole as Section 2 with its subsections', () => {
    const { tpl, st } = psBook();
    const kept = remove(tpl, st, idsExceptIntroduction(tpl.fixed));
    const sub = firstSub(tpl, 3);
    const one = restore(tpl, kept, ['s3']);
    expect(one.overrides.hidden).not.toContain('s3');
    expect(one.overrides.hidden).not.toContain(sub);
    expect(one.overrides.numbers.s3).toBe('2');
    expect(one.overrides.numbers[sub]).toBe('2.1');
    const { body, toc } = headings(html(PS, one));
    const title3 = tpl.fixed.find(([id]) => id === 's3')![3];
    expect(body).toContain('2.0 ' + title3);
    expect(body.filter((x) => !toc.includes(x))).toEqual([]);
    // Restore all after that: the book as before.
    sameBook(tpl, st, restore(tpl, one, one.overrides.hidden));
  });

  it('a subsection restored alone brings its removed section back with it (it cannot print without it)', () => {
    const { tpl, st } = psBook();
    const gone = remove(tpl, st, idsForMajor(tpl.fixed, 4));
    expect(restoreClosure(['s4_3'], gone.overrides.hidden, tpl.fixed)).toEqual(['s4', 's4_3']);
    const one = restore(tpl, gone, ['s4_3']);
    expect(one.overrides.hidden).not.toContain('s4');
    expect(one.overrides.hidden).toContain('s4_2');
    expect(one.overrides.numbers.s4).toBe('4');
    sameBook(tpl, st, restore(tpl, one, one.overrides.hidden));
  });

  it('Remove all sections then Restore all, and removals in two steps restored in either order', () => {
    const { tpl, st } = psBook();
    const none = remove(tpl, st, idsForAllSections(tpl.fixed, tpl.majorSectionCount));
    sameBook(tpl, st, restore(tpl, none, none.overrides.hidden));
    const two = remove(tpl, remove(tpl, st, ['s4_3']), idsForMajor(tpl.fixed, 4));
    const a = restore(tpl, restore(tpl, two, ['s4_3']), two.overrides.hidden);
    sameBook(tpl, st, a);
    const b = restore(tpl, restore(tpl, two, ['s4_2']), ['s4_3', 's4', ...two.overrides.hidden]);
    sameBook(tpl, st, b);
  });

  it('a restored book renumbers the same as a fresh reflow would (no stale numbers)', () => {
    const { tpl, st } = psBook();
    const back = restore(tpl, remove(tpl, st, idsExceptIntroduction(tpl.fixed)), ['s3', 's9']);
    const again = reflowSectionNumbers(tpl.fixed, flat(back.customs), back.overrides.numbers, back.overrides.hidden, tpl.parentHeadings);
    expect(again.numberOverrides).toEqual(back.overrides.numbers);
    expect(again.customs.map((s) => s.sectionNum).sort()).toEqual(flat(back.customs).map((s) => s.sectionNum).sort());
  });

  it('WET (TRT): delete, Keep Introduction only, Restore all print as before', () => {
    const tpl = tplOf(TRT);
    const st: State = { customs: {}, overrides: emptySectionOverrides() };
    const before = html(TRT, st);
    const sub = firstSub(tpl, 3);
    expect(html(TRT, restore(tpl, remove(tpl, st, [sub]), [sub]))).toBe(before);
    const kept = remove(tpl, st, idsExceptIntroduction(tpl.fixed));
    expect(html(TRT, restore(tpl, kept, kept.overrides.hidden))).toBe(before);
  });

  it('parent headings (1.3 Safety Information) leave with their last subsection and come back with the first', () => {
    const { tpl, st, media } = psBook();
    const kids = tpl.fixed.filter(([, , n]) => n.startsWith('1.3.')).map(([id]) => id);
    const gone = remove(tpl, st, kids);
    expect(gone.overrides.numbers['parent:1.3']).toBeUndefined();
    expect(gone.overrides.removedAfter?.['parent:1.3']).toBe('s1_2');
    const one = restore(tpl, gone, [kids[1]]);
    expect(one.overrides.numbers['parent:1.3']).toBe('1.3');
    expect(one.overrides.numbers[kids[1]]).toBe('1.3.1');
    expect(one.overrides.removedAfter?.['parent:1.3']).toBeUndefined();
    const all = restore(tpl, one, one.overrides.hidden);
    sameBook(tpl, st, all);
    expect(html(PS, all, media)).toBe(html(PS, st, media));
  });

  it('WET (TRT) parents without a body (4.1, 4.2): Keep Introduction only, restore 4.2.3, then Restore all', () => {
    const tpl = tplOf(TRT);
    const st: State = { customs: {}, overrides: emptySectionOverrides() };
    const kept = remove(tpl, st, idsExceptIntroduction(tpl.fixed));
    const one = restore(tpl, kept, ['s4_2_3']);
    expect(one.overrides.hidden).not.toContain('s4');
    expect(one.overrides.numbers.s4).toBe('2');
    expect(one.overrides.numbers['parent:4.2']).toBe('2.1');
    expect(one.overrides.numbers.s4_2_3).toBe('2.1.1');
    const { body, toc } = headings(html(TRT, one));
    expect(body.filter((x) => !toc.includes(x))).toEqual([]);
    expect(html(TRT, restore(tpl, one, one.overrides.hidden))).toBe(html(TRT, st));
  });

  it('books saved before the record existed (no removedAfter) restore by template order', () => {
    const tpl = tplOf(PS);
    const st: State = { customs: {}, overrides: emptySectionOverrides() };
    const kept = remove(tpl, st, idsExceptIntroduction(tpl.fixed));
    sameBook(tpl, st, restore(tpl, kept, kept.overrides.hidden, false));
    const { st: withCustoms } = psBook();
    // With customs around, a removed row goes right after the template row before it.
    for (const id of ['s4_2', 's2_1', 's4_1']) sameBook(tpl, withCustoms, restore(tpl, remove(tpl, withCustoms, [id]), [id], false));
  });
});

describe('Restore removed: list, persistence, print unchanged when nothing is restored', () => {
  it('lists every removed section with its original (master) number and its title, in template order; never a projected number', () => {
    const { tpl, st } = psBook();
    const kept = remove(tpl, st, idsExceptIntroduction(tpl.fixed));
    const title = (id: string) => tpl.fixed.find(([f]) => f === id)?.[3] || id;
    const tnum = (id: string) => tpl.fixed.find(([f]) => f === id)?.[2];
    const items = removedItems(tpl.fixed, kept.overrides.hidden, title);
    expect(items.filter((i) => !i.heading).length).toBe(kept.overrides.hidden.length);
    expect(items.filter((i) => i.heading).map((i) => i.id)).toEqual(['parent:1.3', 'parent:1.7']);
    expect(items[0]).toMatchObject({ id: 's1_1', num: '1.1', depth: 2 });
    expect(items.find((i) => i.id === 's2')).toMatchObject({ num: '2', depth: 1, title: title('s2') });
    // Restoring Section 7 alone would bring it back as 2; the list shows 7.
    expect(restore(tpl, kept, ['s7']).overrides.numbers.s7).toBe('2');
    expect(items.find((i) => i.id === 's7')?.num).toBe('7');
    items.forEach((i) => {
      if (!i.id.startsWith('parent:')) expect(i.num).toBe(tnum(i.id));
    });
    // Unique numbers, in master order (no '1.1, 1.1, 1.1.1 ...' run of projected numbers).
    expect(new Set(items.map((i) => i.num)).size).toBe(items.length);
    // A custom section before it shifted 4.3 to 4.4 on the page; the list shows its master number 4.3.
    const del = remove(tpl, st, ['s4_3']);
    expect(removedItems(tpl.fixed, del.overrides.hidden, title)).toEqual([
      { id: 's4_3', num: '4.3', title: title('s4_3'), depth: 2 },
    ]);
  });

  it('WET (TRT) Keep Introduction only: master numbers, level-1 sections at depth 1', () => {
    const tpl = tplOf(TRT);
    const st: State = { customs: {}, overrides: emptySectionOverrides() };
    const kept = remove(tpl, st, idsExceptIntroduction(tpl.fixed));
    const items = removedItems(tpl.fixed, kept.overrides.hidden, (id) => id);
    expect(new Set(items.map((i) => i.num)).size).toBe(items.length);
    expect(items.filter((i) => i.depth === 1).map((i) => i.num)).toEqual(
      tpl.fixed.filter(([id, lvl, n]) => kept.overrides.hidden.includes(id) && !n.includes('.') && lvl === 1).map(([, , n]) => n)
    );
  });

  it('Restore all then Undo: the book is deep-equal to before Restore all (sections, removedAfter, numbering) and prints the same', () => {
    for (const [c, book] of [
      [PS, psBook().st],
      [TRT, { customs: {}, overrides: emptySectionOverrides() } as State],
    ] as const) {
      const tpl = tplOf(c);
      let st: State = remove(tpl, book, [firstSub(tpl, 3)]);
      st = remove(tpl, st, idsExceptIntroduction(tpl.fixed));
      expect(st.overrides.removedAfter).toBeTruthy();
      // OmBuilder restoreSections(ids, true) keeps the state it was given as the Undo snapshot.
      const snapshot = st;
      const frozen = structuredClone(st);
      const before = html(c, st);
      const all = restore(tpl, st, st.overrides.hidden);
      expect(all.overrides.hidden).toEqual([]);
      expect(all.overrides.removedAfter).toBeUndefined();
      // Restore all did not change the snapshot; Undo sets it back as is.
      expect(snapshot).toEqual(frozen);
      const undone = snapshot;
      expect(undone.customs).toEqual(frozen.customs);
      expect(undone.overrides).toEqual(frozen.overrides);
      expect(html(c, undone)).toBe(before);
      // After Undo, restoring again works the same.
      expect(restore(tpl, undone, undone.overrides.hidden)).toEqual(all);
    }
  });

  it('the record survives save and reopen (normalize, JSON, applyDraftToState) and restore still puts sections in place', () => {
    const { tpl, st } = psBook();
    const kept = remove(tpl, st, idsExceptIntroduction(tpl.fixed));
    const saved = JSON.parse(JSON.stringify({ customSections: kept.customs, sectionOverrides: kept.overrides }));
    let overrides: SectionOverrides = emptySectionOverrides();
    let customs: Buckets = {};
    applyDraftToState({ ...PS, client: 'E2E', description: 'restore' } as never, { fields: { s1: 'x' }, ...saved, ctx: { ...PS } }, {
      setFields: () => {}, setMediaMap: () => {}, setCover: () => {}, setRevisionRows: () => {}, setCtx: () => {},
      setSectionOverrides: (v) => { overrides = v; },
      setCustomSections: (v) => { customs = v; },
    });
    expect(overrides.removedAfter).toEqual(kept.overrides.removedAfter);
    expect(overrides.removedUnder).toEqual(kept.overrides.removedUnder);
    expect(Object.values(overrides.removedUnder || {}).flat().length).toBe(3);
    expect(overrides.hidden).toEqual(kept.overrides.hidden);
    const reopened: State = { customs, overrides };
    sameBook(tpl, st, restore(tpl, reopened, reopened.overrides.hidden));
    // Restored, saved and reopened: nothing left to restore and no record kept.
    const back = restore(tpl, reopened, reopened.overrides.hidden);
    const n = normalizeSectionOverrides(JSON.parse(JSON.stringify(back.overrides)));
    expect(n.hidden).toEqual([]);
    expect('removedAfter' in n).toBe(false);
    expect('removedUnder' in n).toBe(false);
  });

  it('old books load unchanged: no removedAfter field appears; bad values are dropped', () => {
    const old = { titles: { s2: 'X' }, hidden: ['s3'], numbers: { s4: '3' }, pages: {} };
    const n = normalizeSectionOverrides(old);
    expect('removedAfter' in n).toBe(false);
    expect(n).toEqual({ ...old, omitToc: false });
    expect(normalizeSectionOverrides({ ...old, removedAfter: { s3: 's2_9', bad: 3, '': 'x' } }).removedAfter).toEqual({ s3: 's2_9' });
    expect('removedAfter' in normalizeSectionOverrides({ ...old, removedAfter: [] })).toBe(false);
    expect('removedUnder' in n).toBe(false);
    expect(normalizeSectionOverrides({ ...old, removedUnder: { s3: ['c1', 4, '', 'c1', 'c2'], s4: 'c3', s5: [], '': ['c9'] } }).removedUnder).toEqual({ s3: ['c1', 'c2'] });
    expect('removedUnder' in normalizeSectionOverrides({ ...old, removedUnder: ['c1'] })).toBe(false);
  });

  it('print is byte-identical with and without the record (it is editor-only)', () => {
    const { tpl, st, media } = psBook();
    for (const ids of [['s4_2'], idsExceptIntroduction(tpl.fixed)]) {
      const del = remove(tpl, st, ids);
      expect(del.overrides.removedAfter).toBeTruthy();
      const bare: State = { ...del, overrides: withRemovedAfter(del.overrides, undefined) };
      expect('removedAfter' in bare.overrides).toBe(false);
      expect(html(PS, del, media)).toBe(html(PS, bare, media));
    }
  });

  it('a remove does what main did to numbers, customs and hidden (only the record is new)', () => {
    const { tpl, st } = psBook();
    for (const ids of [['s4_2'], idsForMajor(tpl.fixed, 3), idsExceptIntroduction(tpl.fixed)]) {
      const hidden = mergeHidden(st.overrides.hidden, ids);
      const flowed = reflowSectionNumbers(tpl.fixed, flat(st.customs), st.overrides.numbers, hidden, tpl.parentHeadings);
      const mainCustoms = zipCustomSections(st.customs, flowed.customs, { fixed: tpl.fixed, numberOverrides: flowed.numberOverrides, hiddenIds: hidden });
      const ours = remove(tpl, st, ids);
      expect(ours.customs).toEqual(mainCustoms);
      const { removedAfter, removedUnder, ...rest } = ours.overrides;
      expect(removedAfter).toBeTruthy();
      // psBook has customs under 2.1, 4.2 and 4.3: only removes that take one of those record them.
      if (ids.length > 30) expect(Object.values(removedUnder || {}).flat().length).toBe(3);
      else expect(removedUnder).toBeUndefined();
      expect(rest).toEqual({ ...st.overrides, hidden, numbers: flowed.numberOverrides });
    }
  });

  it('restoring nothing (ids not removed) changes nothing', () => {
    const { tpl, st } = psBook();
    const del = remove(tpl, st, ['s4_2']);
    const res = restoreRemoved(layoutOf(tpl, del), del.overrides.hidden, ['s9', 'nope'], del.overrides.removedAfter);
    expect(res.restored).toEqual([]);
    expect(res.hidden).toEqual(del.overrides.hidden);
  });
});

/** Rows of the book in print order as 'number=id' (the canvas / TOC numbering). */
const view = (tpl: ReturnType<typeof tplOf>, st: State) =>
  sectionRowsInOrder(tpl.fixed, flat(st.customs), st.overrides.numbers || {}, st.overrides.hidden, tpl.parentHeadings).map((r) => `${r.num}=${r.id}`);
const cid = (st: State, title: string) => flat(st.customs).find((s) => s.title === title)!.id;
const withLevel = (tpl: ReturnType<typeof tplOf>, st: State, title: string, nextLevel: 1 | 2 | 3) => {
  const r = changeCustomLevel({ id: cid(st, title), nextLevel: nextLevel as never, major: 4, fixed: tpl.fixed, customs: flat(st.customs), numberOverrides: st.overrides.numbers, hiddenIds: st.overrides.hidden });
  if (!r || r.refused) throw new Error('level change refused');
  return { customs: zipCustomSections(st.customs, r.customs, { fixed: tpl.fixed, numberOverrides: r.numberOverrides, hiddenIds: st.overrides.hidden }), overrides: { ...st.overrides, numbers: r.numberOverrides } };
};

describe('Restore removed: customs added or changed while a section was removed (SuperGrok r1 M1-M3)', () => {
  const tpl = tplOf(PS);
  const empty = (): State => ({ customs: {}, overrides: emptySectionOverrides() });
  /** The book with the restored section put back, the custom at `num` and every template row at its template number. */
  const expected = (st: State, title: string, num: string) => {
    const v = view(tpl, st);
    expect(v).toContain(`${num}=${cid(st, title)}`);
    tpl.fixed.forEach(([id, , n]) => expect(v).toContain(`${n}=${id}`));
  };

  for (const useRecord of [true, false]) {
    const how = useRecord ? '' : ' (no record: old draft / preset)';
    it(`M1 remove Section 5, add a level-2 custom after 4.7 (4.8), restore 5: the custom stays 4.8${how}`, () => {
      let d = remove(tpl, empty(), idsForMajor(tpl.fixed, 5));
      d = addCustom(tpl, d, 4, '4.7', 2, 'New 4.8');
      expect(view(tpl, d)).toContain(`4.8=${cid(d, 'New 4.8')}`);
      const back = restore(tpl, d, ['s5'], useRecord);
      expected(back, 'New 4.8', '4.8');
      expect(back.overrides.hidden).toEqual([]);
      expect(back.overrides.removedAfter).toBeUndefined();
      expect(back.overrides.removedUnder).toBeUndefined();
    });

    it(`M1 same with a level-3 custom under 4.7 (4.7.1): it stays 4.7.1${how}`, () => {
      let d = remove(tpl, empty(), idsForMajor(tpl.fixed, 5));
      d = addCustom(tpl, d, 4, '4.7', 3, 'New 4.7.1');
      expected(restore(tpl, d, ['s5'], useRecord), 'New 4.7.1', '4.7.1');
    });

    it(`M1 delete 4.7, add a level-3 custom under 4.6 (4.6.1), restore 4.7: it stays 4.6.1${how}`, () => {
      let d = remove(tpl, empty(), ['s4_7']);
      d = addCustom(tpl, d, 4, '4.6', 3, 'New 4.6.1');
      const back = restore(tpl, d, ['s4_7'], useRecord);
      expected(back, 'New 4.6.1', '4.6.1');
      expect(view(tpl, back).filter((r) => r.startsWith('4.')).slice(-3)).toEqual([`4.6=s4_6`, `4.6.1=${cid(back, 'New 4.6.1')}`, '4.7=s4_7']);
    });
  }

  it('M1 a custom that sat under the removed section comes back under it; the one added meanwhile stays (start state back)', () => {
    let st = addCustom(tpl, empty(), 5, '5.1', 2, 'Own 5.2');
    st = addCustom(tpl, st, 5, '5.1', 3, 'Own 5.1.1');
    const start = view(tpl, st);
    let d = remove(tpl, st, idsForMajor(tpl.fixed, 5));
    expect(Object.values(d.overrides.removedUnder || {}).flat().sort()).toEqual([cid(st, 'Own 5.2'), cid(st, 'Own 5.1.1')].sort());
    expect(view(tpl, restore(tpl, d, ['s5']))).toEqual(start);
    d = addCustom(tpl, d, 4, '4.7', 2, 'New 4.8');
    const back = restore(tpl, d, ['s5']);
    expected(back, 'New 4.8', '4.8');
    expect(view(tpl, back).filter((r) => !r.endsWith(cid(back, 'New 4.8')))).toEqual(start);
    expect(back.overrides.removedUnder).toBeUndefined();
  });

  it('M1 the record names only customs that still exist; a deleted one is dropped on restore', () => {
    const st = addCustom(tpl, empty(), 5, '5.1', 2, 'Own 5.2');
    const d = remove(tpl, st, idsForMajor(tpl.fixed, 5));
    const gone: State = { customs: Object.fromEntries(Object.entries(d.customs).map(([k, l]) => [k, l.filter((c) => c.title !== 'Own 5.2')])), overrides: d.overrides };
    const back = restore(tpl, gone, ['s5']);
    expect(view(tpl, back)).toEqual(view(tpl, empty()));
    expect(back.overrides.removedUnder).toBeUndefined();
  });

  it('M2 no record (old drafts, WTP presets): only customs deeper than the restored row are skipped', () => {
    // 4.7 removed in an old draft (no record), level-2 custom 4.8 after 4.6 and a level-3 one under it.
    let d = remove(tpl, empty(), ['s4_7']);
    d = addCustom(tpl, d, 4, '4.6', 3, 'Deep 4.6.1');
    d = addCustom(tpl, d, 4, '4.6.1', 2, 'Side 4.7');
    const back = restore(tpl, d, ['s4_7'], false);
    const v = view(tpl, back).filter((r) => /^4\.(6|7|8)/.test(r));
    // 4.6.1 (deeper) stays under 4.6; the level-2 custom is not skipped, so 4.7 comes back before it.
    expect(v).toEqual(['4.6=s4_6', `4.6.1=${cid(back, 'Deep 4.6.1')}`, '4.7=s4_7', `4.8=${cid(back, 'Side 4.7')}`]);
  });

  it('M3 stale anchor: the anchor custom changed to level 1 while Section 5 was removed -> template order', () => {
    const st = addCustom(tpl, empty(), 4, '4.7', 2, 'Anchor');
    let d = remove(tpl, st, idsForMajor(tpl.fixed, 5));
    expect(d.overrides.removedAfter?.s5).toBe(cid(d, 'Anchor'));
    d = withLevel(tpl, d, 'Anchor', 1);
    const back = restore(tpl, d, ['s5']);
    const v = view(tpl, back).filter((r) => /^([5-8]|4\.7)(=|\.)/.test(r));
    expect(v).toEqual(['4.7=s4_7', '5=s5', '5.1=s5_1', '6=s6', `7=${cid(back, 'Anchor')}`, '8=s7']);
    tpl.fixed.filter(([id]) => /^s[5-6](_|$)/.test(id)).forEach(([id, , n]) => expect(view(tpl, back)).toContain(`${n}=${id}`));
  });
});

describe('Restore removed list: body-less parent headings get their own row (Designer r3)', () => {
  for (const c of [PS, TRT] as const) {
    const tpl = tplOf(c);
    const empty = (): State => ({ customs: {}, overrides: emptySectionOverrides() });
    const title = (id: string) => tpl.fixed.find(([f]) => f === id)?.[3] || tpl.parentHeadings[id.replace(/^parent:/, '')] || id;
    const list = (st: State) => removedItems(tpl.fixed, st.overrides.hidden, title);
    /** Template numbers of the rows on the page (template sections and parent headings). */
    const onPage = (st: State) =>
      new Set(
        sectionRowsInOrder(tpl.fixed, flat(st.customs), st.overrides.numbers || {}, st.overrides.hidden, tpl.parentHeadings)
          .filter((r) => r.kind !== 'custom')
          .map((r) => (r.kind === 'parent' ? r.id.slice(7) : tpl.fixed.find(([f]) => f === r.id)![2]))
      );
    const rowNums = new Set([...tpl.fixed.map(([, , n]) => n), ...inferReservedParents(tpl.fixed)]);
    const reserved = inferReservedParents(tpl.fixed);
    const kidsOf = (num: string) => tpl.fixed.filter(([, , n]) => n.startsWith(num + '.')).map(([id]) => id);
    const cases: [string, (st: State) => State][] = [
      ['Keep Introduction only', (st) => remove(tpl, st, idsExceptIntroduction(tpl.fixed))],
      ['Remove all sections', (st) => remove(tpl, st, idsForAllSections(tpl.fixed, tpl.majorSectionCount))],
      ['every subsection of each parent heading', (st) => remove(tpl, st, reserved.flatMap(kidsOf))],
      ['Section 4 then 1.3.x one by one', (st) => kidsOf('1.3').reduce((a, id) => remove(tpl, a, [id]), remove(tpl, st, idsForMajor(tpl.fixed, 4)))],
    ];

    for (const [name, run] of cases) {
      it(`${c.projectType}: ${name}: no row without the row of its parent above it (every parent off the page is listed)`, () => {
        const st = run(c === PS ? psBook().st : empty());
        const items = list(st);
        const page = onPage(st);
        items.forEach((item, i) => {
          const parts = item.num.split('.');
          for (let k = 1; k < parts.length; k += 1) {
            const anc = parts.slice(0, k).join('.');
            if (!rowNums.has(anc) || page.has(anc)) continue;
            const at = items.findIndex((x) => x.num === anc);
            expect(at, `${item.num} needs ${anc} above it`).toBeGreaterThanOrEqual(0);
            expect(at).toBeLessThan(i);
          }
        });
        // Numbers unique; heading rows are only for parents with no body and nothing of theirs on the page.
        expect(new Set(items.map((x) => x.num)).size).toBe(items.length);
        items.filter((x) => x.heading).forEach((x) => {
          expect(reserved).toContain(x.num);
          expect(x.id).toBe('parent:' + x.num);
          expect(x.title).toBe(tpl.parentHeadings[x.num]);
          expect(kidsOf(x.num).every((id) => st.overrides.hidden.includes(id))).toBe(true);
        });
        expect(items.filter((x) => !x.heading).length).toBe(new Set(st.overrides.hidden).size);
      });
    }

    it(`${c.projectType}: Keep Introduction only lists 1.3 ${c === TRT ? 'and 3.6, 4.1, 4.2, 5.10 ' : 'and 1.7 '}as heading rows at their level`, () => {
      const items = list(remove(tpl, empty(), idsExceptIntroduction(tpl.fixed)));
      const heads = items.filter((x) => x.heading).map((x) => `${x.num}|${x.depth}|${x.title}`);
      expect(heads).toEqual(reserved.map((n) => `${n}|2|${tpl.parentHeadings[n]}`));
      const nums = items.map((x) => x.num);
      expect(nums.indexOf('1.3')).toBe(nums.indexOf('1.2') + 1);
      expect(nums.indexOf('1.3.1')).toBe(nums.indexOf('1.3') + 1);
    });

    it(`${c.projectType}: a parent heading row's Restore brings back the parent and all its removed subsections`, () => {
      const start = c === PS ? psBook().st : empty();
      for (const num of reserved) {
        // Only its subsections removed: Restore on the heading row gives the start book back.
        const d = remove(tpl, start, kidsOf(num));
        expect(list(d).find((x) => x.heading)?.id).toBe('parent:' + num);
        const back = restore(tpl, d, ['parent:' + num]);
        sameBook(tpl, start, back);
        expect(html(c, back)).toBe(html(c, start));
        expect(back.overrides.removedAfter).toBeUndefined();
        // After Keep Introduction only: the heading row brings back all its subsections (and the
        // section above it), the same as restoring them all, and nothing else.
        const kept = remove(tpl, start, idsExceptIntroduction(tpl.fixed));
        const viaHead = restore(tpl, kept, ['parent:' + num]);
        expect(viaHead).toEqual(restore(tpl, kept, kidsOf(num)));
        expect(kidsOf(num).some((id) => viaHead.overrides.hidden.includes(id))).toBe(false);
        expect(onPage(viaHead).has(num)).toBe(true);
        const major = num.split('.')[0];
        const majorId = tpl.fixed.find(([, , n]) => n === major)?.[0];
        if (majorId && kept.overrides.hidden.includes(majorId)) expect(viaHead.overrides.hidden).not.toContain(majorId);
        expect(viaHead.overrides.hidden.length).toBe(kept.overrides.hidden.length - restoreClosure(kidsOf(num), kept.overrides.hidden, tpl.fixed).length);
        expect(list(viaHead).some((x) => x.id === 'parent:' + num)).toBe(false);
      }
    });

    it(`${c.projectType}: one subsection under a removed heading brings the heading back with it (as before); Restore all unchanged`, () => {
      const kept = remove(tpl, empty(), idsExceptIntroduction(tpl.fixed));
      const one = restore(tpl, kept, [kidsOf('1.3')[1]]);
      expect(onPage(one).has('1.3')).toBe(true);
      expect(list(one).some((x) => x.id === 'parent:1.3')).toBe(false);
      // Restore all passes section ids only; heading ids in the list change nothing.
      const ids = list(kept).filter((x) => !x.heading).map((x) => x.id);
      expect(restore(tpl, kept, ids)).toEqual(restore(tpl, kept, list(kept).map((x) => x.id)));
      sameBook(tpl, empty(), restore(tpl, kept, ids));
    });
  }
});
