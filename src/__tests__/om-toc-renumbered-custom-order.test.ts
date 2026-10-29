// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { emptyCover, defaultRevisionRows } from '@/lib/om-front-matter';
import { emptySectionOverrides } from '@/lib/om-section-overrides';
import { getOmTemplate } from '@/lib/om-template';
import { reflowSectionNumbers, insertCustomAfter, compareSectionNums } from '@/lib/om-section-numbering';
import { idsForMajor, mergeHidden } from '@/lib/om-hide-sections';
import { zipCustomSections } from '@/lib/om-custom-buckets';
import { applyDraftToState, type LoadedDraft, type OmBuilderContext } from '@/lib/om-builder-model';
import type { CustomSection } from '@/components/OmSectionInsert';

type Opts = Parameters<typeof buildOmDocumentHtml>[0];
type Ctx = Opts['ctx'];

const ps = { documentNumber: 'MCI-PS-9999997-OMM-REV0', projectType: 'PS', projectNumber: '9999997', docType: 'OMM', psTemplateId: 'ps-go-by' } as Ctx;
const trt = { ...ps, documentNumber: 'MCI-TRT-9999997-OMM-REV0', projectType: 'TRT', psTemplateId: undefined, wetTemplateId: 'plh-goby' } as Ctx;
const cp = { ...ps, documentNumber: 'MCI-CP-9999997-OMM-REV0', projectType: 'CP', psTemplateId: undefined } as Ctx;

function build(ctx: Ctx, hideMajor: number, custom: { major: number; num: string }) {
  const tpl = getOmTemplate(ctx.projectType, { psTemplateId: ctx.psTemplateId, wetTemplateId: ctx.wetTemplateId, documentNumber: ctx.documentNumber });
  const hidden = hideMajor ? idsForMajor(tpl.fixed, hideMajor) : [];
  const customs: CustomSection[] = [{ id: 'cX', sectionNum: custom.num, title: 'Custom', content: 'x', level: 3 }];
  const flowed = reflowSectionNumbers(tpl.fixed, customs, {}, hidden, tpl.parentHeadings);
  const html = buildOmDocumentHtml({
    ctx,
    cover: emptyCover(),
    revisionRows: defaultRevisionRows(ctx),
    fields: { s1_1: 'Body' },
    fixed: tpl.fixed,
    customSections: { [custom.major]: flowed.customs as CustomSection[] },
    mediaMap: {},
    sectionOverrides: { ...emptySectionOverrides(), hidden, numbers: flowed.numberOverrides },
  });
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const body = [...doc.querySelectorAll('.om-body h2, .om-body h3, .om-body h4')]
    .map((h) => ((h.textContent || '').trim().match(/^Section (\S+)/) || [])[1])
    .filter((n): n is string => !!n);
  const toc = [...doc.querySelectorAll('.toc-line')].map((l) => (l.querySelector('.toc-num')?.textContent || '').trim());
  // Compare the order of the numbers that appear in both; the body omits empty sections.
  const shared = new Set(toc.filter((n) => body.includes(n)));
  const uniq = (xs: string[]) => xs.filter((x, i) => shared.has(x) && xs.indexOf(x) === i);
  return { customNum: (flowed.customs[0] as CustomSection).sectionNum, toc, tocOrder: uniq(toc), bodyOrder: uniq(body) };
}

describe('TOC order of a custom section when an earlier major is hidden and renumbered', () => {
  it('PS, major 1 hidden, custom 2.3.1 shown as 1.3.1: TOC lists it right after 1.3, as the body prints it', () => {
    const out = build(ps, 1, { major: 2, num: '2.3.1' });
    expect(out.customNum).toBe('1.3.1');
    expect(out.tocOrder).toEqual(out.bodyOrder);
    const i = out.toc.indexOf('1.3.1');
    expect(out.toc[i - 1]).toBe('1.3');
  });

  it('TRT and CP, each earlier major hidden: TOC order matches the body headings', () => {
    const cases: [Ctx, number, string][] = [
      [trt, 1, '2.1.1'], [trt, 1, '3.1.1'], [trt, 2, '3.2.1'], [trt, 3, '5.1.1'], [trt, 4, '5.2.1'],
      [cp, 1, '2.1.1'], [cp, 1, '3.2.1'], [cp, 2, '3.1.1'], [cp, 5, '6.1.1'],
    ];
    for (const [ctx, hide, num] of cases) {
      const out = build(ctx, hide, { major: Number(num.split('.')[0]), num });
      expect(out.customNum, `${ctx.projectType} ${hide} ${num}`).not.toBe(num);
      expect(out.tocOrder, `${ctx.projectType} ${hide} ${num}`).toEqual(out.bodyOrder);
    }
  });

  it('nothing hidden: custom stays in place and the TOC still matches the body', () => {
    const out = build(ps, 0, { major: 2, num: '2.3.1' });
    expect(out.customNum).toBe('2.3.1');
    expect(out.tocOrder).toEqual(out.bodyOrder);
    expect(out.toc[out.toc.indexOf('2.3.1') - 1]).toBe('2.3');
  });
});

// Through the builder's own calls: Hide Section (reflow + zip with the layout) and Add Section
// (insertCustomAfter + zip with the layout), as OmBuilder.tsx makes them, then the saved manual reopened.
type St = { customs: Record<number, CustomSection[]>; hidden: string[]; numbers: Record<string, string> };
const wspEndurance = { documentNumber: 'MCI-PS-9999997-WSP-REV0', projectType: 'PS', projectNumber: '9999997', docType: 'WSP', wspTemplateId: 'wsp-endurance' } as Ctx;
const tplOf = (ctx: Ctx) =>
  getOmTemplate(ctx.projectType, { psTemplateId: ctx.psTemplateId, wetTemplateId: ctx.wetTemplateId, documentNumber: ctx.documentNumber, docType: ctx.docType, wspTemplateId: (ctx as { wspTemplateId?: string }).wspTemplateId } as Parameters<typeof getOmTemplate>[1]);
const flat = (m: Record<number, CustomSection[]>) => Object.values(m).flat();
const overridesOf = (st: St) => ({ ...emptySectionOverrides(), hidden: st.hidden, numbers: st.numbers });
function reopen(ctx: Ctx, st: St): St {
  const out: { customs?: Record<number, CustomSection[]>; ov?: { hidden: string[]; numbers: Record<string, string> } } = {};
  applyDraftToState(
    { ...ctx, client: 'E2E', description: 'toc order', revision: '0', revisionLabel: '', docTypeName: '' } as OmBuilderContext,
    { fields: { s1_1: 'x' }, customSections: JSON.parse(JSON.stringify(st.customs)), sectionOverrides: overridesOf(st), ctx: { ...ctx } } as LoadedDraft,
    {
      setFields: () => {}, setMediaMap: () => {}, setCover: () => {}, setRevisionRows: () => {}, setCtx: () => {},
      setCustomSections: (v) => (out.customs = v),
      setSectionOverrides: (v) => (out.ov = v as { hidden: string[]; numbers: Record<string, string> }),
    }
  );
  return { customs: out.customs || {}, hidden: out.ov?.hidden || [], numbers: out.ov?.numbers || {} };
}
function hideMajor(ctx: Ctx, st: St, m: number): St {
  const tpl = tplOf(ctx);
  const hidden = mergeHidden(st.hidden, idsForMajor(tpl.fixed, m));
  const flowed = reflowSectionNumbers(tpl.fixed, flat(st.customs), st.numbers, hidden, tpl.parentHeadings);
  const customs = zipCustomSections(st.customs, flowed.customs as CustomSection[], { fixed: tpl.fixed, numberOverrides: flowed.numberOverrides, hiddenIds: hidden });
  return { hidden, numbers: flowed.numberOverrides, customs };
}
/** The canvas group a section shown as contextNum sits in (template major shown as its major). */
/** Resolve against display-densified numbers so WSP gaps match print/TOC (load stays pure). */
function groupFor(ctx: Ctx, st: St, contextNum: string): number {
  const want = contextNum.split('.')[0];
  const tpl = tplOf(ctx);
  const numbers = reflowSectionNumbers(tpl.fixed, flat(st.customs), st.numbers, st.hidden, tpl.parentHeadings).numberOverrides;
  for (const [id, lvl, num] of tpl.fixed) {
    if (lvl !== 1 || st.hidden.includes(id) || !/^s\d+$/.test(id)) continue;
    if (((numbers[id] || '').trim() || num) === want) return parseInt(id.slice(1), 10);
  }
  return parseInt(want, 10);
}
function addAfter(ctx: Ctx, st: St, contextNum: string, level: 1 | 2 | 3, title: string): St {
  const tpl = tplOf(ctx);
  const r = insertCustomAfter({ major: groupFor(ctx, st, contextNum), contextNum, level, title, content: 'Body of ' + title, fixed: tpl.fixed, customs: flat(st.customs), numberOverrides: st.numbers, hiddenIds: st.hidden });
  const customs = zipCustomSections(st.customs, r.customs, { fixed: tpl.fixed, numberOverrides: r.numberOverrides, hiddenIds: st.hidden });
  return { ...st, numbers: r.numberOverrides, customs };
}
function printed(ctx: Ctx, st: St) {
  const tpl = tplOf(ctx);
  const html = buildOmDocumentHtml({
    ctx, cover: emptyCover(), revisionRows: defaultRevisionRows(ctx),
    fields: Object.fromEntries(tpl.fixed.map(([id]) => [id, 'Body ' + id])),
    fixed: tpl.fixed, customSections: st.customs, mediaMap: {}, sectionOverrides: overridesOf(st),
  });
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const body = [...doc.querySelectorAll('.om-body h2, .om-body h3, .om-body h4')]
    .map((h) => ((h.textContent || '').trim().match(/^Section (\S+)/) || [])[1])
    .filter((n): n is string => !!n);
  const toc = [...doc.querySelectorAll('.toc-line')].map((l) => (l.querySelector('.toc-num')?.textContent || '').trim());
  const shared = new Set(toc.filter((n) => body.includes(n)));
  const uniq = (xs: string[]) => xs.filter((x, i) => shared.has(x) && xs.indexOf(x) === i);
  return { toc, tocOrder: uniq(toc), bodyOrder: uniq(body) };
}
const opened = (ctx: Ctx) => reopen(ctx, { customs: {}, hidden: [], numbers: {} });
const inNumberOrder = (nums: string[]) =>
  nums.map((n) => n.replace(/\.0$/, '')).every((n, i, xs) => i === 0 || compareSectionNums(xs[i - 1], n) < 0);

describe('TOC order through the builder calls (hide, add, save and reopen)', () => {
  it('PS go-by: hide 1.0, add a level-3 custom after 2.2: TOC lists 2.2.1 right after 2.2, as the body prints it', () => {
    const st = addAfter(ps, hideMajor(ps, opened(ps), 1), '2.2', 3, 'Custom after 2.2');
    for (const s of [st, reopen(ps, st)]) {
      const out = printed(ps, s);
      expect(out.toc[out.toc.indexOf('2.2.1') - 1]).toBe('2.2');
      expect(out.tocOrder).toEqual(out.bodyOrder);
    }
  });

  it('WSP Endurance, nothing hidden (template 9 shown as 8): a custom after 8.3 is listed right after 8.3', () => {
    const st = addAfter(wspEndurance, opened(wspEndurance), '8.3', 3, 'Custom after 8.3');
    for (const s of [st, reopen(wspEndurance, st)]) {
      const out = printed(wspEndurance, s);
      expect(out.toc[out.toc.indexOf('8.3.1') - 1]).toBe('8.3');
      expect(out.tocOrder).toEqual(out.bodyOrder);
    }
  });

  it('WSP Endurance: custom added, then a major hidden, or a major hidden, then a custom added: TOC order matches the body', () => {
    for (const m of [1, 2, 6]) {
      const cases = [
        hideMajor(wspEndurance, addAfter(wspEndurance, opened(wspEndurance), '8.3', 3, 'Custom'), m),
        addAfter(wspEndurance, hideMajor(wspEndurance, opened(wspEndurance), m), '7.2', 3, 'Custom'),
      ];
      for (const st of cases) for (const s of [st, reopen(wspEndurance, st)]) {
        const out = printed(wspEndurance, s);
        expect(out.tocOrder, 'hide ' + m).toEqual(out.bodyOrder);
      }
    }
  });

  it('custom major plus a child with a major hidden: the TOC stays in number order with the child right after its major', () => {
    const withChild = (ctx: Ctx, st0: St) => {
      const s1 = addAfter(ctx, st0, '1', 1, 'Custom major');
      const cm = String(flat(s1.customs).find((s) => s.level === 1)?.sectionNum);
      return addAfter(ctx, s1, cm, 2, 'Custom child');
    };
    const cases: [string, Ctx, St][] = [
      ['PS hide 10, then add', ps, withChild(ps, hideMajor(ps, opened(ps), 10))],
      ['WSP hide 1, then add', wspEndurance, withChild(wspEndurance, hideMajor(wspEndurance, opened(wspEndurance), 1))],
      ['WSP add, then hide 8 and 9', wspEndurance, hideMajor(wspEndurance, hideMajor(wspEndurance, withChild(wspEndurance, opened(wspEndurance)), 8), 9)],
    ];
    for (const [label, ctx, st] of cases) for (const s of [st, reopen(ctx, st)]) {
      const out = printed(ctx, s);
      const child = flat(s.customs).find((c) => c.title === 'Custom child')!;
      expect(inNumberOrder(out.toc), `${label}: ${out.toc.join(' ')}`).toBe(true);
      expect(out.toc[out.toc.indexOf(child.sectionNum) - 1], label).toBe(child.sectionNum.split('.')[0] + '.0');
    }
  });
});
