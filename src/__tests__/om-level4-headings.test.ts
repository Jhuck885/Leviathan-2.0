// @vitest-environment node
// Level-4 custom sections (X.Y.Z.W): added under a level-3 section, printed as a numbered heading
// one step below level 3, listed in the TOC one indent deeper, renumbered with insert, hide and
// delete, reachable by cross-reference, and kept through save and reopen.
import { describe, expect, it } from 'vitest';
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { applyDraftToState, type LoadedDraft, type OmBuilderContext } from '@/lib/om-builder-model';
import { emptyCover } from '@/lib/om-front-matter';
import { emptySectionOverrides } from '@/lib/om-section-overrides';
import { getOmTemplate } from '@/lib/om-template';
import { reflowSectionNumbers, insertCustomAfter, compareSectionNums, deleteCustomAndResequence } from '@/lib/om-section-numbering';
import { listXrefTargets } from '@/lib/om-xref';
import { xrefToken } from '@/lib/om-rich-text';
import { zipCustomSections } from '@/lib/om-custom-buckets';
import { idsForMajor, mergeHidden } from '@/lib/om-hide-sections';
import type { CustomSection } from '@/components/OmSectionInsert';

type Ctx = Parameters<typeof buildOmDocumentHtml>[0]['ctx'];
type Tpl = ReturnType<typeof getOmTemplate>;
type St = { customs: Record<number, CustomSection[]>; hidden: string[]; numbers: Record<string, string> };

const PS = { projectType: 'PS', docType: 'OMM', psTemplateId: 'ps-go-by', documentNumber: 'MCI-PS-9999997-OMM-REV0' } as Ctx;
const WSP = { projectType: 'PS', docType: 'WSP', wspTemplateId: 'wsp-endurance', documentNumber: 'MCI-PS-9999997-WSP-REV0' } as Ctx;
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


function del(tpl: Tpl, st: St, title: string): St {
  const target = byTitle(st, title)!;
  const bucket = Number(bucketOf(st, title));
  const r = deleteCustomAndResequence({ major: bucket, idToDelete: target.id, fixed: tpl.fixed, customs: flat(st.customs), numberOverrides: st.numbers, hiddenIds: st.hidden });
  const customs = zipCustomSections(st.customs, r.customs, { fixed: tpl.fixed, numberOverrides: r.numberOverrides, hiddenIds: st.hidden });
  return { ...st, numbers: r.numberOverrides, customs };
}
function hideId(tpl: Tpl, st: St, id: string): St {
  const hidden = mergeHidden(st.hidden, [id]);
  const flowed = reflowSectionNumbers(tpl.fixed, flat(st.customs), st.numbers, hidden, tpl.parentHeadings);
  const customs = zipCustomSections(st.customs, flowed.customs, { fixed: tpl.fixed, numberOverrides: flowed.numberOverrides, hiddenIds: hidden });
  return { hidden, numbers: flowed.numberOverrides, customs };
}
const nums = (st: St) => Object.fromEntries(flat(st.customs).map((s) => [s.title, s.sectionNum]));

describe('level-4 custom sections', () => {
  it('WET: 2.2.1.1 MMF Filter Tanks under 2.2.1 prints, lists in the TOC one step deeper, and reopens', () => {
    const tpl = tplOf(WET);
    const st = add(tpl, start(WET), '2.2.1', 4, 'MMF Filter Tanks');
    const s = byTitle(st, 'MMF Filter Tanks')!;
    expect(s).toMatchObject({ sectionNum: '2.2.1.1', level: 4, insertAfter: '2.2.1' });
    expect(bucketOf(st, 'MMF Filter Tanks')).toBe('2');
    const h = html(WET, st);
    expect(h).toMatch(/<h4 id="[^"]*" data-sec="2\.2\.1\.1" class="om-sub-heading om-sub-heading-4" style="[^"]*font-size:11px;[^"]*">.*Section 2\.2\.1\.1 MMF Filter Tanks/);
    expect(h).toMatch(/<div class="toc-line l4" data-toc-sec="2\.2\.1\.1"[^>]*padding:1px 0 1px 54px;/);
    expectInOrder(WET, st);
    const back = reopen(WET, st);
    expect(byTitle(back, 'MMF Filter Tanks')).toMatchObject({ sectionNum: '2.2.1.1', level: 4 });
    expect(html(WET, back)).toBe(h);
  });

  it('renumbers with sibling inserts and deletes', () => {
    const tpl = tplOf(WET);
    let st = add(tpl, start(WET), '2.2.1', 4, 'A');
    st = add(tpl, st, '2.2.1.1', 4, 'B');
    expect(nums(st)).toEqual({ A: '2.2.1.1', B: '2.2.1.2' });
    st = add(tpl, st, '2.2.1', 4, 'C');
    expect(nums(st)).toEqual({ C: '2.2.1.1', A: '2.2.1.2', B: '2.2.1.3' });
    expectInOrder(WET, st);
    st = del(tpl, st, 'C');
    expect(nums(st)).toEqual({ A: '2.2.1.1', B: '2.2.1.2' });
    expectInOrder(WET, st);
  });

  it('moves with its parent when an earlier section is inserted, hidden or a major is hidden', () => {
    const tpl = tplOf(WET);
    let st = add(tpl, start(WET), '2.2.1', 4, 'MMF Filter Tanks');
    st = add(tpl, st, '2.1', 2, 'New 2.2');
    expect(nums(st)['MMF Filter Tanks']).toBe('2.3.1.1');
    expectInOrder(WET, st);
    st = hide(tpl, st, 1);
    expect(nums(st)['MMF Filter Tanks']).toBe('1.3.1.1');
    expectInOrder(WET, st);
  });

  it('stays under its level-3 parent when a level-3 section is inserted before the parent', () => {
    const tpl = tplOf(WET);
    let st = add(tpl, start(WET), '2.2.1', 4, 'MMF Filter Tanks');
    st = add(tpl, st, '2.2', 3, 'New first part');
    expect(nums(st)).toEqual({ 'New first part': '2.2.1', 'MMF Filter Tanks': '2.2.2.1' });
    expect(st.numbers.s2_2_1).toBe('2.2.2');
    expectInOrder(WET, st);
  });

  it('hiding its level-3 parent keeps the body and TOC in the same order', () => {
    const tpl = tplOf(WET);
    let st = add(tpl, start(WET), '2.2.1', 4, 'MMF Filter Tanks');
    st = hideId(tpl, st, 's2_2_1');
    expect(nums(st)['MMF Filter Tanks']).toBe('2.2.1.1');
    expectInOrder(WET, st);
    st = add(tpl, st, '2.2.1.1', 4, 'Second');
    expect(nums(st)).toEqual({ 'MMF Filter Tanks': '2.2.1.1', Second: '2.2.1.2' });
    expectInOrder(WET, st);
  });

  it('goes under a custom level-3 section and is deleted with it', () => {
    for (const [c, ctx] of [[WET, '2.1.10'], [PS, '1.3.6'], [CP, '3.2.1'], [WSP, '8.2']] as const) {
      const tpl = tplOf(c);
      let st = start(c);
      st = add(tpl, st, ctx, 3, 'Custom L3');
      const l3 = byTitle(st, 'Custom L3')!.sectionNum;
      st = add(tpl, st, l3, 4, 'Custom L4');
      expect(byTitle(st, 'Custom L4')?.sectionNum).toBe(l3 + '.1');
      expectInOrder(c, st);
      st = del(tpl, st, 'Custom L3');
      expect(byTitle(st, 'Custom L4')).toBeUndefined();
      expectInOrder(c, st);
    }
  });

  it('a cross-reference lists it and links with its printed number', () => {
    const tpl = tplOf(WET);
    let st = add(tpl, start(WET), '2.2.1', 4, 'MMF Filter Tanks');
    const id = byTitle(st, 'MMF Filter Tanks')!.id;
    const model = { fixed: tpl.fixed, customSections: st.customs, overrides: ov(st), parentHeadings: tpl.parentHeadings };
    expect(listXrefTargets(model).find((t) => t.id === id)).toMatchObject({ num: '2.2.1.1', level: 4, title: 'MMF Filter Tanks' });
    st = add(tpl, st, '2.1', 2, 'Ref holder');
    const holder = byTitle(st, 'Ref holder')!;
    st = { ...st, customs: Object.fromEntries(Object.entries(st.customs).map(([k, l]) => [k, l.map((s) => (s.id === holder.id ? { ...s, content: 'See ' + xrefToken(id) } : s))])) };
    const h = html(WET, st);
    const anchor = /<a class="om-xref" href="#([^"]+)"[^>]*>Section 2\.3\.1\.1<\/a>/.exec(h);
    expect(anchor).not.toBeNull();
    expect(h).toContain(`<span id="${anchor![1]}"></span>`);
  });
});
