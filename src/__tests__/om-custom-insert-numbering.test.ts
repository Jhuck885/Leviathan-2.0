// @vitest-environment node
// insertCustomAfter numbers a new custom in shown numbers (sectionOverrides.numbers), not in
// template numbers, and a custom major's own sections are filed with it. Each case checks that
// the TOC and the body print the same numbers in number order, live and after reopen.
import { describe, expect, it } from 'vitest';
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { applyDraftToState, type LoadedDraft, type OmBuilderContext } from '@/lib/om-builder-model';
import { emptyCover } from '@/lib/om-front-matter';
import { emptySectionOverrides } from '@/lib/om-section-overrides';
import { getOmTemplate } from '@/lib/om-template';
import { reflowSectionNumbers, insertCustomAfter, compareSectionNums } from '@/lib/om-section-numbering';
import { zipCustomSections } from '@/lib/om-custom-buckets';
import { canvasStepsFromState } from '@/lib/om-major-headings';
import { idsForMajor, mergeHidden } from '@/lib/om-hide-sections';
import type { CustomSection } from '@/components/OmSectionInsert';

type Ctx = Parameters<typeof buildOmDocumentHtml>[0]['ctx'];
type Tpl = ReturnType<typeof getOmTemplate>;
type St = { customs: Record<number, CustomSection[]>; hidden: string[]; numbers: Record<string, string> };

const PS = { projectType: 'PS', docType: 'OMM', psTemplateId: 'ps-go-by', documentNumber: 'MCI-PS-9999997-OMM-REV0' } as Ctx;
const WSP = { projectType: 'PS', docType: 'WSP', wspTemplateId: 'wsp-endurance', documentNumber: 'MCI-PS-9999997-WSP-REV0' } as Ctx;
const TRT = { projectType: 'TRT', docType: 'OMM', wetTemplateId: 'plh-goby', documentNumber: 'MCI-TRT-9999997-OMM-REV0' } as Ctx;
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
// Resolve against display-densified numbers so WSP gaps match print/TOC (load stays pure).
function templateMajorOf(tpl: Tpl, st: St, contextNum: string): number {
  const want = contextNum.split('.')[0];
  const numbers = reflowSectionNumbers(tpl.fixed, flat(st.customs), st.numbers, st.hidden, tpl.parentHeadings).numberOverrides;
  for (const [id, lvl, num] of tpl.fixed) {
    if (lvl !== 1 || st.hidden.includes(id) || !/^s\d+$/.test(id)) continue;
    if (((numbers[id] || '').trim() || num) === want) return parseInt(id.slice(1), 10);
  }
  return parseInt(want, 10);
}
function add(tpl: Tpl, st: St, contextNum: string, level: 1 | 2 | 3, title: string): St {
  const before = flat(st.customs);
  const r = insertCustomAfter({ major: templateMajorOf(tpl, st, contextNum), contextNum, level, title, content: 'Text of ' + title, fixed: tpl.fixed, customs: before, numberOverrides: st.numbers, hiddenIds: st.hidden });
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

describe('insertCustomAfter numbers in shown numbers', () => {
  it('(a) PS go-by, 1.0 hidden: a level-2 custom after shown 2.2 is saved as 2.3 under major 3', () => {
    const tpl = tplOf(PS);
    const st = add(tpl, start(PS, 1), '2.2', 2, 'Custom A');
    expect(byTitle(st, 'Custom A')?.sectionNum).toBe('2.3');
    expect(bucketOf(st, 'Custom A')).toBe('3');
    // Shown major 2's own subsections stay 2.x.
    tpl.fixed.filter(([id]) => id.startsWith('s3_')).forEach(([id]) => expect(String(st.numbers[id])).toMatch(/^2\./));
    expectInOrder(PS, st);
  });

  it('(b) WSP Endurance: a level-1 custom major plus a child, then a major hidden, prints the major before its child', () => {
    const tpl = tplOf(WSP);
    const s1 = add(tpl, start(WSP), '12', 1, 'Custom major');
    const s2 = add(tpl, s1, String(byTitle(s1, 'Custom major')?.sectionNum), 2, 'Child');
    expect(bucketOf(s2, 'Child')).toBe(bucketOf(s2, 'Custom major'));
    expectInOrder(WSP, s2);
    const s3 = hide(tpl, s2, 3);
    expect(bucketOf(s3, 'Child')).toBe(bucketOf(s3, 'Custom major'));
    expectInOrder(WSP, s3);
  });

  it('(c) WSP Endurance: a level-2 custom, then a major hidden, keeps the 8.0 heading ahead of 8.x', () => {
    const tpl = tplOf(WSP);
    const s1 = add(tpl, start(WSP), '8.2', 2, 'Custom C');
    expect(byTitle(s1, 'Custom C')?.sectionNum).toBe('8.3');
    expectInOrder(WSP, s1);
    expectInOrder(WSP, hide(tpl, s1, 3));
  });

  it("a level-2 custom under a renumbered major leaves other majors' level-3 sections alone", () => {
    for (const [c, ctx] of [[TRT, '2.1'], [CP, '1.1']] as const) {
      const tpl = tplOf(c);
      const h = start(c, 1);
      const st = add(tpl, h, ctx, 2, 'Custom D');
      const others = (s: St) =>
        tpl.fixed
          .filter(([id, l]) => l === 3 && !s.hidden.includes(id) && !String(s.numbers[id] || '').startsWith(ctx.split('.')[0] + '.'))
          .map(([id]) => id + '=' + s.numbers[id]);
      expect(others(st)).toEqual(others(h));
      expectInOrder(c, st);
    }
  });

  it('TRT plh-goby, 1.0 hidden: a level-2 custom under shown 3 leaves the shown-2 parent headings alone', () => {
    // plh-goby has parent headings with no field of their own (3.6, 4.1, 4.2). With 1.0 hidden,
    // template 3.6 shows as 2.6, so its template number must not make it a sibling under shown 3.
    const tpl = tplOf(TRT);
    const h = start(TRT, 1);
    for (const ctx of ['3.1', '3.2']) {
      const st = add(tpl, h, ctx, 2, 'Custom E');
      const slots = (s: St) => Object.entries(s.numbers).filter(([id]) => /^(s3_|parent:3\.)/.test(id)).map(([id, n]) => id + '=' + n);
      expect(slots(st)).toEqual(slots(h));
      expect(String(byTitle(st, 'Custom E')?.sectionNum)).toBe(ctx.split('.')[0] + '.' + (Number(ctx.split('.')[1]) + 1));
      expectInOrder(TRT, st);
    }
  });
});

// A custom major filed under a number the template has no major for (WSP Endurance has no 7) prints as
// itself, with its title and text, ahead of its own sections; no "7.0 Section 7" placeholder takes its place.
describe('custom major in a template number gap', () => {
  const tpl = tplOf(WSP);
  const html = (st: St) => {
    const fields = Object.fromEntries(tpl.fixed.map(([id]) => [id, 'Body ' + id]));
    return buildOmDocumentHtml({ ctx: WSP, cover: emptyCover(), revisionRows: [], fields, fixed: tpl.fixed, customSections: st.customs, mediaMap: {}, sectionOverrides: ov(st) } as Parameters<typeof buildOmDocumentHtml>[0]);
  };
  const heads = (h: string) => {
    const k = h.indexOf('<div class="om-body"');
    return [...h.slice(k).matchAll(/<h([23])\b[^>]*>([\s\S]*?)<\/h\1>/g)].map((m) => strip(m[2]).replace(/^Section /, ''));
  };
  function expectMajorPrints(st: St) {
    for (const s of [st, reopen(WSP, st)]) {
      const major = byTitle(s, 'Custom Major');
      const h = html(s);
      const hs = heads(h);
      expect(hs.filter((x) => x === `${major?.sectionNum}.0 Custom Major`)).toHaveLength(1);
      expect(h).toContain('Text of Custom Major');
      expect(hs.filter((x) => /^\d+\.0 Section \d+$/.test(x))).toEqual([]);
      const child = byTitle(s, 'Child A');
      if (child && bucketOf(s, 'Child A') === bucketOf(s, 'Custom Major')) {
        expect(hs[hs.indexOf(`${major?.sectionNum}.0 Custom Major`) + 1]).toBe(`${child.sectionNum} Child A`);
      }
    }
  }
  const majorAndChild = (st: St) => {
    const s1 = add(tpl, st, '6', 1, 'Custom Major');
    return add(tpl, s1, String(byTitle(s1, 'Custom Major')?.sectionNum), 2, 'Child A');
  };
  const hideAll = (st: St, majors: number[]) => majors.reduce((s, m) => hide(tpl, s, m), st);

  it('nothing hidden: a custom major after 6 plus a child', () => {
    const st = majorAndChild(start(WSP));
    expect(bucketOf(st, 'Child A')).toBe(bucketOf(st, 'Custom Major'));
    expectMajorPrints(st);
  });
  it('then 6 and 8 hidden', () => expectMajorPrints(hideAll(majorAndChild(start(WSP)), [6, 8])));
  it('then 1 and 8 hidden', () => expectMajorPrints(hideAll(majorAndChild(start(WSP)), [1, 8])));
  it('manuals saved before this change reopen with the custom major printed', () => {
    const major = (n: string) => ({ id: 'c1', sectionNum: n, title: 'Custom Major', content: 'Text of Custom Major', level: 1 as const, insertAfter: '6' });
    const child = (n: string) => ({ id: 'c2', sectionNum: n, title: 'Child A', content: 'Text of Child A', level: 2 as const, insertAfter: '7' });
    const saved: St[] = [
      { customs: { 7: [major('8')], 9: [child('9.1')] }, hidden: [], numbers: {} },
      { customs: { 7: [major('6')], 9: [child('7.1')] }, hidden: [...idsForMajor(tpl.fixed, 6), 's8'], numbers: {} },
      { customs: { 7: [major('6')], 9: [child('7.1')] }, hidden: [...idsForMajor(tpl.fixed, 1), 's8'], numbers: {} },
    ];
    saved.forEach((st) => expectMajorPrints(reopen(WSP, st)));
  });

  // The builder canvas paints the visible template groups plus OmBuilder's extraMajors; every custom
  // must sit in a painted bucket, the major ahead of its child.
  const painted = (st: St) =>
    canvasStepsFromState({
      tpl,
      customSections: st.customs,
      sectionOverrides: { ...emptySectionOverrides(), numbers: st.numbers || {}, hidden: st.hidden || [] },
    });
  function expectCanvasShows(st: St) {
    for (const s of [st, reopen(WSP, st)]) {
      const order = painted(s).flatMap(({ major }) =>
        [...(s.customs[major] || [])].sort((a, b) => compareSectionNums(a.sectionNum, b.sectionNum)).map((x) => x.title)
      );
      expect(order.filter((t) => t === 'Custom Major' || t === 'Child A')).toEqual(['Custom Major', 'Child A']);
    }
  }
  it('canvas shows the custom major and its child, major first: nothing hidden, 6+8 hidden, 1+8 hidden', () => {
    expectCanvasShows(majorAndChild(start(WSP)));
    expectCanvasShows(hideAll(majorAndChild(start(WSP)), [6, 8]));
    expectCanvasShows(hideAll(majorAndChild(start(WSP)), [1, 8]));
  });
  it('canvas shows both for manuals saved before this change, after reopen', () => {
    const major = (n: string) => ({ id: 'c1', sectionNum: n, title: 'Custom Major', content: 'Text of Custom Major', level: 1 as const, insertAfter: '6' });
    const child = (n: string) => ({ id: 'c2', sectionNum: n, title: 'Child A', content: 'Text of Child A', level: 2 as const, insertAfter: '7' });
    expectCanvasShows(reopen(WSP, { customs: { 7: [major('7')], 8: [child('7.1')] }, hidden: [], numbers: {} }));
    expectCanvasShows(reopen(WSP, { customs: { 7: [major('8')], 9: [child('9.1')] }, hidden: [], numbers: {} }));
  });
});
