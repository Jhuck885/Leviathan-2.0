// @vitest-environment node
// PR #84 round 2: a page placed before or after a section stays with it. A template major card
// stores its template number; a page whose section is removed moves to the nearest section still
// shown (before: the next one, after: the previous one, else the front); a page whose section is
// not shown prints at the front, as the canvas shows it; pages before a parent-only heading print
// before it; a stored insertBefore loads only as a section number.
import { describe, expect, it } from 'vitest';
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { applyDraftToState, migrateCustoms, type LoadedDraft, type OmBuilderContext } from '@/lib/om-builder-model';
import { emptyCover } from '@/lib/om-front-matter';
import { emptySectionOverrides } from '@/lib/om-section-overrides';
import { getOmTemplate } from '@/lib/om-template';
import { reflowSectionNumbers, insertCustomAfter, deleteCustomAndResequence } from '@/lib/om-section-numbering';
import { zipCustomSections } from '@/lib/om-custom-buckets';
import { idsForMajor, mergeHidden, idsExceptIntroduction, idsForAllSections } from '@/lib/om-hide-sections';
import { changeCustomLevel } from '@/lib/om-change-level';
import type { CustomSection } from '@/components/OmSectionInsert';

type Ctx = Parameters<typeof buildOmDocumentHtml>[0]['ctx'];
type Tpl = ReturnType<typeof getOmTemplate>;
type St = { customs: Record<number, CustomSection[]>; hidden: string[]; numbers: Record<string, string> };

const TRT = { projectType: 'TRT', docType: 'OMM', wetTemplateId: 'plh-goby', documentNumber: 'MCI-TRT-9999997-OMM-REV0' } as Ctx;

const tplOf = (c: Ctx): Tpl =>
  getOmTemplate(c.projectType, { psTemplateId: c.psTemplateId, wetTemplateId: c.wetTemplateId, documentNumber: c.documentNumber, docType: c.docType } as Parameters<typeof getOmTemplate>[1]);
const flat = (m: St['customs']) => Object.values(m).flat();
const ov = (st: St) => ({ ...emptySectionOverrides(), hidden: st.hidden, numbers: st.numbers });

// As OmBuilder does: compute, then zip into buckets with the numbers before the change.
const layout = (tpl: Tpl, st: St, numbers: Record<string, string>, hidden: string[]) => ({
  fixed: tpl.fixed,
  numberOverrides: numbers,
  hiddenIds: hidden,
  before: { numberOverrides: st.numbers, hiddenIds: st.hidden },
});
function hide(tpl: Tpl, st: St, ids: string[]): St {
  const hidden = mergeHidden(st.hidden, ids);
  const f = reflowSectionNumbers(tpl.fixed, flat(st.customs), st.numbers, hidden, tpl.parentHeadings);
  return { hidden, numbers: f.numberOverrides, customs: zipCustomSections(st.customs, f.customs, layout(tpl, st, f.numberOverrides, hidden)) };
}
function add(tpl: Tpl, st: St, major: number, contextNum: string, title: string): St {
  const r = insertCustomAfter({ major, contextNum, level: 2, title, content: 'Text of ' + title, fixed: tpl.fixed, customs: flat(st.customs), numberOverrides: st.numbers, hiddenIds: st.hidden });
  return { ...st, numbers: r.numberOverrides, customs: zipCustomSections(st.customs, r.customs, layout(tpl, st, r.numberOverrides, st.hidden)) };
}
function del(tpl: Tpl, st: St, major: number, id: string): St {
  const r = deleteCustomAndResequence({ major, idToDelete: id, fixed: tpl.fixed, customs: flat(st.customs), numberOverrides: st.numbers, hiddenIds: st.hidden });
  return { ...st, numbers: r.numberOverrides, customs: zipCustomSections(st.customs, r.customs, layout(tpl, st, r.numberOverrides, st.hidden)) };
}
// Save is JSON of the state; reopen is applyDraftToState on it.
function reopen(c: Ctx, st: St): St {
  const out: { customs?: St['customs']; ov?: ReturnType<typeof ov> } = {};
  applyDraftToState(
    { ...c, client: 'E2E', description: 'page before', projectNumber: '9999997', revision: '0', revisionLabel: '', docTypeName: '' } as OmBuilderContext,
    { fields: { s1_1: 'x' }, customSections: JSON.parse(JSON.stringify(st.customs)), sectionOverrides: JSON.parse(JSON.stringify(ov(st))), ctx: { ...c } } as unknown as LoadedDraft,
    {
      setFields: () => {}, setMediaMap: () => {}, setCover: () => {}, setRevisionRows: () => {}, setCtx: () => {},
      setCustomSections: (v: St['customs']) => (out.customs = v),
      setSectionOverrides: (v: ReturnType<typeof ov>) => (out.ov = v),
    } as unknown as Parameters<typeof applyDraftToState>[2]
  );
  return { customs: out.customs || {}, hidden: out.ov?.hidden || [], numbers: out.ov?.numbers || {} };
}
const page = (id: string, title: string, at: { insertBefore?: string; insertAfter?: string }) =>
  ({ id, sectionNum: '0', title, content: 'Body ' + title, level: 1, page: true, ...at }) as CustomSection;
const withPages = (st: St, pages: CustomSection[]): St => ({ ...st, customs: { ...st.customs, 0: [...(st.customs[0] || []), ...pages] } });
const pageOf = (st: St, id: string) => flat(st.customs).find((s) => s.id === id)!;
const anchors = (st: St, id: string) => {
  const p = pageOf(st, id);
  return { insertBefore: p.insertBefore, insertAfter: p.insertAfter };
};

const strip = (x: string) => x.replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
function html(c: Ctx, st: St) {
  const tpl = tplOf(c);
  const fields = Object.fromEntries(tpl.fixed.map(([id]) => [id, 'Body ' + id]));
  return buildOmDocumentHtml({ ctx: c, cover: emptyCover(), revisionRows: [], fields, fixed: tpl.fixed, customSections: st.customs, mediaMap: {}, sectionOverrides: ov(st) } as Parameters<typeof buildOmDocumentHtml>[0]);
}
/** The body headings printed just before and just after a page's title. */
function around(c: Ctx, st: St, title: string) {
  const h = html(c, st);
  const b = h.slice(h.indexOf('<div class="om-body"'));
  const i = b.indexOf('>' + title + '<');
  expect(i).toBeGreaterThan(0);
  expect(b.indexOf('>' + title + '<', i + 1)).toBe(-1);
  const heads = [...b.matchAll(/<h([234])\b[^>]*>([\s\S]*?)<\/h\1>/g)].map((m) => ({ at: m.index!, t: strip(m[2]).replace(/^Section /, '') }));
  return { prev: heads.filter((x) => x.at < i).at(-1)?.t || '(start)', next: heads.find((x) => x.at > i)?.t || '(end)' };
}


function level(tpl: Tpl, st: St, major: number, id: string, lvl: 2 | 3): St {
  const r = changeCustomLevel({ id, nextLevel: lvl, major, fixed: tpl.fixed, customs: flat(st.customs), numberOverrides: st.numbers, hiddenIds: st.hidden })!;
  expect(r.refused).toBeUndefined();
  return { ...st, numbers: r.numberOverrides, customs: zipCustomSections(st.customs, r.customs, layout(tpl, st, r.numberOverrides, st.hidden)) };
}
/** Where the page prints: 'front' when it comes before the first body heading. */
const spot = (c: Ctx, st: St, title: string) => {
  const a = around(c, st, title);
  return a.prev === '(start)' ? 'front' : a;
};
const tpl = tplOf(TRT);
const t = (id: string) => tpl.fixed.find(([f]) => f === id)![3];
const base0 = () => reopen(TRT, { customs: {}, hidden: [], numbers: {} });

describe('M1: a page at a renumbered template major', () => {
  it('delete Section 1, Page before shown Section 4 (template 5): stored 5, prints before 4.0 General Maintenance and after reopen', () => {
    const st = withPages(hide(tpl, base0(), idsForMajor(tpl.fixed, 1)), [page('pgX', 'PBX', { insertBefore: '5' }), page('pgY', 'PAY', { insertAfter: '5' })]);
    expect(st.numbers['s5']).toBe('4');
    expect(around(TRT, st, 'PBX').next).toBe('4.0 ' + t('s5'));
    expect(around(TRT, st, 'PBX').prev).not.toMatch(/^4\./);
    const re = reopen(TRT, st);
    expect(anchors(re, 'pgX').insertBefore).toBe('5');
    expect(around(TRT, re, 'PBX').next).toBe('4.0 ' + t('s5'));
  });
  it('delete Section 3, Page before new Section 3 (template 4): stored 4, prints before 3.0 (not at the end)', () => {
    const st = withPages(hide(tpl, base0(), idsForMajor(tpl.fixed, 3)), [page('pgX', 'PBX', { insertBefore: '4' })]);
    expect(st.numbers['s4']).toBe('3');
    expect(around(TRT, st, 'PBX').next).toBe('3.0 ' + t('s4'));
  });
});

describe('M2: the section a page is placed at is removed', () => {
  it('Page before 5.13 (last in 5), delete 5.13: goes before 6.0, after 5.12', () => {
    let st = withPages(base0(), [page('pgL', 'PBL', { insertBefore: '5.13' })]);
    st = hide(tpl, st, ['s5_13']);
    expect(anchors(st, 'pgL')).toEqual({ insertBefore: '6', insertAfter: undefined });
    expect(around(TRT, st, 'PBL')).toEqual({ prev: '5.12 ' + t('s5_12'), next: '6.0 ' + t('s6') });
    expect(around(TRT, reopen(TRT, st), 'PBL').next).toBe('6.0 ' + t('s6'));
  });
  it('Page before 5.3 and Page after 5.3, delete 5.3: before goes before old 5.4 (now 5.3), after goes after 5.2', () => {
    let st = withPages(base0(), [page('pgS', 'PB53', { insertBefore: '5.3' }), page('pgA', 'PA53', { insertAfter: '5.3' })]);
    st = hide(tpl, st, ['s5_3']);
    expect(anchors(st, 'pgS')).toEqual({ insertBefore: '5.3', insertAfter: undefined });
    expect(around(TRT, st, 'PB53')).toEqual({ prev: '5.2 ' + t('s5_2'), next: '5.3 ' + t('s5_4') });
    expect(anchors(st, 'pgA')).toEqual({ insertBefore: undefined, insertAfter: '5.2' });
    expect(around(TRT, st, 'PA53').prev).toBe('5.2 ' + t('s5_2'));
    expect(around(TRT, st, 'PA53').next).toBe('5.3 ' + t('s5_4'));
  });
  it('Page after the first subsection 5.1, delete 5.1: goes after the major (5)', () => {
    let st = withPages(base0(), [page('pgA', 'PA51', { insertAfter: '5.1' })]);
    st = hide(tpl, st, ['s5_1']);
    expect(anchors(st, 'pgA').insertAfter).toBe('5');
  });
  it('a deleted custom section: page before it goes before the next section', () => {
    let st = add(tpl, base0(), 5, '5.1', 'New C');
    const c = flat(st.customs).find((s) => s.title === 'New C')!;
    st = withPages(st, [page('pgC', 'PBC', { insertBefore: c.sectionNum }), page('pgD', 'PAC', { insertAfter: c.sectionNum })]);
    st = del(tpl, st, 5, c.id);
    expect(anchors(st, 'pgC').insertBefore).toBe('5.2');
    expect(around(TRT, st, 'PBC').next).toBe('5.2 ' + t('s5_2'));
    expect(anchors(st, 'pgD').insertAfter).toBe('5.1');
    expect(around(TRT, st, 'PAC').prev).toBe('5.1 ' + t('s5_1'));
  });
  for (const [name, ids, want] of [
    ['Keep Introduction only', idsExceptIntroduction(tpl.fixed), { insertAfter: '1' }],
    ['Remove all', idsForAllSections(tpl.fixed, tpl.majorSectionCount), { insertAfter: 'front' }],
  ] as const) {
    it(`Page before 1.2, 5 and 5.3, then ${name}: each moves to ${want.insertAfter === 'front' ? 'the front' : 'after Section 1'}, in order`, () => {
      let st = withPages(base0(), [page('p12', 'PB12', { insertBefore: '1.2' }), page('p5', 'PB5', { insertBefore: '5' }), page('p53', 'PB53', { insertBefore: '5.3' })]);
      st = hide(tpl, st, [...ids]);
      for (const id of ['p12', 'p5', 'p53']) expect(anchors(st, id)).toEqual({ insertBefore: undefined, ...want });
      const h = html(TRT, st);
      const at = ['PB12', 'PB5', 'PB53'].map((x) => h.indexOf('>' + x + '<'));
      expect(at.every((i) => i > 0)).toBe(true);
      expect([...at].sort((a, b) => a - b)).toEqual(at);
      if (want.insertAfter === 'front') for (const x of ['PB12', 'PB5', 'PB53']) expect(spot(TRT, st, x)).toBe('front');
      else for (const x of ['PB12', 'PB5', 'PB53']) expect(around(TRT, st, x).prev).toMatch(/^1\.0 /);
    });
  }
  // r3 (SuperGrok M2/M3): a page whose section never prints keeps main's place, the end, in stored order.
  it('a page placed at a section that is not shown prints at the end, as on main', () => {
    const st = withPages(base0(), [page('pgF', 'PFRONT', { insertAfter: 'front' }), page('pgO', 'PORPHB', { insertBefore: '5.99' }), page('pgP', 'PORPHA', { insertAfter: '7.7' })]);
    expect(spot(TRT, st, 'PFRONT')).toBe('front');
    expect(around(TRT, st, 'PORPHB').next).toBe('(end)');
    expect(around(TRT, st, 'PORPHA').next).toBe('(end)');
    const h = html(TRT, st);
    expect(h.indexOf('>PORPHB<')).toBeLessThan(h.indexOf('>PORPHA<'));
  });
  it('a page at a deleted major left from an older draft prints at the end', () => {
    const st = withPages(hide(tpl, base0(), idsForMajor(tpl.fixed, 7)), [page('pg7', 'PB7', { insertBefore: '7' })]);
    expect(around(TRT, st, 'PB7').next).toBe('(end)');
  });
  it('a page placed at a shown section that prints nothing (PS major 2 left empty) prints at the end, after every section', () => {
    // Major 2 is a known anchor (not an orphan) but an empty PS major 2 does not print: the page is a leftover.
    const PS = { projectType: 'PS', docType: 'OMM', psTemplateId: 'ps-go-by', documentNumber: 'MCI-PS-9999997-OMM-REV0' } as Ctx;
    const ptpl = tplOf(PS);
    const fields = Object.fromEntries(ptpl.fixed.map(([id]) => [id, id === 's2' || id.startsWith('s2_') ? '' : 'Body ' + id]));
    const customs = { 0: [page('pgL', 'PLEFT', { insertBefore: '2' }), page('pgF', 'PFRONT', { insertAfter: 'front' })] };
    const h = buildOmDocumentHtml({ ctx: PS, cover: emptyCover(), revisionRows: [], fields, fixed: ptpl.fixed, customSections: customs, mediaMap: {}, sectionOverrides: emptySectionOverrides() } as Parameters<typeof buildOmDocumentHtml>[0]);
    const b = h.slice(h.indexOf('<div class="om-body"'));
    const i = b.indexOf('>PLEFT<');
    expect(i).toBeGreaterThan(0);
    expect(b.indexOf('>PFRONT<')).toBeLessThan(i);
    // no section heading after it, and every printed major heading comes before it
    expect([...b.slice(i).matchAll(/<h2\b/g)]).toHaveLength(0);
    expect([...b.slice(0, i).matchAll(/<h2\b/g)].length).toBeGreaterThan(3);
    expect(b.slice(0, i)).not.toContain('Section 2.0 ');
  });
});

describe('M3: Page before a parent-only heading', () => {
  for (const [num, prevId, title] of [
    ['5.10', 's5_9', 'Preservation'],
    ['3.6', 's3_5', 'Installing Filter Material and RO Membranes'],
    ['4.2', 's4_1_9', 'Start-Up and Shut Down'],
  ] as const) {
    it(`page before ${num} prints right before the ${num} heading`, () => {
      const st = withPages(base0(), [page('pgP', 'PBP', { insertBefore: num })]);
      expect(around(TRT, st, 'PBP')).toEqual({ prev: tpl.fixed.find(([f]) => f === prevId)![2] + ' ' + t(prevId), next: `${num} ${title}` });
    });
  }
  it('page before 5.10, delete 5.2: follows to 5.9', () => {
    let st = withPages(base0(), [page('pgP', 'PBP', { insertBefore: '5.10' })]);
    st = hide(tpl, st, ['s5_2']);
    expect(anchors(st, 'pgP').insertBefore).toBe('5.9');
    expect(around(TRT, st, 'PBP').next).toBe('5.9 Preservation');
  });
  it('page before 1.3 (legend heading) prints before 1.3 Safety Information', () => {
    const st = withPages(base0(), [page('pgP', 'PBP', { insertBefore: '1.3' })]);
    expect(around(TRT, st, 'PBP')).toEqual({ prev: '1.2 ' + t('s1_2'), next: '1.3 Safety Information' });
  });
  it('nit: a page before 3.6.1 does not strand the 3.6 heading (3.6 has nothing of its own)', () => {
    const st = withPages(base0(), [page('pgK', 'PBK', { insertBefore: '3.6.1' })]);
    expect(around(TRT, st, 'PBK')).toEqual({ prev: '3.5 ' + t('s3_5'), next: '3.6 Installing Filter Material and RO Membranes' });
    const h = html(TRT, st);
    const b = h.slice(h.indexOf('>PBK<'));
    const heads = [...b.matchAll(/<h([234])\b[^>]*>([\s\S]*?)<\/h\1>/g)].map((m) => strip(m[2]).replace(/^Section /, ''));
    expect(heads.slice(0, 2)).toEqual(['3.6 Installing Filter Material and RO Membranes', '3.6.1 ' + t('s3_6_1')]);
  });
  it('a page before 1.3.1 stays under the 1.3 heading when 1.3 prints its safety legend', () => {
    const st = withPages(base0(), [page('pgK', 'PBK', { insertBefore: '1.3.1' })]);
    expect(around(TRT, st, 'PBK')).toEqual({ prev: '1.3 Safety Information', next: '1.3.1 ' + t('s1_3_1') });
  });
});

describe('S3: change level moves the page with the section', () => {
  it('page before custom 5.2, change it to level 3 (5.1.1): the page follows', () => {
    let st = add(tpl, base0(), 5, '5.1', 'New C');
    const c = flat(st.customs).find((s) => s.title === 'New C')!;
    st = withPages(st, [page('pgC', 'PBC', { insertBefore: c.sectionNum }), page('pgN', 'PB53', { insertBefore: '5.3' })]);
    st = level(tpl, st, 5, c.id, 3);
    expect(flat(st.customs).find((s) => s.id === c.id)!.sectionNum).toBe('5.1.1');
    expect(anchors(st, 'pgC').insertBefore).toBe(c.id);
    expect(around(TRT, st, 'PBC').next).toBe('5.1.1 New C');
    expect(anchors(st, 'pgN').insertBefore).toBe('5.2');
    expect(around(TRT, st, 'PB53').next).toBe('5.2 ' + t('s5_2'));
  });
});

describe('S2: a stored insertBefore loads only as a section number', () => {
  const load = (insertBefore: unknown) =>
    migrateCustoms({ 0: [{ id: 'pg1', sectionNum: '0', title: 'P', content: '', level: 1, page: true, insertBefore }] })[0][0];
  it.each([
    [' 5.3 ', { insertBefore: '5.3', insertAfter: undefined }],
    ['5', { insertBefore: '5', insertAfter: undefined }],
    [5, { insertBefore: '5', insertAfter: undefined }],
    ['5.10.2', { insertBefore: '5.10.2', insertAfter: undefined }],
    ['front', { insertBefore: undefined, insertAfter: 'front' }],
    [{}, { insertBefore: undefined, insertAfter: 'front' }],
    [true, { insertBefore: undefined, insertAfter: 'front' }],
    ['5.x', { insertBefore: undefined, insertAfter: 'front' }],
    ['5.', { insertBefore: undefined, insertAfter: 'front' }],
    ['   ', { insertBefore: undefined, insertAfter: 'front' }],
  ] as [unknown, object][])('%j', (v, want) => {
    const p = load(v);
    expect({ insertBefore: p.insertBefore, insertAfter: p.insertAfter }).toEqual(want);
  });
});
