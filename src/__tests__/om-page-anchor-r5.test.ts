// @vitest-environment node
// PR #84 round 5: MUST a page before a custom first child (saved by id) under a
// parent-only heading with nothing of its own (3.6, 5.10) hoists above the heading like the numeric
// case; S1 a page at the id of a custom heading that print takes as a template major's heading
// (emitTemplateMajor, stored level-1 custom numbered as that major) prints at it.
// PR #84 round 4: S1 a page stored at a custom id follows when that custom is deleted;
// S2 an unknown id in insertBefore is kept on reopen (end, like '5.99'); N1 a page at the id of a custom
// heading on a template major prints at that major. Helpers as in om-page-anchor-r3.test.ts.
// (r3 header kept below for the helpers' context)
// PR #84 round 3:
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



function addAt(st: St, major: number, contextNum: string, level: 1 | 2 | 3, title: string): St {
  const e = addCustomEdit(tpl.fixed, es(st), { major, contextNum, level, title, content: 'Text ' + title });
  if ('refused' in e) throw new Error('refused ' + e.refused);
  return apply(st, e);
}

describe('MUST: a page before a custom first child under an empty parent-only heading hoists above it, saved by id or number', () => {
  for (const [parent, prevHead] of [['3.6', '3.5 Electrical Wiring Connections'], ['5.10', '5.9 Disinfecting Process']] as const) {
    const setup = () => {
      const st = addAt(base(), parseInt(parent, 10), parent, 3, 'HC');
      const c = flat(st.customs).find((s) => s.title === 'HC')!;
      expect(c.sectionNum).toBe(parent + '.1');
      return { st, c };
    };
    it(`${parent}: saved by id prints where the number does: before the ${parent} heading, after ${prevHead}`, () => {
      const { st, c } = setup();
      const byId = around(withPages(st, [page('pgH', 'PH', { insertBefore: c.id })]), 'PH');
      const byNum = around(withPages(st, [page('pgH', 'PH', { insertBefore: c.sectionNum })]), 'PH');
      expect(byNum.prev).toBe(prevHead);
      expect(byNum.next.startsWith(parent + ' ')).toBe(true);
      expect(byId).toEqual(byNum);
    });
    it(`${parent}: by id, the custom child still prints right after the heading, and the page prints once`, () => {
      const { st, c } = setup();
      const h = html(withPages(st, [page('pgH', 'PH', { insertBefore: c.id })]));
      const b = h.slice(h.indexOf('<div class="om-body"'));
      expect(b.split('>PH<').length - 1).toBe(1);
      const heads = [...b.matchAll(/<h([234])\b[^>]*>([\s\S]*?)<\/h\1>/g)].map((m) => strip(m[2]).replace(/^Section /, ''));
      const k = heads.findIndex((t) => t.startsWith(parent + ' '));
      expect(heads[k + 1]).toBe(parent + '.1 HC');
    });
  }
});

describe('S1: a page at the id of a stored level-1 custom numbered after its template major', () => {
  // A draft saved with Section 1 hidden and no number overrides (stored before renumbering), with a
  // level-1 custom in bucket 5 numbered '5'. Template major 5 shows as 4.0, so the custom is a major of
  // its own after it (5.0 CXHEAD) and every template major heading still prints, with no gap in the
  // numbers (it used to replace major 5's heading and leave 5.0 unused). Builder edits never produce this; stored drafts can.
  const setup = (at: { insertBefore?: string; insertAfter?: string }) => {
    const st: St = { customs: {}, hidden: idsForMajor(tpl.fixed, 1), numbers: {} };
    return { ...st, customs: rebucketCustomSections({ ...st.customs, 5: [{ id: 'cX5', sectionNum: '5', title: 'CXHEAD', content: 'x', level: 1 } as CustomSection], 0: [page('pgX', 'PX', at)] }) };
  };
  it('page before the id: right before that major heading, once', () => {
    const a = around(setup({ insertBefore: 'cX5' }), 'PX');
    expect(a.next).toMatch(/^5\.0 CXHEAD$/);
    expect(a.n).toBe(1);
  });
  it('page after the id: after that major, before the next major, once', () => {
    const st = setup({ insertAfter: 'cX5' });
    const a = around(st, 'PX');
    // the major after CXHEAD (template major 6, shown as 6.0)
    expect(a.next).toBe('6.0 Troubleshooting Guide');
    expect(a.n).toBe(1);
    const b = html(st);
    expect(b.indexOf('>PX<')).toBeGreaterThan(b.indexOf('CXHEAD'));
  });
});
