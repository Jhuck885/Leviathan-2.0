// @vitest-environment node
// PR #84 round 4 (SuperGrok r3): S1 a page stored at a custom id follows when that custom is deleted;
// S2 an unknown id in insertBefore is kept on reopen (end, like '5.99'); N1 a page at the id of a custom
// heading on a template major prints at that major. Helpers as in om-page-anchor-r3.test.ts.
// (r3 header kept below for the helpers' context)
// PR #84 round 3 (SuperGrok r2 M1-M3):
//  M1 a page at a custom section stores the custom's id once the custom's number changes, so a
//     custom major renumbered onto a template major's number (delete Section 1: CMAJ 13 -> 12)
//     keeps its pages; print puts them at CMAJ, not at template major 12 (shown 11.0).
//  M2 a page after a parent-only heading (5.10, 3.6, 4.2, 4.1, 1.3) is not placed there: it prints
//     at the end and shows in the Standalone list, as on main.
//  M3 no print pre-pass for pages whose anchor is unknown: a page after a custom major stored '13'
//     (printed 12.0 after deleting Section 1) prints after it, as on main; leftovers print at the end.
import { describe, expect, it } from 'vitest';
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { applyDraftToState, migrateCustoms, type LoadedDraft, type OmBuilderContext } from '@/lib/om-builder-model';
import { emptyCover } from '@/lib/om-front-matter';
import { emptySectionOverrides } from '@/lib/om-section-overrides';
import { getOmTemplate } from '@/lib/om-template';
import { idsForMajor } from '@/lib/om-hide-sections';
import { addCustomEdit, builderEditState, deleteCustomEdit, hideSectionsEdit, zipBuilderEdit } from '@/lib/om-builder-edits';
import { rebucketCustomSections } from '@/lib/om-custom-buckets';
import type { CustomSection } from '@/components/OmSectionInsert';

type Ctx = Parameters<typeof buildOmDocumentHtml>[0]['ctx'];
type St = { customs: Record<number, CustomSection[]>; hidden: string[]; numbers: Record<string, string> };
const TRT = { projectType: 'TRT', docType: 'OMM', wetTemplateId: 'plh-goby', documentNumber: 'MCI-TRT-9999997-OMM-REV0' } as Ctx;
const tpl = getOmTemplate('TRT', { wetTemplateId: 'plh-goby', documentNumber: TRT.documentNumber, docType: 'OMM' } as never);
const flat = (m: St['customs']) => Object.values(m).flat();
const ov = (st: St) => ({ ...emptySectionOverrides(), hidden: st.hidden, numbers: st.numbers });
const es = (st: St) => builderEditState(st.customs, { numbers: st.numbers, hidden: st.hidden });
const apply = (st: St, e: ReturnType<typeof hideSectionsEdit>): St => ({ customs: zipBuilderEdit(st.customs, e, tpl.fixed), numbers: e.numbers, hidden: e.hidden });
const hide = (st: St, ids: string[]) => apply(st, hideSectionsEdit(tpl, es(st), ids));
function addMajor(st: St, title: string): St {
  const e = addCustomEdit(tpl.fixed, es(st), { major: tpl.majorSectionCount, contextNum: String(tpl.majorSectionCount), level: 1, title, content: 'Text ' + title });
  if ('refused' in e) throw new Error('refused ' + e.refused);
  return apply(st, e);
}
function reopen(st: St): St {
  const out: { customs?: St['customs']; ov?: ReturnType<typeof ov> } = {};
  applyDraftToState(
    { ...TRT, client: 'E2E', description: 'p', projectNumber: '9999997', revision: '0', revisionLabel: '', docTypeName: '' } as unknown as OmBuilderContext,
    { fields: { s1_1: 'x' }, customSections: JSON.parse(JSON.stringify(st.customs)), sectionOverrides: JSON.parse(JSON.stringify(ov(st))), ctx: { ...TRT } } as unknown as LoadedDraft,
    {
      setFields: () => {}, setMediaMap: () => {}, setCover: () => {}, setRevisionRows: () => {}, setCtx: () => {},
      setCustomSections: (v: St['customs']) => (out.customs = v), setSectionOverrides: (v: ReturnType<typeof ov>) => (out.ov = v),
    } as never
  );
  return { customs: out.customs || {}, hidden: out.ov?.hidden || [], numbers: out.ov?.numbers || {} };
}
const page = (id: string, title: string, at: { insertBefore?: string; insertAfter?: string }) =>
  ({ id, sectionNum: '0', title, content: 'Body ' + title, level: 1, page: true, ...at }) as CustomSection;
const withPages = (st: St, pages: CustomSection[]): St => ({ ...st, customs: rebucketCustomSections({ ...st.customs, 0: [...(st.customs[0] || []), ...pages] }) });
const pg = (st: St, id: string) => flat(st.customs).find((s) => s.id === id)!;
const strip = (x: string) => x.replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
function html(st: St) {
  const fields = Object.fromEntries(tpl.fixed.map(([id]) => [id, 'Body ' + id]));
  return buildOmDocumentHtml({ ctx: TRT, cover: emptyCover(), revisionRows: [], fields, fixed: tpl.fixed, customSections: st.customs, mediaMap: {}, sectionOverrides: ov(st) } as never);
}
/** Headings printed just before and after the page title, and how many times the title prints. */
function around(st: St, title: string) {
  const b = html(st).slice(html(st).indexOf('<div class="om-body"'));
  const i = b.indexOf('>' + title + '<');
  expect(i).toBeGreaterThan(0);
  const heads = [...b.matchAll(/<h([234])\b[^>]*>([\s\S]*?)<\/h\1>/g)].map((m) => ({ at: m.index!, t: strip(m[2]).replace(/^Section /, '') }));
  return { prev: heads.filter((x) => x.at < i).at(-1)?.t || '(start)', next: heads.find((x) => x.at > i)?.t || '(end)', n: b.split('>' + title + '<').length - 1 };
}
const base = () => reopen({ customs: {}, hidden: [], numbers: {} });
const HMI = '11.0 HMI Screenshots and Navigation';

const delC = (st: St, major: number, id: string) => apply(st, deleteCustomEdit(tpl.fixed, es(st), { major, id }));
const majorOf = (st: St, id: string) => Number(Object.entries(st.customs).find(([, l]) => l.some((s) => s.id === id))![0]);

describe('S1: a page stored at a custom id follows when that custom is deleted', () => {
  // CMAJ 13 with pages, delete Section 1 (CMAJ 12; pages store its id), then delete CMAJ.
  const setup = () => {
    let st = addMajor(base(), 'CMAJ');
    st = withPages(st, [page('pgB', 'PBCM', { insertBefore: '13' }), page('pgA', 'PACM', { insertAfter: '13' })]);
    st = hide(st, idsForMajor(tpl.fixed, 1));
    const c = flat(st.customs).find((s) => s.title === 'CMAJ')!;
    expect(pg(st, 'pgB').insertBefore).toBe(c.id);
    expect(pg(st, 'pgA').insertAfter).toBe(c.id);
    return { st: delC(st, majorOf(st, c.id), c.id), c };
  };
  it('page before the deleted custom major (none follows): goes after the previous section still shown (template major 12, shown 11.0)', () => {
    const { st } = setup();
    expect(pg(st, 'pgB').insertBefore).toBeUndefined();
    expect(pg(st, 'pgB').insertAfter).toBe('12');
    expect(around(st, 'PBCM')).toMatchObject({ prev: HMI, n: 1 });
  });
  it('page after the deleted custom major: goes after the previous section still shown', () => {
    const { st } = setup();
    expect(pg(st, 'pgA').insertAfter).toBe('12');
    expect(around(st, 'PACM')).toMatchObject({ prev: HMI, n: 1 });
  });
  it('a page before a custom subsection stored by id goes before the next section when the custom is deleted', () => {
    const e = addCustomEdit(tpl.fixed, es(base()), { major: 5, contextNum: '5.2', level: 2, title: 'CSUB', content: 'x' });
    if ('refused' in e) throw new Error('refused');
    let st = apply(base(), e);
    const cs = flat(st.customs).find((x) => x.title === 'CSUB')!;
    st = withPages(st, [page('pgS', 'PBS', { insertBefore: cs.id })]);
    expect(around(st, 'PBS').next).toBe(cs.sectionNum + ' CSUB');
    const prevHead = around(st, 'PBS').prev;
    st = delC(st, majorOf(st, cs.id), cs.id);
    const now = pg(st, 'pgS');
    expect(now.insertBefore).toMatch(/^\d+(\.\d+)*$/);
    expect(around(st, 'PBS')).toMatchObject({ prev: prevHead, n: 1 });
    expect(around(st, 'PBS').next).not.toContain('CSUB');
    expect(around(st, 'PBS').next).not.toBe('(end)');
  });
});

describe('S2: an unknown id in insertBefore is kept on reopen, like an unknown number', () => {
  it('migrateCustoms keeps an unknown id and an unknown number; "front" and junk still load as front pages', () => {
    const m = migrateCustoms({ 0: [page('p1', 'A', { insertBefore: 'c-gone-456' }), page('p2', 'B', { insertBefore: '5.99' }), page('p3', 'C', { insertBefore: 'front' }), page('p4', 'D', { insertBefore: '5 .3!' })] });
    const got = Object.fromEntries(flat(m).map((s) => [s.id, [s.insertBefore, s.insertAfter]]));
    expect(got.p1).toEqual(['c-gone-456', undefined]);
    expect(got.p2).toEqual(['5.99', undefined]);
    expect(got.p3[0]).toBeUndefined();
    expect(got.p4[0]).toBeUndefined();
  });
  it('a page before an unknown id prints at the end, before and after reopen', () => {
    const st = withPages(base(), [page('pgZ', 'PZID', { insertBefore: 'c-gone-456' })]);
    expect(around(st, 'PZID')).toEqual({ prev: '12.0 HMI Screenshots and Navigation', next: '(end)', n: 1 });
    const re = reopen(st);
    expect(pg(re, 'pgZ').insertBefore).toBe('c-gone-456');
    expect(around(re, 'PZID')).toEqual({ prev: '12.0 HMI Screenshots and Navigation', next: '(end)', n: 1 });
    expect(html(re)).toBe(html(st));
  });
});

describe('N1: a page at the id of a custom major that takes the number of a deleted template major prints at it', () => {
  // Delete template major 12 (HMI): CMAJ 13 renumbers to 12 and prints as major 12 in the template-major loop.
  const setup = (at: { insertBefore?: string; insertAfter?: string }) => {
    let st = addMajor(base(), 'CMAJ');
    const c = flat(st.customs).find((s) => s.title === 'CMAJ')!;
    st = hide(st, idsForMajor(tpl.fixed, 12));
    expect(flat(st.customs).find((s) => s.id === c.id)!.sectionNum).toBe('12');
    return { st: withPages(st, [page('pgH', 'PH', at.insertBefore ? { insertBefore: c.id } : { insertAfter: c.id })]), c };
  };
  it('page before the id: right before 12.0 CMAJ, after 11.0, once', () => {
    const { st } = setup({ insertBefore: 'id' });
    expect(around(st, 'PH')).toEqual({ prev: '11.0 Mechanical and Electrical Drawings', next: '12.0 CMAJ', n: 1 });
  });
  it('page after the id: right after 12.0 CMAJ, once', () => {
    const { st } = setup({ insertAfter: 'id' });
    expect(around(st, 'PH')).toMatchObject({ prev: '12.0 CMAJ', n: 1 });
  });
});
