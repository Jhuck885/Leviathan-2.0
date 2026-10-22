// @vitest-environment node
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
import { applyDraftToState, type LoadedDraft, type OmBuilderContext } from '@/lib/om-builder-model';
import { emptyCover } from '@/lib/om-front-matter';
import { emptySectionOverrides } from '@/lib/om-section-overrides';
import { getOmTemplate } from '@/lib/om-template';
import { idsForMajor } from '@/lib/om-hide-sections';
import { addCustomEdit, builderEditState, hideSectionsEdit, zipBuilderEdit } from '@/lib/om-builder-edits';
import { isOrphanPage, pageAnchorKeys, pageAnchorNum } from '@/lib/om-page-anchors';
import { rebucketCustomSections } from '@/lib/om-custom-buckets';
import { xrefCanvasSpot } from '@/lib/om-xref';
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

describe('M1: a custom major renumbered onto a template major number keeps its pages', () => {
  const setup = () => {
    let st = addMajor(base(), 'CMAJ');
    const c = flat(st.customs).find((s) => s.title === 'CMAJ')!;
    expect(c.sectionNum).toBe('13');
    st = withPages(st, [page('pgB', 'PBCM', { insertBefore: '13' }), page('pgA', 'PACM', { insertAfter: '13' })]);
    expect(around(st, 'PBCM')).toEqual({ prev: '12.0 HMI Screenshots and Navigation', next: '13.0 CMAJ', n: 1 });
    st = hide(st, idsForMajor(tpl.fixed, 1));
    return { st, c: flat(st.customs).find((s) => s.title === 'CMAJ')! };
  };
  it('delete Section 1: CMAJ is 12, its pages store its id (not 12, which is template major 12 = shown 11.0)', () => {
    const { st, c } = setup();
    expect(c.sectionNum).toBe('12');
    expect(pg(st, 'pgB').insertBefore).toBe(c.id);
    expect(pg(st, 'pgA').insertAfter).toBe(c.id);
  });
  it('print: page before right before 12.0 CMAJ (not before 11.0 HMI), page after after it, once each', () => {
    const { st } = setup();
    expect(around(st, 'PBCM')).toEqual({ prev: HMI, next: '12.0 CMAJ', n: 1 });
    expect(around(st, 'PACM')).toMatchObject({ prev: '12.0 CMAJ', n: 1 });
  });
  it('save + reopen keeps the id and the print', () => {
    const { st, c } = setup();
    const re = reopen(st);
    expect(pg(re, 'pgB').insertBefore).toBe(c.id);
    expect(pg(re, 'pgA').insertAfter).toBe(c.id);
    expect(html(re)).toBe(html(st));
  });
  it('a page stored at the id is never an orphan, and reads as the custom number', () => {
    const { st, c } = setup();
    const keys = pageAnchorKeys(tpl.fixed, flat(st.customs), st.numbers, st.hidden);
    expect(isOrphanPage(pg(st, 'pgB'), keys)).toBe(false);
    expect(isOrphanPage(pg(st, 'pgA'), keys)).toBe(false);
    expect(pageAnchorNum(c.id, flat(st.customs))).toBe('12');
    expect(xrefCanvasSpot('pgA', { fixed: tpl.fixed, customSections: st.customs } as never)!.major).toBe(12);
  });
  it('a later delete keeps the id and the place (CMAJ 12 -> 11)', () => {
    const { st, c } = setup();
    const st2 = hide(st, idsForMajor(tpl.fixed, 2));
    expect(flat(st2.customs).find((s) => s.id === c.id)!.sectionNum).toBe('11');
    expect(pg(st2, 'pgB').insertBefore).toBe(c.id);
    expect(around(st2, 'PBCM').next).toBe('11.0 CMAJ');
  });
  it('an unchanged custom number keeps the stored number (no rewrite on unrelated edits)', () => {
    let st = addMajor(base(), 'CMAJ');
    st = withPages(st, [page('pgB', 'PBCM', { insertBefore: '13' })]);
    st = hide(st, ['s5_2']);
    expect(pg(st, 'pgB').insertBefore).toBe('13');
  });
});

describe('M1 for a custom subsection: a page after it follows by id and prints right after it', () => {
  it('custom 5.14 with Page after, delete 5.2: custom is 5.13, page stores its id, prints after 5.13 CSUB before 6.0', () => {
    const st0: St = { ...base(), customs: rebucketCustomSections({ 5: [{ id: 'cS', sectionNum: '5.14', title: 'CSUB', content: 'x', level: 2, insertAfter: '5.13' } as CustomSection], 0: [page('pgA', 'PACS', { insertAfter: '5.14' }), page('pgB', 'PBCS', { insertBefore: '5.14' })] }) };
    expect(around(st0, 'PACS')).toMatchObject({ prev: '5.14 CSUB', n: 1 });
    const st = hide(st0, ['s5_2']);
    expect(flat(st.customs).find((s) => s.id === 'cS')!.sectionNum).toBe('5.13');
    expect(pg(st, 'pgA').insertAfter).toBe('cS');
    expect(pg(st, 'pgB').insertBefore).toBe('cS');
    expect(around(st, 'PACS')).toMatchObject({ prev: '5.13 CSUB', next: '6.0 Troubleshooting Guide', n: 1 });
    expect(around(st, 'PBCS')).toMatchObject({ next: '5.13 CSUB', n: 1 });
    // a mid-document page keeps its mid-page break once stored as the id (it reads as 5.13)
    const h = html(st);
    const at = h.indexOf('>PACS<');
    expect(h.slice(h.lastIndexOf('<div class="om-solo-page', at), at)).toContain('om-solo-page-mid');
  });
});

describe('M2: a page after a parent-only heading prints at the end, as on main', () => {
  for (const num of ['5.10', '3.6', '4.2', '4.1', '1.3']) {
    it(`Page after ${num}: at the end, after the last section; an orphan for the canvas; unchanged by a delete`, () => {
      let st = withPages(base(), [page('pgP', 'PAP', { insertAfter: num })]);
      expect(around(st, 'PAP')).toMatchObject({ next: '(end)', n: 1 });
      expect(around(st, 'PAP').prev).toMatch(/^12\.0 HMI/);
      expect(isOrphanPage(pg(st, 'pgP'), pageAnchorKeys(tpl.fixed, flat(st.customs), st.numbers, st.hidden))).toBe(true);
      st = hide(st, ['s2_1']);
      expect(pg(st, 'pgP').insertAfter).toBe(num);
    });
  }
  it('Page after 5.10, delete 5.2 (the heading becomes 5.9): the page is not moved with the heading; it keeps 5.10, as main reads it', () => {
    let st = withPages(base(), [page('pgP', 'PAP', { insertAfter: '5.10' })]);
    st = hide(st, ['s5_2']);
    expect(pg(st, 'pgP').insertAfter).toBe('5.10');
    // main resolves the stored number: the section now shown as 5.10 (old 5.11) takes it
    expect(around(st, 'PAP').prev).toMatch(/^5\.10 /);
    expect(around(st, 'PAP').prev).not.toContain('Preservation');
  });
  it('a page before 5.10 is still placed (before keys keep parent-only headings)', () => {
    const st = withPages(base(), [page('pgP', 'PBP', { insertBefore: '5.10' })]);
    expect(around(st, 'PBP').next).toBe('5.10 Preservation');
  });
  it('a page after a deleted section next to a parent-only heading skips the heading (after 5.10.1 deleted -> after 5.9)', () => {
    const kids = tpl.fixed.filter(([, , n]) => n.startsWith('5.10.')).map(([id]) => id);
    let st = withPages(base(), [page('pgK', 'PAK', { insertAfter: '5.10.1' })]);
    st = hide(st, [kids[0]]);
    expect(pg(st, 'pgK').insertAfter).toBe('5.9');
  });
  it('leftover pages keep main styling: a page with no after anchor gets the page-before title, a page after 5.99 the mid-page one', () => {
    const st = withPages(base(), [page('pgU', 'PBUNK', { insertBefore: '99' }), page('pgV', 'PAUNK', { insertAfter: '5.99' })]);
    const h = html(st);
    const divOf = (t: string) => { const at = h.indexOf('>' + t + '<'); return h.slice(h.lastIndexOf('<div class="om-solo-page', at), at + 1); };
    expect(divOf('PBUNK')).toContain('<div class="om-solo-page" style="page-break-before:always;break-before:page;">');
    expect(divOf('PBUNK')).toContain('<p class="om-solo-title" style="text-align:center;font-weight:700 !important;');
    expect(divOf('PAUNK')).toContain('<div class="om-solo-page om-solo-page-mid"');
    expect(divOf('PAUNK')).toContain('<p style="text-align:center;font-weight:700;font-size:14px;');
  });
});

describe('M3: no front pre-pass; a page after custom major stored 13 (printed 12.0) prints after it', () => {
  it('custom major sectionNum 13 after deleting Section 1 (prints 12.0), Page after 13: after 12.0 CMAJ', () => {
    const st0 = hide(base(), idsForMajor(tpl.fixed, 1));
    const st: St = {
      ...st0,
      customs: rebucketCustomSections({
        ...st0.customs,
        13: [{ id: 'cM', sectionNum: '13', title: 'CMAJ', content: 'x', level: 1, insertAfter: '11' } as CustomSection],
        0: [page('pgb', 'AFTCM', { insertAfter: '13' })],
      }),
    };
    expect(around(st, 'AFTCM')).toMatchObject({ prev: '12.0 CMAJ', n: 1 });
  });
  it('an unknown anchor prints at the end, after every section (not at the front)', () => {
    const st = withPages(base(), [page('pgF', 'PFRONT', { insertAfter: 'front' }), page('pgd', 'AFTUNK', { insertAfter: '5.99' })]);
    expect(around(st, 'AFTUNK')).toMatchObject({ next: '(end)', n: 1 });
    expect(around(st, 'PFRONT').prev).toBe('(start)');
  });
});
