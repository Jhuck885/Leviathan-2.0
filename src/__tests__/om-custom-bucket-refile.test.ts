// A custom's bucket is its template major (the canvas group and emitTemplateMajor read it
// that way); its sectionNum carries the shown major. These run the builder's own calls
// (reflow + zip for a hide, insertCustomAfter + zip for an add, applyDraftToState on open).
import { describe, it, expect } from 'vitest';
import type { CustomSection } from '@/components/OmSectionInsert';
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { applyDraftToState } from '@/lib/om-builder-model';
import { emptyCover, defaultRevisionRows } from '@/lib/om-front-matter';
import { emptySectionOverrides } from '@/lib/om-section-overrides';
import { getOmTemplate } from '@/lib/om-template';
import { insertCustomAfter, reflowSectionNumbers } from '@/lib/om-section-numbering';
import { refileCustomBuckets, zipCustomSections } from '@/lib/om-custom-buckets';
import { idsForMajor, mergeHidden } from '@/lib/om-hide-sections';

type Buckets = Record<number, CustomSection[]>;
type State = { customs: Buckets; hidden: string[]; numbers: Record<string, string> };

const PS = { documentNumber: 'MCI-PS-9999997-OMM-REV0', projectType: 'PS', docType: 'OMM', psTemplateId: 'ps-go-by' };
const WSP = { documentNumber: 'MCI-PS-9999997-WSP-REV0', projectType: 'PS', docType: 'WSP', wspTemplateId: 'wsp-endurance' };
const tplOf = (c: typeof PS | typeof WSP) => getOmTemplate(c.projectType, c);
const flat = (m: Buckets) => Object.values(m).flat();

/** OmBuilder hideIds: reflow, then zip with the new numbers and hidden list. */
function hideMajor(tpl: ReturnType<typeof tplOf>, st: State, major: number): State {
  const hidden = mergeHidden(st.hidden, idsForMajor(tpl.fixed, major));
  const flowed = reflowSectionNumbers(tpl.fixed, flat(st.customs), st.numbers, hidden, tpl.parentHeadings);
  const customs = zipCustomSections(st.customs, flowed.customs, {
    fixed: tpl.fixed,
    numberOverrides: flowed.numberOverrides,
    hiddenIds: hidden,
  });
  return { customs, hidden, numbers: flowed.numberOverrides };
}

/** OmBuilder handleAddSection for a level-2/3 custom; `group` is the canvas group's template major. */
function addCustom(tpl: ReturnType<typeof tplOf>, st: State, group: number, contextNum: string, level: 2 | 3, title: string): State {
  const result = insertCustomAfter({
    major: group,
    contextNum,
    level,
    title,
    content: 'Body of ' + title,
    fixed: tpl.fixed,
    customs: flat(st.customs),
    numberOverrides: st.numbers,
    hiddenIds: st.hidden,
  });
  const customs = zipCustomSections(st.customs, result.customs, {
    fixed: tpl.fixed,
    numberOverrides: result.numberOverrides,
    hiddenIds: st.hidden,
  });
  return { ...st, customs, numbers: result.numberOverrides };
}

function render(c: typeof PS | typeof WSP, st: State) {
  const tpl = tplOf(c);
  const fields = Object.fromEntries(tpl.fixed.map(([id]) => [id, 'Body ' + id]));
  const html = buildOmDocumentHtml({
    ctx: c as never,
    cover: emptyCover(),
    revisionRows: defaultRevisionRows(c as never),
    fields,
    fixed: tpl.fixed,
    customSections: st.customs as never,
    mediaMap: {},
    sectionOverrides: { ...emptySectionOverrides(), hidden: st.hidden, numbers: st.numbers },
  });
  const k = html.indexOf('<div class="om-body"');
  const strip = (x: string) => x.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
  const body = [...html.slice(k).matchAll(/<h([234])\b[^>]*>([\s\S]*?)<\/h\1>/g)].map((m) =>
    strip(m[2]).replace(/^Section /, '')
  );
  const toc = [...html.slice(0, k).matchAll(/class="toc-num"[^>]*>([^<]*)<[\s\S]*?class="toc-title"[^>]*>([\s\S]*?)<\/span>/g)].map(
    (m) => m[1].trim() + ' ' + strip(m[2])
  );
  return { body, toc };
}

/** The major heading printed right before `heading`, and the heading after it. */
function around(body: string[], heading: string) {
  const i = body.indexOf(heading);
  expect(i, heading + ' prints').toBeGreaterThan(-1);
  const major = [...body.slice(0, i)].reverse().find((h) => /^\d+\.0 /.test(h));
  return { major, prev: body[i - 1], next: body[i + 1] };
}

/** Reopen through applyDraftToState and return the buckets it sets. */
function reopen(c: typeof PS, st: State): Buckets {
  let out: Buckets = {};
  applyDraftToState({ ...c, client: 'E2E', description: 'refile' } as never, {
    fields: { s1_1: 'x' },
    customSections: JSON.parse(JSON.stringify(st.customs)),
    sectionOverrides: { ...emptySectionOverrides(), hidden: st.hidden, numbers: st.numbers },
    ctx: { ...c },
  }, {
    setFields: () => {}, setMediaMap: () => {}, setCover: () => {}, setRevisionRows: () => {}, setCtx: () => {},
    setSectionOverrides: () => {},
    setCustomSections: (v) => { out = v; },
  });
  return out;
}

const bucketOf = (m: Buckets, title: string) =>
  Object.entries(m).find(([, list]) => list.some((s) => s.title === title))?.[0];

describe('custom sections are filed under the template major shown as their own major', () => {
  it('(a) PS: hide major 1, add a level-3 custom after the section shown as 2.2 (template 3.2)', () => {
    const tpl = tplOf(PS);
    const hidden = hideMajor(tpl, { customs: {}, hidden: [], numbers: {} }, 1);
    expect(hidden.numbers.s3).toBe('2');
    const st = addCustom(tpl, hidden, 3, '2.2', 3, 'Custom A');
    const row = flat(st.customs).find((s) => s.title === 'Custom A');
    expect(row?.sectionNum).toBe('2.2.1');
    // The canvas paints bucket 3 under the group shown as 2.
    expect(bucketOf(st.customs, 'Custom A')).toBe('3');

    const { body, toc } = render(PS, st);
    const at = around(body, '2.2.1 Custom A');
    expect(at.major).toBe('2.0 Operation and Alarms');
    expect(at.prev).toBe('2.2 Door Switch Operation');
    expect(at.next).toBe('2.3 Common Alarms');
    expect(body.filter((h) => !toc.includes(h))).toEqual([]);
    expect(body.filter((h) => /^\d+\.0 Section \d+$/.test(h))).toEqual([]);
  });

  // What main saved: bucket 2 (the shown major), which is template major 2 (shown as 1).
  const legacyA = (): State => {
    const tpl = tplOf(PS);
    const hidden = hideMajor(tpl, { customs: {}, hidden: [], numbers: {} }, 1);
    const st = addCustom(tpl, hidden, 3, '2.2', 3, 'Custom A');
    return { ...st, customs: { 2: flat(st.customs) } };
  };

  it('(a) render: a saved manual with the custom under its shown major prints it under the right major', () => {
    const at = around(render(PS, legacyA()).body, '2.2.1 Custom A');
    expect(at.major).toBe('2.0 Operation and Alarms');
    expect(at.prev).toBe('2.2 Door Switch Operation');
  });

  it('(a) load: reopening that saved manual files the custom under template major 3', () => {
    expect(bucketOf(reopen(PS, legacyA()), 'Custom A')).toBe('3');
  });

  it('(b) PS: a custom added after 2.3, then major 2 hidden, prints as 1.7.3 under 1.0 with no Section 2 heading', () => {
    const tpl = tplOf(PS);
    const added = addCustom(tpl, { customs: {}, hidden: [], numbers: {} }, 2, '2.3', 3, 'Custom B');
    expect(bucketOf(added.customs, 'Custom B')).toBe('2');
    const st = hideMajor(tpl, added, 2);
    expect(flat(st.customs).find((s) => s.title === 'Custom B')?.sectionNum).toBe('1.7.3');
    expect(bucketOf(st.customs, 'Custom B')).toBe('1');

    const { body, toc } = render(PS, st);
    const at = around(body, '1.7.3 Custom B');
    expect(at.major).toBe('1.0 Introduction');
    expect(at.prev).toBe('1.7.2 Exclusions');
    expect(at.next).toBe('2.0 Operation and Alarms');
    expect(body.filter((h) => /^\d+\.0 Section \d+$/.test(h))).toEqual([]);
    expect(body.filter((h) => h.startsWith('2.0 ')).length).toBe(1);
    expect(body.filter((h) => !toc.includes(h))).toEqual([]);
  });

  // A manual saved with the custom still in hidden bucket 2.
  const legacyB = () => {
    const tpl = tplOf(PS);
    const added = addCustom(tpl, { customs: {}, hidden: [], numbers: {} }, 2, '2.3', 3, 'Custom B');
    const st = hideMajor(tpl, added, 2);
    return { st, legacy: { ...st, customs: { 2: flat(st.customs) } } as State };
  };

  it('(b) render: the saved manual with the custom in hidden bucket 2 prints the same as a correctly filed one', () => {
    const { st, legacy } = legacyB();
    expect(render(PS, legacy).body).toEqual(render(PS, st).body);
    expect(around(render(PS, legacy).body, '1.7.3 Custom B').major).toBe('1.0 Introduction');
  });

  it('(b) load: reopening it files the custom under template major 1', () => {
    expect(bucketOf(reopen(PS, legacyB().legacy), 'Custom B')).toBe('1');
  });

  it('(c) WSP Endurance, nothing hidden: template 9 is shown as 8; a custom after 8.3 prints under 8.0', () => {
    const tpl = tplOf(WSP);
    const st0: State = { customs: {}, hidden: [], numbers: {} };
    const flowed = reflowSectionNumbers(tpl.fixed, [], {}, [], tpl.parentHeadings);
    const start: State = { ...st0, numbers: flowed.numberOverrides };
    expect(start.numbers.s9).toBe('8');
    const st = addCustom(tpl, start, 9, '8.3', 3, 'Custom C');
    expect(flat(st.customs).find((s) => s.title === 'Custom C')?.sectionNum).toBe('8.3.1');
    expect(bucketOf(st.customs, 'Custom C')).toBe('9');

    const { body, toc } = render(WSP, st);
    const at = around(body, '8.3.1 Custom C');
    expect(at.major).toMatch(/^8\.0 /);
    expect(at.prev).toMatch(/^8\.3 /);
    expect(at.next).toMatch(/^8\.4 /);
    expect(body.filter((h) => /^\d+\.0 Section \d+$/.test(h))).toEqual([]);
    expect(body.filter((h) => /^7\.0 /.test(h)).length).toBe(1);
    expect(body.filter((h) => !toc.includes(h))).toEqual([]);
  });
});

describe('refileCustomBuckets', () => {
  const fixed = getOmTemplate('PS', PS).fixed;
  const c = (id: string, sectionNum: string, extra: Partial<CustomSection> = {}): CustomSection => ({
    id, sectionNum, title: id, content: '', level: 3, ...extra,
  });

  it('returns the same map when every custom is already home', () => {
    const map: Buckets = { 2: [c('a', '2.3.1')], 0: [c('p', '0', { page: true, level: 1 })] };
    expect(refileCustomBuckets(map, { fixed, numberOverrides: {}, hiddenIds: [] })).toBe(map);
  });

  it('leaves level-1 customs, pages, text boxes and majors no visible template major is shown as', () => {
    const map: Buckets = {
      4: [c('maj', '4', { level: 1 }), c('box', '2.1', { box: true }), c('far', '14.1')],
      0: [c('p', '0', { page: true, level: 1 })],
    };
    const out = refileCustomBuckets(map, { fixed, numberOverrides: {}, hiddenIds: [] });
    expect(out).toBe(map);
  });

  it('moves a custom out of a hidden bucket to the template major shown as its major', () => {
    const hiddenIds = idsForMajor(fixed, 1);
    const numbers = reflowSectionNumbers(fixed, [], {}, hiddenIds).numberOverrides;
    const out = refileCustomBuckets({ 1: [c('x', '1.2.1')], 3: [c('y', '2.4.1')] }, { fixed, numberOverrides: numbers, hiddenIds });
    expect(out[2].map((s) => s.id)).toEqual(['x']);
    expect(out[3].map((s) => s.id)).toEqual(['y']);
    expect(out[1]).toEqual([]);
  });
});
