// @vitest-environment node
// "Page before" a section keeps its place: reopening a saved draft keeps insertBefore (it used to
// become insertAfter 'front'), print puts the page before that section, and when sections
// renumber a page placed before or after a section follows that section's new number.
import { describe, expect, it } from 'vitest';
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { applyDraftToState, migrateCustoms, type LoadedDraft, type OmBuilderContext } from '@/lib/om-builder-model';
import { emptyCover } from '@/lib/om-front-matter';
import { emptySectionOverrides } from '@/lib/om-section-overrides';
import { getOmTemplate } from '@/lib/om-template';
import { reflowSectionNumbers, insertCustomAfter, moveCustomSibling, deleteCustomAndResequence } from '@/lib/om-section-numbering';
import { zipCustomSections } from '@/lib/om-custom-buckets';
import { idsForMajor, mergeHidden } from '@/lib/om-hide-sections';
import type { CustomSection } from '@/components/OmSectionInsert';

type Ctx = Parameters<typeof buildOmDocumentHtml>[0]['ctx'];
type Tpl = ReturnType<typeof getOmTemplate>;
type St = { customs: Record<number, CustomSection[]>; hidden: string[]; numbers: Record<string, string> };

const TRT = { projectType: 'TRT', docType: 'OMM', wetTemplateId: 'plh-goby', documentNumber: 'MCI-TRT-9999997-OMM-REV0' } as Ctx;
const PS = { projectType: 'PS', docType: 'OMM', psTemplateId: 'ps-go-by', documentNumber: 'MCI-PS-9999997-OMM-REV0' } as Ctx;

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
function move(tpl: Tpl, st: St, id: string, dir: -1 | 1): St {
  const r = moveCustomSibling({ id, dir, fixed: tpl.fixed, customs: flat(st.customs), numberOverrides: st.numbers, hiddenIds: st.hidden })!;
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

describe('migrateCustoms keeps a page before a section', () => {
  it('a stored page with insertBefore keeps it and gets no insertAfter', () => {
    const out = migrateCustoms({ 0: [{ id: 'pg1', sectionNum: '0', title: 'Notice', content: 'x', level: 1, page: true, insertBefore: '3' }] });
    expect(out[0][0]).toEqual({ id: 'pg1', sectionNum: '0', title: 'Notice', content: 'x', level: 1, page: true, insertBefore: '3' });
    expect('insertAfter' in out[0][0] && out[0][0].insertAfter !== undefined).toBe(false);
  });

  it('drafts without insertBefore load exactly as before', () => {
    const stored = {
      0: [
        { id: 'pgA', sectionNum: '0', title: 'Front', content: 'a', level: 1, page: true, insertAfter: 'front' },
        { id: 'pgB', sectionNum: '0', title: 'After', content: 'b', level: 1, page: true, insertAfter: '5.3' },
        { id: 'pgC', sectionNum: '0', title: '', content: 'c', level: 1 },
      ],
      5: [
        { id: 'c1', sectionNum: '5.15', title: 'Custom', content: 'd', level: 2, insertAfter: '5.14' },
        { id: 'b1', sectionNum: '5.3', title: '', content: 'e', level: 2, insertAfter: '5.3', box: true },
      ],
    };
    const out = migrateCustoms(JSON.parse(JSON.stringify(stored)));
    const json = JSON.parse(JSON.stringify(out));
    expect(json).toEqual({
      0: [
        { id: 'pgA', sectionNum: '0', title: 'Front', content: 'a', level: 1, insertAfter: 'front', page: true },
        { id: 'pgB', sectionNum: '0', title: 'After', content: 'b', level: 1, insertAfter: '5.3', page: true },
        { id: 'pgC', sectionNum: '0', title: '', content: 'c', level: 1, insertAfter: 'front', page: true },
      ],
      5: [
        { id: 'c1', sectionNum: '5.15', title: 'Custom', content: 'd', level: 2, insertAfter: '5.14' },
        { id: 'b1', sectionNum: '5.3', title: '', content: 'e', level: 2, insertAfter: '5.3', box: true, align: 'left', border: true },
      ],
    });
    expect(JSON.stringify(out)).not.toContain('insertBefore');
  });

  it('insertBefore on a non-page custom is not carried', () => {
    const out = migrateCustoms({ 5: [{ id: 'c1', sectionNum: '5.15', title: 'C', content: '', level: 2, insertBefore: '5.3' }] });
    expect(out[5][0].insertBefore).toBeUndefined();
  });
});

describe('save, reopen, save keeps the page and its printed place', () => {
  for (const [c, M] of [[TRT, 5], [PS, 4]] as const) {
    it(`${c.projectType}: page before ${M}.3, before major ${M}, after ${M}.3 and at the front`, () => {
      const st = withPages(reopen(c, { customs: {}, hidden: [], numbers: {} }), [
        page('pgF', 'PFRONT', { insertAfter: 'front' }),
        page('pgM', 'PB5', { insertBefore: String(M) }),
        page('pgS', 'PB53', { insertBefore: `${M}.3` }),
        page('pgA', 'PA53', { insertAfter: `${M}.3` }),
      ]);
      const tpl = tplOf(c);
      const t = (id: string) => tpl.fixed.find(([fid]) => fid === id)![3];
      const live = { f: around(c, st, 'PFRONT'), m: around(c, st, 'PB5'), s: around(c, st, 'PB53'), a: around(c, st, 'PA53') };
      expect(live.f).toEqual({ prev: '(start)', next: expect.stringMatching(/^1\.0 /) });
      expect(live.m.next).toBe(`${M}.0 ` + t(`s${M}`));
      expect(live.s.next).toBe(`${M}.3 ` + t(`s${M}_3`));
      expect(live.s.prev).toBe(`${M}.2 ` + t(`s${M}_2`));
      expect(live.a.prev).toBe(`${M}.3 ` + t(`s${M}_3`));
      // A page before a numbered subsection is a page of its own: the section starts on the next page.
      const h = html(c, st);
      const div = (title: string) => {
        const at = h.lastIndexOf('<div class="om-solo-page', h.indexOf('>' + title + '<'));
        return /^<div class="([^"]*)"/.exec(h.slice(at))?.[1];
      };
      expect(div('PB53')).toBe('om-solo-page om-solo-page-mid');
      expect(div('PA53')).toBe('om-solo-page om-solo-page-mid');
      expect(div('PB5')).toBe('om-solo-page');
      expect(div('PFRONT')).toBe('om-solo-page');

      const once = reopen(c, st);
      const twice = reopen(c, JSON.parse(JSON.stringify(once)));
      for (const s of [once, twice]) {
        expect(anchors(s, 'pgM')).toEqual({ insertBefore: String(M), insertAfter: undefined });
        expect(anchors(s, 'pgS')).toEqual({ insertBefore: `${M}.3`, insertAfter: undefined });
        expect(anchors(s, 'pgA')).toEqual({ insertBefore: undefined, insertAfter: `${M}.3` });
        expect(anchors(s, 'pgF')).toEqual({ insertBefore: undefined, insertAfter: 'front' });
        expect(html(c, s)).toBe(html(c, st));
      }
    });
  }
});

describe('renumbering moves a page with its section', () => {
  const tpl = tplOf(TRT);
  const base = () =>
    withPages(reopen(TRT, { customs: {}, hidden: [], numbers: {} }), [
      page('pgS', 'PB53', { insertBefore: '5.3' }),
      page('pgA', 'PA53', { insertAfter: '5.3' }),
      page('pgM', 'PB5', { insertBefore: '5' }),
    ]);
  const placed = (st: St, num: string) => {
    expect(anchors(st, 'pgS')).toEqual({ insertBefore: num, insertAfter: undefined });
    expect(anchors(st, 'pgA')).toEqual({ insertBefore: undefined, insertAfter: num });
    expect(around(TRT, st, 'PB53').next).toBe(`${num} Preventative Maintenance`);
    expect(around(TRT, st, 'PA53').prev).toBe(`${num} Preventative Maintenance`);
    // and after save + reopen
    const re = reopen(TRT, st);
    expect(anchors(re, 'pgS').insertBefore).toBe(num);
    expect(html(TRT, re)).toBe(html(TRT, st));
  };

  it('inserting a section ahead of it', () => {
    const st = add(tpl, base(), 5, '5.1', 'New C');
    placed(st, '5.4');
    expect(anchors(st, 'pgM').insertBefore).toBe('5');
  });

  it('removing a section ahead of it, and a whole major ahead of it', () => {
    const st = hide(tpl, base(), ['s5_2']);
    placed(st, '5.2');
    const st2 = hide(tpl, st, idsForMajor(tpl.fixed, 1));
    placed(st2, '4.2');
    // template major anchors stay template numbers (the canvas and print read them that way)
    expect(anchors(st2, 'pgM').insertBefore).toBe('5');
    expect(around(TRT, st2, 'PB5').next).toBe('4.0 General Maintenance');
  });

  it('moving and deleting a custom section ahead of it', () => {
    const st = add(tpl, base(), 5, '5.1', 'New C');
    const c = flat(st.customs).find((s) => s.title === 'New C')!;
    expect(c.sectionNum).toBe('5.2');
    const moved = move(tpl, st, c.id, 1);
    expect(flat(moved.customs).find((s) => s.id === c.id)!.sectionNum).toBe('5.3');
    placed(moved, '5.4');
    const moved2 = move(tpl, moved, c.id, 1);
    expect(flat(moved2.customs).find((s) => s.id === c.id)!.sectionNum).toBe('5.4');
    placed(moved2, '5.3');
    const gone = del(tpl, moved2, 5, c.id);
    placed(gone, '5.3');
  });

  it('a page before a custom section follows the custom when it moves', () => {
    const st = add(tpl, base(), 5, '5.1', 'New C');
    const c = flat(st.customs).find((s) => s.title === 'New C')!;
    const withC = withPages(st, [page('pgC', 'PBC', { insertBefore: c.sectionNum })]);
    expect(around(TRT, withC, 'PBC').next).toBe('5.2 New C');
    const moved = move(tpl, withC, c.id, 1);
    // r3: once the custom's number changes the page stores the custom's id (custom keys never collide with template numbers)
    expect(anchors(moved, 'pgC').insertBefore).toBe(c.id);
    expect(around(TRT, moved, 'PBC').next).toBe('5.3 New C');
    const re = reopen(TRT, moved);
    expect(anchors(re, 'pgC').insertBefore).toBe(c.id);
    expect(html(TRT, re)).toBe(html(TRT, moved));
  });

  it('a page whose own section is removed moves to the nearest section still shown', () => {
    const st = hide(tpl, base(), ['s5_3']);
    expect(anchors(st, 'pgS').insertBefore).toBe('5.3');
    expect(around(TRT, st, 'PB53').next).toBe('5.3 ' + tpl.fixed.find(([f]) => f === 's5_4')![3]);
    expect(anchors(st, 'pgA').insertAfter).toBe('5.2');
  });

  it('zip without the numbers before the change leaves pages as they are', () => {
    const st = base();
    const f = reflowSectionNumbers(tpl.fixed, flat(st.customs), st.numbers, ['s5_2'], tpl.parentHeadings);
    const z = zipCustomSections(st.customs, f.customs, { fixed: tpl.fixed, numberOverrides: f.numberOverrides, hiddenIds: ['s5_2'] });
    expect(z[0]).toEqual(st.customs[0]);
  });
});
