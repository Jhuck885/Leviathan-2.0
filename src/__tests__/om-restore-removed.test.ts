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
import { insertCustomAfter, reflowSectionNumbers } from '@/lib/om-section-numbering';
import { zipCustomSections } from '@/lib/om-custom-buckets';
import { idsExceptIntroduction, idsForAllSections, idsForMajor, mergeHidden } from '@/lib/om-hide-sections';
import { recordRemoved, removedItems, restoreClosure, restoreRemoved, withRemovedAfter } from '@/lib/om-restore-removed';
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
  const customs = zipCustomSections(st.customs, flowed.customs, { fixed: tpl.fixed, numberOverrides: flowed.numberOverrides, hiddenIds: hidden });
  return { customs, overrides: withRemovedAfter({ ...st.overrides, hidden, numbers: flowed.numberOverrides }, removedAfter) };
}

/** OmBuilder restoreSections. */
function restore(tpl: ReturnType<typeof tplOf>, st: State, ids: string[], useRecord = true): State {
  const res = restoreRemoved(layoutOf(tpl, st), st.overrides.hidden, ids, useRecord ? st.overrides.removedAfter : undefined);
  const customs = zipCustomSections(st.customs, res.customs, { fixed: tpl.fixed, numberOverrides: res.numberOverrides, hiddenIds: res.hidden });
  return { customs, overrides: withRemovedAfter({ ...st.overrides, hidden: res.hidden, numbers: res.numberOverrides }, res.removedAfter) };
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
  it('lists every removed section with the number it comes back as and its title, in template order', () => {
    const { tpl, st } = psBook();
    const kept = remove(tpl, st, idsExceptIntroduction(tpl.fixed));
    const title = (id: string) => tpl.fixed.find(([f]) => f === id)?.[3] || id;
    const items = removedItems(layoutOf(tpl, kept), kept.overrides.hidden, title, kept.overrides.removedAfter);
    expect(items.length).toBe(kept.overrides.hidden.length);
    expect(items[0]).toMatchObject({ id: 's1_1', num: '1.1', depth: 2 });
    expect(items.find((i) => i.id === 's2')).toMatchObject({ num: '2', depth: 1, title: title('s2') });
    expect(items.find((i) => i.id === 's7')?.num).toBe('2');
    const del = remove(tpl, st, ['s4_3']);
    expect(removedItems(layoutOf(tpl, del), del.overrides.hidden, title, del.overrides.removedAfter)).toEqual([
      { id: 's4_3', num: '4.4', title: title('s4_3'), depth: 2 },
    ]);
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
    expect(overrides.hidden).toEqual(kept.overrides.hidden);
    const reopened: State = { customs, overrides };
    sameBook(tpl, st, restore(tpl, reopened, reopened.overrides.hidden));
    // Restored, saved and reopened: nothing left to restore and no record kept.
    const back = restore(tpl, reopened, reopened.overrides.hidden);
    const n = normalizeSectionOverrides(JSON.parse(JSON.stringify(back.overrides)));
    expect(n.hidden).toEqual([]);
    expect('removedAfter' in n).toBe(false);
  });

  it('old books load unchanged: no removedAfter field appears; bad values are dropped', () => {
    const old = { titles: { s2: 'X' }, hidden: ['s3'], numbers: { s4: '3' }, pages: {} };
    const n = normalizeSectionOverrides(old);
    expect('removedAfter' in n).toBe(false);
    expect(n).toEqual({ ...old, omitToc: false });
    expect(normalizeSectionOverrides({ ...old, removedAfter: { s3: 's2_9', bad: 3, '': 'x' } }).removedAfter).toEqual({ s3: 's2_9' });
    expect('removedAfter' in normalizeSectionOverrides({ ...old, removedAfter: [] })).toBe(false);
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
      const { removedAfter, ...rest } = ours.overrides;
      expect(removedAfter).toBeTruthy();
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
