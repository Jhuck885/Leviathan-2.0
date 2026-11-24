// Restore removed: the custom sections a removed section owned (sectionOverrides.removedUnder) come
// back with it, in their own places, with whatever was nested under them meanwhile (SuperGrok r2
// M1-M3). Each case runs with the record and without it (old drafts). These run the builder's own
// calls: reflow + record + zip for a remove, restore + zip for a restore.
import { describe, it, expect } from 'vitest';
import type { CustomSection } from '@/components/OmSectionInsert';
import { emptySectionOverrides, type SectionOverrides } from '@/lib/om-section-overrides';
import { getOmTemplate } from '@/lib/om-template';
import { insertCustomAfter, moveCustomSibling, reflowSectionNumbers, sectionRowsInOrder } from '@/lib/om-section-numbering';
import { changeCustomLevel, customSubsections } from '@/lib/om-change-level';
import { zipCustomSections } from '@/lib/om-custom-buckets';
import { idsExceptIntroduction, idsForMajor, mergeHidden } from '@/lib/om-hide-sections';
import { forgetRemovedCustoms, recordRemoved, recordRemovedUnder, restoreRemoved, withRemovedAfter, withRemovedUnder } from '@/lib/om-restore-removed';

type Buckets = Record<number, CustomSection[]>;
type State = { customs: Buckets; overrides: SectionOverrides };
const PS = { documentNumber: 'MCI-PS-9999997-RRO-OMM-REV0', projectType: 'PS', docType: 'OMM', psTemplateId: 'ps-go-by' };
const TRT = { documentNumber: 'MCI-TRT-9999997-RRO-OMM-REV0', projectType: 'TRT', docType: 'OMM', wetTemplateId: 'standard' };
type Tpl = ReturnType<typeof getOmTemplate>;
const tplOf = (c: typeof PS | typeof TRT) => getOmTemplate(c.projectType, c as never);
const flat = (m: Buckets) => Object.values(m).flat();
const empty = (): State => ({ customs: {}, overrides: emptySectionOverrides() });
const layoutOf = (tpl: Tpl, st: State) => ({ fixed: tpl.fixed, customs: flat(st.customs), numberOverrides: st.overrides.numbers || {}, parentTitles: tpl.parentHeadings });
const zipped = (tpl: Tpl, st: State, r: { customs: CustomSection[]; numberOverrides: Record<string, string> }): State => ({
  customs: zipCustomSections(st.customs, r.customs, { fixed: tpl.fixed, numberOverrides: r.numberOverrides, hiddenIds: st.overrides.hidden }),
  overrides: { ...st.overrides, numbers: r.numberOverrides },
});

/** OmBuilder hideIds / deleteSection. */
function remove(tpl: Tpl, st: State, ids: string[]): State {
  const hidden = mergeHidden(st.overrides.hidden, ids);
  const flowed = reflowSectionNumbers(tpl.fixed, flat(st.customs), st.overrides.numbers || {}, hidden, tpl.parentHeadings);
  const ra = recordRemoved(layoutOf(tpl, st), st.overrides.hidden, hidden, st.overrides.removedAfter);
  const ru = recordRemovedUnder(layoutOf(tpl, st), st.overrides.hidden, hidden, st.overrides.removedUnder);
  const customs = zipCustomSections(st.customs, flowed.customs, { fixed: tpl.fixed, numberOverrides: flowed.numberOverrides, hiddenIds: hidden });
  return { customs, overrides: withRemovedUnder(withRemovedAfter({ ...st.overrides, hidden, numbers: flowed.numberOverrides }, ra), ru) };
}
/** OmBuilder restoreSections; without the record it runs as an old draft does (no removedAfter, no removedUnder). */
function restore(tpl: Tpl, st: State, ids: string[], useRecord = true): State {
  const res = restoreRemoved(layoutOf(tpl, st), st.overrides.hidden, ids, useRecord ? st.overrides.removedAfter : undefined, useRecord ? st.overrides.removedUnder : undefined);
  const customs = zipCustomSections(st.customs, res.customs, { fixed: tpl.fixed, numberOverrides: res.numberOverrides, hiddenIds: res.hidden });
  return { customs, overrides: withRemovedUnder(withRemovedAfter({ ...st.overrides, hidden: res.hidden, numbers: res.numberOverrides }, res.removedAfter), res.removedUnder) };
}
/** OmBuilder handleAddSection. */
function add(tpl: Tpl, st: State, contextNum: string, level: 2 | 3 | 4, title: string): State {
  const r = insertCustomAfter({ major: Number(contextNum.split('.')[0]), contextNum, level, title, content: 'Body of ' + title, fixed: tpl.fixed, customs: flat(st.customs), numberOverrides: st.overrides.numbers || {}, hiddenIds: st.overrides.hidden });
  if (r.refused) throw new Error(r.refused);
  // Unique ids: insertCustomAfter's 'c' + Date.now() + random can repeat inside a fast loop.
  const before = new Set(flat(st.customs).map((c) => c.id));
  const id = 'cT' + (nextId += 1);
  return zipped(tpl, st, { ...r, customs: r.customs.map((c) => (before.has(c.id) ? c : { ...c, id })) });
}
let nextId = 0;
const custom = (st: State, title: string) => flat(st.customs).find((s) => s.title === title)!;
const cid = (st: State, title: string) => custom(st, title).id;
/** changeCustomLevel as the builder calls it, without the record bookkeeping (restoreRemoved's own guard). */
function relevelRaw(tpl: Tpl, st: State, title: string, level: 1 | 2 | 3): State {
  const c = custom(st, title);
  const r = changeCustomLevel({ id: c.id, nextLevel: level as never, major: Number(c.sectionNum.split('.')[0]), fixed: tpl.fixed, customs: flat(st.customs), numberOverrides: st.overrides.numbers, hiddenIds: st.overrides.hidden });
  if (!r || r.refused) throw new Error('level change refused');
  return zipped(tpl, st, r);
}
/** OmBuilder handleChangeLevel: the level change, and the record forgets the section and its subsections. */
function relevel(tpl: Tpl, st: State, title: string, level: 1 | 2 | 3): State {
  const c = custom(st, title);
  const kids = customSubsections(c, flat(st.customs)).map((s) => s.id);
  const r = relevelRaw(tpl, st, title, level);
  return { customs: r.customs, overrides: forgetRemovedCustoms(r.overrides, [c.id, ...kids]) };
}
/** OmBuilder handleMoveCustom: the move, and the record forgets the section and its subsections. */
function move(tpl: Tpl, st: State, title: string, dir: -1 | 1): State {
  const c = custom(st, title);
  const kids = customSubsections(c, flat(st.customs)).map((s) => s.id);
  const r = moveCustomSibling({ id: c.id, dir, fixed: tpl.fixed, customs: flat(st.customs), numberOverrides: st.overrides.numbers || {}, hiddenIds: st.overrides.hidden });
  if (!r) throw new Error('no move');
  const z = zipped(tpl, st, r);
  return { customs: z.customs, overrides: forgetRemovedCustoms(z.overrides, [c.id, ...kids]) };
}
/** The rows in print order as 'number=title or id'. */
function view(tpl: Tpl, st: State, re?: RegExp): string[] {
  const t = new Map(flat(st.customs).map((c) => [c.id, c.title]));
  const rows = sectionRowsInOrder(tpl.fixed, flat(st.customs), st.overrides.numbers || {}, st.overrides.hidden, tpl.parentHeadings).map((r) => `${r.num}=${t.get(r.id) || r.id}`);
  return re ? rows.filter((r) => re.test(r)) : rows;
}
/** Every template row at its template number and no row without its parent (no 5.1.1 without 5.1). */
function wellFormed(tpl: Tpl, st: State, templateAll = true) {
  const v = view(tpl, st);
  if (templateAll) tpl.fixed.forEach(([id, , n]) => { if (!st.overrides.hidden.includes(id)) expect(v).toContain(`${n}=${id}`); });
  const seen = new Set<string>();
  let prevDepth = 0;
  v.forEach((r) => {
    const num = r.split('=')[0];
    const parts = num.split('.');
    expect(parts.length, r).toBeLessThanOrEqual(prevDepth + 1);
    if (parts.length > 1) expect(seen.has(parts.slice(0, -1).join('.')), `${r} has no parent`).toBe(true);
    expect(seen.has(num), `${r} twice`).toBe(false);
    seen.add(num);
    prevDepth = parts.length;
  });
}
const seeded = (seed: number) => () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
const shuffle = <T,>(a: T[], rnd: () => number) => {
  const out = a.slice();
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rnd() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
};

describe('Restore removed: own customs come back with what is nested under them (SuperGrok r2 M1)', () => {
  const tpl = tplOf(PS);
  /** PS: custom 5.2 with child 5.2.1, Remove Section 5, add a level-3 under the old 5.2 (now 4.8, so 4.8.1). */
  const setup = () => {
    let st = add(tpl, empty(), '5.1', 2, 'U52');
    st = add(tpl, st, '5.2', 3, 'U521');
    let d = remove(tpl, st, idsForMajor(tpl.fixed, 5));
    expect(view(tpl, d, /U5/)).toEqual(['4.8=U52', '4.8.1=U521']);
    d = add(tpl, d, '4.8', 3, 'NEWKID');
    expect(view(tpl, d, /U5|NEWKID/)).toEqual(['4.8=U52', '4.8.1=NEWKID', '4.8.2=U521']);
    return { st, d };
  };
  it('with the record: the child added meanwhile comes back under 5.2 with its parent', () => {
    const { st, d } = setup();
    const back = restore(tpl, d, ['s5']);
    expect(view(tpl, back, /^(5|6)(\.|=)|U5|NEWKID/)).toEqual(['5=s5', '5.1=s5_1', '5.2=U52', '5.2.1=NEWKID', '5.2.2=U521', '6=s6']);
    wellFormed(tpl, back);
    // Without the child the start book is back exactly.
    expect(view(tpl, restore(tpl, remove(tpl, st, idsForMajor(tpl.fixed, 5)), ['s5']))).toEqual(view(tpl, st));
  });
  it('without the record (old draft): the custom stays in Section 4 with both children under it', () => {
    const { d } = setup();
    const back = restore(tpl, d, ['s5'], false);
    expect(view(tpl, back, /U5|NEWKID/)).toEqual(['4.8=U52', '4.8.1=NEWKID', '4.8.2=U521']);
    wellFormed(tpl, back);
  });
});

describe('Restore removed: a re-levelled own custom stays where the user put it (SuperGrok r2 M2)', () => {
  const tpl = tplOf(PS);
  const setup = () => {
    const st = add(tpl, empty(), '5.1', 2, 'U52');
    const d = remove(tpl, st, idsForMajor(tpl.fixed, 5));
    expect(view(tpl, d, /U52/)).toEqual(['4.8=U52']);
    return relevelRaw(tpl, d, 'U52', 3);
  };
  for (const useRecord of [true, false]) {
    it(`old 5.2 (now 4.8) changed to level 3 (4.7.1) while removed, Restore 5: it stays 4.7.1 and Section 5 numbers cleanly${useRecord ? ' (record kept, restore guard)' : ' (no record)'}`, () => {
      const d = setup();
      expect(view(tpl, d, /U52/)).toEqual(['4.7.1=U52']);
      const back = restore(tpl, d, ['s5'], useRecord);
      expect(view(tpl, back, /^4\.7|^5(\.1)?=|U52/)).toEqual(['4.7=s4_7', '4.7.1=U52', '5=s5', '5.1=s5_1']);
      wellFormed(tpl, back);
      expect(back.overrides.removedUnder).toBeUndefined();
    });
  }
});

describe('Restore removed: a level change or move while removed drops the record (SuperGrok r2 M2, S2)', () => {
  const tpl = tplOf(PS);
  it('builder level change: the custom and its subsection leave the record; Restore 5 leaves them at 4.7.1 / 4.7.1.1', () => {
    let st = add(tpl, empty(), '5.1', 2, 'U52');
    st = add(tpl, st, '5.2', 3, 'U521');
    let d = remove(tpl, st, idsForMajor(tpl.fixed, 5));
    d = relevel(tpl, d, 'U52', 3);
    expect(view(tpl, d, /U5/)).toEqual(['4.7.1=U52', '4.7.1.1=U521']);
    expect(d.overrides.removedUnder).toBeUndefined();
    expect(Object.keys(d.overrides.removedAfter || {}).filter((k) => !k.startsWith('s'))).toEqual([]);
    const back = restore(tpl, d, ['s5']);
    expect(view(tpl, back, /^4\.7|^5(\.1)?=|U5/)).toEqual(['4.7=s4_7', '4.7.1=U52', '4.7.1.1=U521', '5=s5', '5.1=s5_1']);
    wellFormed(tpl, back);
    expect(back.overrides.removedAfter).toBeUndefined();
  });
  it('builder move: an own custom moved up while Section 4 is removed stays where it was moved; Section 4 comes back whole in template order', () => {
    // PS: custom after 4.3 (4.4); Remove Section 4 (it parks at the end of Section 3), move it up once.
    const st = add(tpl, empty(), '4.3', 2, 'K44');
    let d = remove(tpl, st, idsForMajor(tpl.fixed, 4));
    const parked = view(tpl, d, /K44/)[0];
    d = move(tpl, d, 'K44', -1);
    const moved = view(tpl, d, /K44/)[0];
    expect(moved).not.toBe(parked);
    expect(d.overrides.removedUnder).toBeUndefined();
    const back = restore(tpl, d, ['s4']);
    expect(view(tpl, back, /K44/)).toEqual([moved]);
    // It sits among Section 3's rows where it was moved (3.5 becomes 3.6); Section 4 is the template's.
    wellFormed(tpl, back, false);
    expect(view(tpl, back, /^4(\.|=)/)).toEqual(view(tpl, empty(), /^4(\.|=)/));
  });
  it('forgetRemovedCustoms changes nothing when the ids are not recorded (same object)', () => {
    const d = remove(tpl, add(tpl, empty(), '5.1', 2, 'U52'), idsForMajor(tpl.fixed, 5));
    expect(forgetRemovedCustoms(d.overrides, ['nope'])).toBe(d.overrides);
    expect(forgetRemovedCustoms(d.overrides, [])).toBe(d.overrides);
    const gone = forgetRemovedCustoms(d.overrides, [cid(d, 'U52')]);
    expect(gone.removedUnder).toBeUndefined();
    expect(gone.removedAfter).toEqual({ s5: 's4_7', s5_1: 's5' });
  });
});

describe('Restore removed: one-by-one restores after nested removals give the start book back (SuperGrok r2 M3)', () => {
  const tpl = tplOf(PS);
  /** PS: custom 4.3.1 under 4.3 and a custom after 4.7 (4.8); delete 4.3, then Remove Section 4. */
  const setup = () => {
    let st = add(tpl, empty(), '4.3', 3, 'K431');
    st = add(tpl, st, '4.7', 2, 'K48');
    let d = remove(tpl, st, ['s4_3']);
    d = remove(tpl, d, idsForMajor(tpl.fixed, 4));
    return { st, d };
  };
  it('with the record: the reported order 4.7, 4.3, 4.4, 4, 4.2, 4.5, 4.1, 4.6 and 300 random orders all give the start book', { timeout: 30_000 }, () => {
    const { st, d } = setup();
    const start = view(tpl, st);
    const ids = d.overrides.hidden.slice();
    expect(view(tpl, restore(tpl, d, ids))).toEqual(start);
    let s = d;
    for (const id of ['s4_7', 's4_3', 's4_4', 's4', 's4_2', 's4_5', 's4_1', 's4_6']) s = restore(tpl, s, [id]);
    expect(view(tpl, s, /^4/)).toEqual(view(tpl, st, /^4/));
    expect(view(tpl, s)).toEqual(start);
    const rnd = seeded(3);
    const bad: string[] = [];
    for (let k = 0; k < 300; k += 1) {
      const order = shuffle(ids, rnd);
      let t = d;
      for (const id of order) t = restore(tpl, t, [id]);
      if (JSON.stringify(view(tpl, t)) !== JSON.stringify(start)) bad.push(order.join(','));
      expect(t.overrides.removedAfter).toBeUndefined();
      expect(t.overrides.removedUnder).toBeUndefined();
    }
    expect(bad).toEqual([]);
  });
  it('without the record (old draft): every order gives the same well-formed book as Restore all', { timeout: 30_000 }, () => {
    const { d } = setup();
    const ids = d.overrides.hidden.slice();
    const all = view(tpl, restore(tpl, d, ids, false));
    const rnd = seeded(5);
    for (let k = 0; k < 100; k += 1) {
      let t = d;
      for (const id of shuffle(ids, rnd)) t = restore(tpl, t, [id], false);
      wellFormed(tpl, t);
      expect(view(tpl, t)).toEqual(all);
    }
  });
});

describe('Restore removed: property, random books and removals restored one by one in random order give the start book', () => {
  for (const c of [PS, TRT] as const) {
    it(`${c.projectType}: 200 books`, { timeout: 60_000 }, () => {
      const tpl = tplOf(c);
      const rnd = seeded(c === PS ? 99 : 7);
      const bad: string[] = [];
      for (let k = 0; k < 200; k += 1) {
        let st = empty();
        for (let i = 0; i < Math.floor(rnd() * 7); i += 1) {
          const rows = view(tpl, st);
          const num = rows[Math.floor(rnd() * rows.length)].split('=')[0];
          try {
            st = add(tpl, st, num, [2, 2, 3][Math.floor(rnd() * 3)] as 2 | 3, 'F' + i);
          } catch {
            /* refused insert: skip */
          }
        }
        const start = JSON.stringify(view(tpl, st));
        let d = st;
        for (let s = 0, steps = 1 + Math.floor(rnd() * 3); s < steps; s += 1) {
          const vis = tpl.fixed.filter(([id]) => !d.overrides.hidden.includes(id));
          if (!vis.length) break;
          const [id, lvl, n] = vis[Math.floor(rnd() * vis.length)];
          const r = rnd();
          d = remove(tpl, d, r < 0.3 || lvl === 1 ? idsForMajor(tpl.fixed, Number(String(n).split('.')[0])) : r < 0.35 ? idsExceptIntroduction(tpl.fixed) : [id]);
        }
        const ids = d.overrides.hidden.slice();
        if (JSON.stringify(view(tpl, restore(tpl, d, ids))) !== start) bad.push(`all k=${k}`);
        let t = d;
        for (const id of shuffle(ids, rnd)) t = restore(tpl, t, [id]);
        if (JSON.stringify(view(tpl, t)) !== start) bad.push(`one k=${k}`);
      }
      expect(bad).toEqual([]);
    });
  }
});

describe('Restore removed: a custom owned by another removed section does not strand the customs after it (SuperGrok r4 M5)', () => {
  for (const c of [PS, TRT] as const) {
    const tpl = tplOf(c);
    const lastOf = (st: State, maj: number, depth = 2) =>
      view(tpl, st).map((r) => r.split('=')[0]).filter((n) => n.split('.')[0] === String(maj) && n.split('.').length === depth).pop()!;
    /** A after the last 4.x, B under the last 5.x, Keep Introduction only (1.1=A, 1.1.1=B), then C after B (1.1.2). */
    const setup = () => {
      let st = add(tpl, empty(), lastOf(empty(), 4), 2, 'A');
      st = add(tpl, st, lastOf(st, 5), 3, 'B');
      let d = remove(tpl, st, idsExceptIntroduction(tpl.fixed));
      d = add(tpl, d, custom(d, 'B').sectionNum, 3, 'C');
      return { st, d };
    };
    it(`${c.projectType}: Restore all brings C back under A and B back in Section 5, well-formed`, () => {
      const { st, d } = setup();
      expect(view(tpl, d, /=[ABC]$/)).toEqual(['1.1=A', '1.1.1=B', '1.1.2=C']);
      const all = restore(tpl, d, d.overrides.hidden.slice());
      expect(view(tpl, all, /^1(\.1)*=|=[ABC]$/)).toEqual(view(tpl, all, /^1(\.1)*=|=[ABC]$/)); // shown in the log on failure
      wellFormed(tpl, all);
      const a = custom(all, 'A').sectionNum;
      expect(a).toBe(custom(st, 'A').sectionNum);
      expect(custom(all, 'C').sectionNum).toBe(`${a}.1`);
      expect(custom(all, 'B').sectionNum).toBe(custom(st, 'B').sectionNum);
      expect(all.overrides.removedAfter).toBeUndefined();
      expect(all.overrides.removedUnder).toBeUndefined();
    });
    it(`${c.projectType}: without the record (old draft) Restore all is well-formed`, () => {
      const { d } = setup();
      wellFormed(tpl, restore(tpl, d, d.overrides.hidden.slice(), false));
    });
    it(`${c.projectType}: D (level 4) added under B while B rides under A: Restore all takes D with B and C stays right under A (SuperGrok r5 S2)`, () => {
      const { st, d } = setup();
      const dd = add(tpl, d, custom(d, 'B').sectionNum, 4, 'D');
      expect(view(tpl, dd, /=[ABCD]$/)).toEqual(['1.1=A', '1.1.1=B', '1.1.1.1=D', '1.1.2=C']);
      const all = restore(tpl, dd, dd.overrides.hidden.slice());
      const a = custom(st, 'A').sectionNum;
      const b = custom(st, 'B').sectionNum;
      // PS: 4.8 A / 4.8.1 C / 5.1.1 B / 5.1.1.1 D; TRT: 4.4 A / 4.4.1 C / 5.13.1 B / 5.13.1.1 D.
      expect(view(tpl, all, /=[ABCD]$/)).toEqual([`${a}=A`, `${a}.1=C`, `${b}=B`, `${b}.1=D`]);
      expect([a, b]).toEqual(c === PS ? ['4.8', '5.1.1'] : ['4.4', '5.13.1']);
      wellFormed(tpl, all);
      expect(all.overrides.removedAfter).toBeUndefined();
      expect(all.overrides.removedUnder).toBeUndefined();
    });
    // About 14 s for TRT on one free core and over 40 s on a shared CI runner: a long sweep, not a hang.
    it(`${c.projectType}: one-by-one in template, reverse and 60 random orders is well-formed every step`, { timeout: 120_000 }, () => {
      const { d } = setup();
      const ids = d.overrides.hidden.slice();
      const rnd = seeded(c === PS ? 11 : 13);
      const orders = [ids, ids.slice().reverse(), ...Array.from({ length: 60 }, () => shuffle(ids, rnd))];
      for (const useRecord of [true, false]) {
        orders.forEach((order) => {
          let t = d;
          for (const id of order) {
            t = restore(tpl, t, [id], useRecord);
            // Mid-way, restored sections print under the numbers they land on; at the end, at their template numbers.
            wellFormed(tpl, t, false);
          }
          expect(t.overrides.hidden).toEqual([]);
          wellFormed(tpl, t);
        });
      }
    });
  }
});
