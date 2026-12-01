// @vitest-environment node
// Changing a custom section's level keeps its subsections and their text (one level up or down
// with it), or refuses with the subsection count; level 4 needs a level-3 context.
import { describe, expect, it } from 'vitest';
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { applyDraftToState, migrateCustoms, storedLevel, type LoadedDraft, type OmBuilderContext } from '@/lib/om-builder-model';
import { changeCustomLevel } from '@/lib/om-change-level';
import { emptyCover } from '@/lib/om-front-matter';
import { emptySectionOverrides } from '@/lib/om-section-overrides';
import { getOmTemplate } from '@/lib/om-template';
import { reflowSectionNumbers, insertCustomAfter, insertLevelRefusal, compareSectionNums } from '@/lib/om-section-numbering';
import { zipCustomSections } from '@/lib/om-custom-buckets';
import { idsForMajor, mergeHidden } from '@/lib/om-hide-sections';
import type { CustomSection } from '@/components/OmSectionInsert';

type Ctx = Parameters<typeof buildOmDocumentHtml>[0]['ctx'];
type Tpl = ReturnType<typeof getOmTemplate>;
type St = { customs: Record<number, CustomSection[]>; hidden: string[]; numbers: Record<string, string> };

const PS = { projectType: 'PS', docType: 'OMM', psTemplateId: 'ps-go-by', documentNumber: 'MCI-PS-9999997-OMM-REV0' } as Ctx;
const WET = { projectType: 'TRT', docType: 'OMM', wetTemplateId: 'plh-goby', documentNumber: 'MCI-TRT-9999997-OMM-REV0' } as Ctx;
const CP = { projectType: 'CP', docType: 'OMM', psTemplateId: 'cp-vms-omm', documentNumber: 'MCI-CP-9999997-OMM-REV0' } as Ctx;

const tplOf = (c: Ctx): Tpl =>
  getOmTemplate(c.projectType, { psTemplateId: c.psTemplateId, wetTemplateId: c.wetTemplateId, documentNumber: c.documentNumber, docType: c.docType, wspTemplateId: c.wspTemplateId } as Parameters<typeof getOmTemplate>[1]);
const flat = (m: St['customs']) => Object.values(m).flat();
const ov = (st: St) => ({ ...emptySectionOverrides(), hidden: st.hidden, numbers: st.numbers });

// As OmBuilder does: reflow, then zip into buckets with the layout.
function hide(tpl: Tpl, st: St, major: number): St {
  const hidden = mergeHidden(st.hidden, idsForMajor(tpl.fixed, major));
  const flowed = reflowSectionNumbers(tpl.fixed, flat(st.customs), st.numbers, hidden, tpl.parentHeadings);
  const customs = zipCustomSections(st.customs, flowed.customs, { fixed: tpl.fixed, numberOverrides: flowed.numberOverrides, hiddenIds: hidden });
  return { hidden, numbers: flowed.numberOverrides, customs };
}
// The template major a shown number sits under (the bucket the builder passes as major).
function templateMajorOf(tpl: Tpl, st: St, contextNum: string): number {
  const want = contextNum.split('.')[0];
  for (const [id, lvl, num] of tpl.fixed) {
    if (lvl !== 1 || st.hidden.includes(id) || !/^s\d+$/.test(id)) continue;
    if (((st.numbers[id] || '').trim() || num) === want) return parseInt(id.slice(1), 10);
  }
  return parseInt(want, 10);
}
function add(tpl: Tpl, st: St, contextNum: string, level: 1 | 2 | 3 | 4, title: string): St {
  const before = flat(st.customs);
  const r = insertCustomAfter({ major: templateMajorOf(tpl, st, contextNum), contextNum, level, title, content: 'Body', fixed: tpl.fixed, customs: before, numberOverrides: st.numbers, hiddenIds: st.hidden });
  const customs = zipCustomSections(st.customs, r.customs, { fixed: tpl.fixed, numberOverrides: r.numberOverrides, hiddenIds: st.hidden });
  return { ...st, numbers: r.numberOverrides, customs };
}
function reopen(c: Ctx, st: St): St {
  const out: { customs?: St['customs']; ov?: ReturnType<typeof ov> } = {};
  applyDraftToState(
    { ...c, client: 'E2E', description: 'insert numbering', projectNumber: '9999997', revision: '0', revisionLabel: '', docTypeName: '' } as OmBuilderContext,
    { fields: { s1_1: 'x' }, customSections: JSON.parse(JSON.stringify(st.customs)), sectionOverrides: ov(st), ctx: { ...c } } as unknown as LoadedDraft,
    {
      setFields: () => {}, setMediaMap: () => {}, setCover: () => {}, setRevisionRows: () => {}, setCtx: () => {},
      setCustomSections: (v: St['customs']) => (out.customs = v),
      setSectionOverrides: (v: ReturnType<typeof ov>) => (out.ov = v),
    } as unknown as Parameters<typeof applyDraftToState>[2]
  );
  return { customs: out.customs || {}, hidden: out.ov?.hidden || [], numbers: out.ov?.numbers || {} };
}
const start = (c: Ctx, hideMajor?: number): St => {
  const st = reopen(c, { customs: {}, hidden: [], numbers: {} });
  return hideMajor ? hide(tplOf(c), st, hideMajor) : st;
};

const strip = (x: string) => x.replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
// TOC and body numbers, limited to the numbers both print (the body omits empty sections).
function html(c: Ctx, st: St) {
  const tpl = tplOf(c);
  const fields = Object.fromEntries(tpl.fixed.map(([id]) => [id, 'Body ' + id]));
  return buildOmDocumentHtml({ ctx: c, cover: emptyCover(), revisionRows: [], fields, fixed: tpl.fixed, customSections: st.customs, mediaMap: {}, sectionOverrides: ov(st) } as Parameters<typeof buildOmDocumentHtml>[0]);
}
function orders(c: Ctx, st: St) {
  const tpl = tplOf(c);
  const fields = Object.fromEntries(tpl.fixed.map(([id]) => [id, 'Body ' + id]));
  const h = buildOmDocumentHtml({ ctx: c, cover: emptyCover(), revisionRows: [], fields, fixed: tpl.fixed, customSections: st.customs, mediaMap: {}, sectionOverrides: ov(st) } as Parameters<typeof buildOmDocumentHtml>[0]);
  const k = h.indexOf('<div class="om-body"');
  const toc = [...h.slice(0, k).matchAll(/class="toc-num"[^>]*>([^<]*)</g)].map((m) => m[1].trim());
  const body = [...h.slice(k).matchAll(/<h([234])\b[^>]*>([\s\S]*?)<\/h\1>/g)].map((m) => strip(m[2]).replace(/^Section /, '').split(' ')[0]);
  const shared = new Set(toc.filter((n) => body.includes(n)));
  const uniq = (xs: string[]) => xs.filter((x, i) => shared.has(x) && xs.indexOf(x) === i);
  return { toc: uniq(toc), body: uniq(body) };
}
function expectInOrder(c: Ctx, st: St) {
  for (const s of [st, reopen(c, st)]) {
    const o = orders(c, s);
    expect(o.body).toEqual(o.toc);
    const nums = o.body.map((n) => n.replace(/\.0$/, ''));
    expect(nums.every((x, i) => i === 0 || compareSectionNums(nums[i - 1], x) < 0)).toBe(true);
  }
}
const byTitle = (st: St, title: string) => flat(st.customs).find((s) => s.title === title);
const bucketOf = (st: St, title: string) =>
  Object.entries(st.customs).find(([, l]) => l.some((s) => s.title === title))?.[0];



function change(tpl: Tpl, st: St, title: string, level: 1 | 2 | 3 | 4): { st: St; refused?: string } {
  const t = byTitle(st, title)!;
  const r = changeCustomLevel({ id: t.id, nextLevel: level, major: Number(bucketOf(st, title)), fixed: tpl.fixed, customs: flat(st.customs), numberOverrides: st.numbers, hiddenIds: st.hidden })!;
  if (r.refused) return { st, refused: r.refused };
  const customs = zipCustomSections(st.customs, r.customs, { fixed: tpl.fixed, numberOverrides: r.numberOverrides, hiddenIds: st.hidden });
  return { st: { ...st, numbers: r.numberOverrides, customs } };
}
const shape = (st: St) => Object.fromEntries(flat(st.customs).map((s) => [s.title, [s.sectionNum, s.level, s.content]]));
const ids = (st: St) => Object.fromEntries(flat(st.customs).map((s) => [s.title, s.id]));
const with3 = (c: Ctx, ctx: string) => {
  // A custom level-3 T with level-4 parts K1 and K2 (the WET repro: 2.1.11, 2.1.11.1, 2.1.11.2).
  const tpl = tplOf(c);
  let st = add(tpl, start(c), ctx, 3, 'T');
  st = add(tpl, st, byTitle(st, 'T')!.sectionNum, 4, 'K1');
  return add(tpl, st, byTitle(st, 'K1')!.sectionNum, 4, 'K2');
};
const with2 = (c: Ctx, ctx: string, grandchild = false) => {
  // A custom level-2 P with level-3 parts C1 and C2 (and a level-4 part G1 under C2).
  const tpl = tplOf(c);
  let st = add(tpl, start(c), ctx, 2, 'P');
  st = add(tpl, st, byTitle(st, 'P')!.sectionNum, 3, 'C1');
  st = add(tpl, st, byTitle(st, 'C1')!.sectionNum, 3, 'C2');
  return grandchild ? add(tpl, st, byTitle(st, 'C2')!.sectionNum, 4, 'G1') : st;
};

describe('changing the level of a custom section with subsections', () => {
  it('WET: level-3 2.1.11 with two level-4 parts goes up to level 2 with them, then back down', () => {
    const tpl = tplOf(WET);
    const st0 = with3(WET, '2.1.10');
    expect(shape(st0)).toEqual({ T: ['2.1.11', 3, 'Body'], K1: ['2.1.11.1', 4, 'Body'], K2: ['2.1.11.2', 4, 'Body'] });
    const up = change(tpl, st0, 'T', 2);
    expect(up.refused).toBeUndefined();
    expect(shape(up.st)).toEqual({ T: ['2.2', 2, 'Body'], K1: ['2.2.1', 3, 'Body'], K2: ['2.2.2', 3, 'Body'] });
    expect(ids(up.st)).toEqual(ids(st0));
    expect(up.st.numbers.s2_2).toBe('2.3');
    expectInOrder(WET, up.st);
    const h = html(WET, up.st);
    expect(h).toMatch(/data-sec="2\.2\.1" class="om-sub-heading"[^>]*>.*Section 2\.2\.1 K1/);
    const down = change(tpl, up.st, 'T', 3);
    expect(down.refused).toBeUndefined();
    expect(shape(down.st)).toEqual(shape(st0));
    expect(ids(down.st)).toEqual(ids(st0));
    expectInOrder(WET, down.st);
  });

  it('level-3 with level-4 parts: down to level 4 or up to level 1 is refused with the count, nothing changes', () => {
    const tpl = tplOf(WET);
    const st0 = with3(WET, '2.1.10');
    for (const lvl of [4, 1] as const) {
      const r = change(tpl, st0, 'T', lvl);
      expect(r.refused).toBe(`Can't change 2.1.11 "T" to Level ${lvl}: it has 2 subsections, and ${lvl === 1 ? "a level-1 major can't take them along. Move or delete the subsections first." : "the deepest would go below Level 4. Move or delete those subsections first."}`);
      expect(shape(r.st)).toEqual(shape(st0));
    }
  });

  it('level-2 with level-3 parts goes down to level 3 under the section above, then back up', () => {
    for (const [c, ctx, want] of [[WET, '2.2', '2.2.2'], [PS, '1.3', '1.3.7'], [CP, '3.2', '3.2.2']] as const) {
      const tpl = tplOf(c);
      const st0 = with2(c, ctx);
      const p = byTitle(st0, 'P')!.sectionNum;
      const down = change(tpl, st0, 'P', 3);
      expect(down.refused).toBeUndefined();
      expect(shape(down.st)).toEqual({ P: [want, 3, 'Body'], C1: [want + '.1', 4, 'Body'], C2: [want + '.2', 4, 'Body'] });
      expect(ids(down.st)).toEqual(ids(st0));
      expectInOrder(c, down.st);
      const up = change(tpl, down.st, 'P', 2);
      expect(up.refused).toBeUndefined();
      expect(shape(up.st)).toEqual({ P: [p, 2, 'Body'], C1: [p + '.1', 3, 'Body'], C2: [p + '.2', 3, 'Body'] });
      expectInOrder(c, up.st);
    }
  });

  it('level-2 with parts: up to level 1, or down when a part would go below level 4, is refused', () => {
    const tpl = tplOf(WET);
    const st0 = with2(WET, '2.2', true);
    for (const lvl of [1, 3, 4] as const) {
      const r = change(tpl, st0, 'P', lvl);
      expect(r.refused).toBe(`Can't change ${byTitle(st0, "P")!.sectionNum} "P" to Level ${lvl}: it has 3 subsections, and ${lvl === 1 ? "a level-1 major can't take them along. Move or delete the subsections first." : "the deepest would go below Level 4. Move or delete those subsections first."}`);
      expect(shape(r.st)).toEqual(shape(st0));
    }
  });


  it('one subsection: both refuse paths use the singular form, and nothing changes', () => {
    const tpl = tplOf(WET);
    // L2 P with a single L3 child C1.
    let st0 = add(tpl, start(WET), '2.2', 2, 'P');
    st0 = add(tpl, st0, byTitle(st0, 'P')!.sectionNum, 3, 'C1');
    const toL1 = change(tpl, st0, 'P', 1);
    expect(toL1.refused).toBe(`Can't change ${byTitle(st0, 'P')!.sectionNum} "P" to Level 1: it has a subsection, and a level-1 major can't take it along. Move or delete the subsection first.`);
    expect(shape(toL1.st)).toEqual(shape(st0));
    // L3 T with a single L4 child, demote to L4 would go below 4.
    let st1 = add(tpl, start(WET), '2.1.10', 3, 'T');
    st1 = add(tpl, st1, byTitle(st1, 'T')!.sectionNum, 4, 'K1');
    const toL4 = change(tpl, st1, 'T', 4);
    expect(toL4.refused).toBe(`Can't change ${byTitle(st1, 'T')!.sectionNum} "T" to Level 4: it has a subsection, and the deepest would go below Level 4. Move or delete that subsection first.`);
    expect(shape(toL4.st)).toEqual(shape(st1));
  });

  it('a level-3 part with a level-4 part goes up to level 2 and takes it along as level 3', () => {
    const tpl = tplOf(WET);
    const st0 = with2(WET, '2.2', true);
    const r = change(tpl, st0, 'C2', 2);
    expect(r.refused).toBeUndefined();
    expect(shape(r.st)).toMatchObject({ P: ['2.3', 2, 'Body'], C1: ['2.3.1', 3, 'Body'], C2: ['2.4', 2, 'Body'], G1: ['2.4.1', 3, 'Body'] });
    expectInOrder(WET, r.st);
  });

  it('going down keeps the text in place: the middle level-3 becomes the last part of the one above', () => {
    const tpl = tplOf(WET);
    let st = add(tpl, start(WET), '2.2', 2, 'P');
    st = add(tpl, st, '2.3', 3, 'A');
    st = add(tpl, st, '2.3.1', 3, 'B');
    st = add(tpl, st, '2.3.2', 3, 'C');
    const r = change(tpl, st, 'B', 4);
    expect(shape(r.st)).toMatchObject({ A: ['2.3.1', 3, 'Body'], B: ['2.3.1.1', 4, 'Body'], C: ['2.3.2', 3, 'Body'] });
    expectInOrder(WET, r.st);
    // The first level-3 under a level-2 has no level-3 above it to go under.
    expect(change(tpl, st, 'A', 4).refused).toMatch(/no Level 3 section above it/);
  });

  it('a text box on the section or on a part moves with it', () => {
    const tpl = tplOf(WET);
    const st0 = with3(WET, '2.1.10');
    const box = { id: 'box1', sectionNum: '2.1.11.1', title: '', content: 'Box text', level: 2 as const, insertAfter: '2.1.11.1', box: true };
    const st1 = { ...st0, customs: { ...st0.customs, 2: [...st0.customs[2], box] } };
    const up = change(tpl, st1, 'T', 2).st;
    expect(flat(up.customs).find((s) => s.id === 'box1')).toMatchObject({ sectionNum: '2.2.1', insertAfter: '2.2.1', content: 'Box text' });
  });
});

describe('level 4 needs a level-3 context (custom number mode and the model)', () => {
  it('insertCustomAfter refuses level 4 after a major or a level-2 section and changes nothing', () => {
    const tpl = tplOf(WET);
    const st = start(WET);
    for (const ctx of ['3', '3.1', '2.2']) {
      const r = insertCustomAfter({ major: Number(ctx.split('.')[0]), contextNum: ctx, level: 4, title: 'X', content: 'Body', fixed: tpl.fixed, customs: flat(st.customs), numberOverrides: st.numbers, hiddenIds: st.hidden });
      expect(r.refused).toMatch(/Level 4 \(e\.g\. 2\.2\.1\.1\) goes under a level-3 section/);
      expect(r.customs).toEqual(flat(st.customs));
      expect(r.numberOverrides).toBe(st.numbers);
    }
    const ok = insertCustomAfter({ major: 2, contextNum: '2.2.1', level: 4, title: 'X', fixed: tpl.fixed, customs: [], numberOverrides: {}, hiddenIds: [] });
    expect(ok.refused).toBeUndefined();
    expect(ok.newSectionNum).toBe('2.2.1.1');
    expect(insertLevelRefusal(5, '2.2.1')).toMatch(/not a section level/);
  });
});

describe('legacy entries: level from the number depth', () => {
  it('a stored level outside 1-4 takes the depth of its number, 2 to 4', () => {
    expect(storedLevel(5, '2.2.1.1')).toBe(4);
    expect(storedLevel(5, '2.2.1.1.1')).toBe(4);
    expect(storedLevel(undefined, '2.2.1')).toBe(3);
    expect(storedLevel(undefined, '2.4')).toBe(2);
    expect(storedLevel(0, '7')).toBe(2);
    expect(storedLevel(1, '7')).toBe(1);
    expect(storedLevel(3, '2.2')).toBe(3);
    const m = migrateCustoms({ 2: [{ id: 'a', sectionNum: '2.2.1.1', title: 'Deep', content: '', level: 5 }] });
    expect(m[2][0]).toMatchObject({ level: 4, sectionNum: '2.2.1.1' });
  });
});
