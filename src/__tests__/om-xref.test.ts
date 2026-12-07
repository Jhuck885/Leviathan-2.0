// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { createHash } from 'crypto';
import { asMainWetColors } from './fixtures/wet-main-colors';
import { asMainLinkText } from './fixtures/main-link-text';
import { baselineCases } from './fixtures/xref-baseline-cases';
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { emptyCover, defaultRevisionRows } from '@/lib/om-front-matter';
import { emptySectionOverrides, type SectionOverrides } from '@/lib/om-section-overrides';
import { getOmTemplate } from '@/lib/om-template';
import { deleteCustomAndResequence, insertCustomAfter, reflowSectionNumbers } from '@/lib/om-section-numbering';
import { idsForMajor } from '@/lib/om-hide-sections';
import {
  applyRichStyle,
  canonicalizeRichText,
  displayLineHtml,
  formatRichText,
  serializeLineEl,
  stripRichMarkers,
} from '@/lib/om-rich-text';
import {
  XREF_MISSING_TEXT,
  countMissingXrefs,
  listXrefTargets,
  missingXrefNotice,
  resolveXref,
  templateParentForDisplay,
  xrefAnchorId,
  type XrefModel,
} from '@/lib/om-xref';
import { sanitizePrintForAcrobat } from '@/lib/om-print-acrobat';
import type { CustomSection } from '@/components/OmSectionInsert';

type Opts = Parameters<typeof buildOmDocumentHtml>[0];
type Ctx = Opts['ctx'];

const sha = (s: string) => createHash('sha256').update(asMainLinkText(asMainWetColors(s))).digest('hex');

// Taken by running fixtures/xref-baseline-cases.ts on main (3afe9ad and 2ea4dda give the same values).
const MAIN_HASHES: Record<string, string> = {
  // Re-baselined for the white three-column legend and original icons, then for the original legend order (WARNING, CAUTION, NOTE, DANGER), label NOTE and wording.
  // Re-baselined 2026-12-04 for DANGER at the top of the legend (DANGER, WARNING, CAUTION, NOTE) and VERT's new default definitions; with the old order and wording the earlier hashes return.
  // Alert label column is 96px (was 158px); with SAFETY_LABEL_COL_PX at 158 the earlier hashes return.
  // Revision page now prints its tables like any other table; stubbing that page on main and this branch gives identical hashes, so nothing else changed.
  psStock: '50bdd49e28fecd07f86fe694ab5d163e18e647747f0d852d0cc7669521f149a4',
  // Stores one number (s3_2). A saved map reflows like 5c6ba18, so the repeated-text custom is numbered with the book.
  psRich: '8fc6be77995e041943b8a7f99f1b55a8c52cb54f73e6b54a9be65573bafd2c28',
  trtStock: '6e33d626931345bd89676a470449f7462adedbd70984841b2360696f7a7123af',
  trtCustom11OverHidden11: '54390572cd69ca3f83693de759feb926d31abfc0880ae6321e7bb050af6e8a17',
  wsp: '3452d70927356fc118311b995034af8de23627be0951f6460aa3bef4d9816e31', // empty majors print (WSP densify; phantom 7 still skipped when empty),
  richFormat: '41a31363308015d70c1e6ca949a98f940bfefaf80ec7ee3e728ac364d599aa26',
  richDisplay: '6c41775e671a0a57aff386dfb2be288bf90a8c038cdf30709d5268cf3f243416',
};

const ps = {
  documentNumber: 'MCI-PS-9999997-OMM-REV0',
  projectType: 'PS',
  projectNumber: '9999997',
  docType: 'OMM',
  psTemplateId: 'ps-go-by',
} as Ctx;
const trt = { ...ps, documentNumber: 'MCI-TRT-9999997-OMM-REV0', projectType: 'TRT', wetTemplateId: 'plh-goby' } as Ctx;

function exportHtml(
  ctx: Ctx,
  fields: Record<string, string>,
  customSections: Record<number, CustomSection[]> = {},
  overrides: SectionOverrides = emptySectionOverrides()
): string {
  const tpl = getOmTemplate(ctx.projectType, { wetTemplateId: ctx.wetTemplateId, psTemplateId: ctx.psTemplateId, documentNumber: ctx.documentNumber });
  return buildOmDocumentHtml({
    ctx,
    cover: emptyCover(),
    revisionRows: defaultRevisionRows(ctx),
    fields,
    fixed: tpl.fixed,
    customSections,
    mediaMap: {},
    sectionOverrides: overrides,
  });
}

function modelOf(ctx: Ctx, customSections: Record<number, CustomSection[]> = {}, overrides = emptySectionOverrides()): XrefModel {
  const tpl = getOmTemplate(ctx.projectType, { wetTemplateId: ctx.wetTemplateId, psTemplateId: ctx.psTemplateId });
  return { fixed: tpl.fixed, customSections, overrides, parentHeadings: tpl.parentHeadings };
}

function headingNum(html: string, anchor: string): string {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const span = doc.getElementById(anchor);
  const h = span?.closest('h2, h3, h4');
  return h ? (h.textContent || '').match(/^Section (\S+)/)?.[1] || '' : '';
}

function xrefLinks(html: string) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  return [...doc.querySelectorAll('a.om-xref')].map((a) => ({ href: a.getAttribute('href') || '', text: a.textContent || '' }));
}

describe('manuals without cross-references', () => {
  it('render byte-identical to main (sha256)', () => {
    const cases = baselineCases();
    expect(Object.keys(cases).sort()).toEqual(Object.keys(MAIN_HASHES).sort());
    Object.entries(cases).forEach(([name, html]) => {
      expect(sha(html), name).toBe(MAIN_HASHES[name]);
    });
    expect(cases.psRich).toContain('Custom Six');
    expect(cases.trtCustom11OverHidden11).toContain('Custom Eleven');
  });
});

describe('{xref:} token in rich text', () => {
  it('is left alone by the run parser and keeps underscores', () => {
    const raw = 'See {xref:s3_1} and {xref:s4_1}.';
    expect(canonicalizeRichText(raw)).toBe(raw);
    expect(stripRichMarkers(raw)).toBe(raw);
    const html = formatRichText(raw, { xref: (id) => `[${id}]` });
    expect(html).toContain('See [s3_1] and [s4_1].');
    expect(html).not.toContain('<em');
  });

  it('round-trips through the editor chip, also inside bold', () => {
    const raw = 'Go to {b}{xref:s3_1}{/b} then {xref:parent:1.3}.';
    const el = document.createElement('div');
    el.innerHTML = displayLineHtml(raw);
    const chips = el.querySelectorAll('[data-xref]');
    expect(chips).toHaveLength(2);
    expect(chips[0].getAttribute('contenteditable')).toBe('false');
    expect(chips[0].textContent).toBe('{xref:s3_1}');
    expect(serializeLineEl(el)).toBe(canonicalizeRichText(raw));
    expect(el.textContent).toBe(stripRichMarkers(raw));
  });

  it('a style over part of the token covers the whole token', () => {
    const raw = 'ab {xref:s3_1} cd';
    expect(applyRichStyle(raw, 0, 6, 'b')).toBe('{b}ab {xref:s3_1}{/b} cd');
    expect(applyRichStyle(raw, 8, 17, 'i')).toBe('ab {i}{xref:s3_1} cd{/i}');
  });

  it('stays literal inside a link label (no link inside a link)', () => {
    const raw = 'Read [see {xref:s3_1}](https://example.com/a) and {xref:s4_2}.';
    const html = formatRichText(raw, { xref: (id) => `<a class="om-xref" href="#${id}">X</a>` });
    const doc = new DOMParser().parseFromString(html, 'text/html');
    expect(doc.querySelectorAll('a a')).toHaveLength(0);
    const link = doc.querySelector('a.om-link');
    expect(link?.textContent).toBe('see {xref:s3_1}');
    expect([...doc.querySelectorAll('a.om-xref')].map((a) => a.getAttribute('href'))).toEqual(['#s4_2']);
    const ex = exportHtml(ps, { s1_1: raw, s3_1: 'Body', s4_2: 'Body' });
    const exDoc = new DOMParser().parseFromString(ex, 'text/html');
    expect(exDoc.querySelectorAll('a a')).toHaveLength(0);
    expect(xrefLinks(ex)).toEqual([{ href: '#' + xrefAnchorId('s4_2'), text: 'Section 4.2' }]);
    const el = document.createElement('div');
    el.innerHTML = displayLineHtml(raw);
    expect(el.querySelectorAll('[data-xref]')).toHaveLength(1);
    expect(serializeLineEl(el)).toBe(canonicalizeRichText(raw));
  });

  it('an element with an invalid data-xref keeps its text', () => {
    const el = document.createElement('div');
    el.innerHTML = 'a <span data-xref="bad id">kept</span> b';
    expect(serializeLineEl(el)).toBe('a kept b');
  });

  it('only valid ids make a token; a typed #om-x link is still refused', () => {
    const html = formatRichText('{xref:a"b} {xref:a b} [x](#om-x-s3) <!--om-xref:s3-->', { xref: () => 'TOKEN' });
    expect(html).not.toContain('TOKEN');
    expect(html).not.toContain('href="#om-x');
    expect(html).toContain('[x](#om-x-s3)');
    expect(html).toContain('&lt;!--om-xref:s3--&gt;');
  });
});

describe('resolver', () => {
  it('follows number overrides, majors and parents', () => {
    const tpl = getOmTemplate('PS', { psTemplateId: 'ps-go-by' });
    const ins = insertCustomAfter({ major: 3, contextNum: '3.1', level: 2, title: 'New', fixed: tpl.fixed, customs: [], numberOverrides: {} });
    const overrides = { ...emptySectionOverrides(), numbers: ins.numberOverrides };
    const m = modelOf(ps, { 3: ins.customs }, overrides);
    expect(resolveXref('s3_2', m)).toMatchObject({ state: 'ok', num: '3.3', label: 'Section 3.3' });
    const html = exportHtml(ps, { s1_1: '{xref:s3_2}', s3_2: 'Body' }, { 3: ins.customs }, overrides);
    expect(xrefLinks(html)).toEqual([{ href: '#' + xrefAnchorId('s3_2'), text: 'Section 3.3' }]);
    expect(resolveXref('s11', m)).toMatchObject({ state: 'ok', label: 'Section 11.0' });
    expect(resolveXref('parent:1.3', m)).toMatchObject({ state: 'ok', label: 'Section 1.3', title: 'Safety Information' });
  });

  it('major number with an earlier major hidden matches the export', () => {
    const tpl = getOmTemplate('PS', { psTemplateId: 'ps-go-by' });
    const hidden = idsForMajor(tpl.fixed, 2);
    const raw = { ...emptySectionOverrides(), hidden };
    const healed = { ...raw, numbers: reflowSectionNumbers(tpl.fixed, [], {}, hidden, tpl.parentHeadings).numberOverrides };
    for (const overrides of [raw, healed]) {
      const m = modelOf(ps, {}, overrides);
      expect(resolveXref('s3', m).label).toBe('Section 2.0');
      expect(listXrefTargets(m).find((t) => t.id === 's3')?.num).toBe('2');
      const html = exportHtml(ps, { s1_1: '{xref:s3}', s3: 'Body' }, {}, overrides);
      expect(xrefLinks(html)).toEqual([{ href: '#' + xrefAnchorId('s3'), text: 'Section 2.0' }]);
      expect(headingNum(html, xrefAnchorId('s3'))).toBe('2.0');
    }
  });

  it('parent ids use the template number when majors are renumbered', () => {
    const wet = getOmTemplate('TRT', { wetTemplateId: 'plh-goby' });
    const hidden3 = idsForMajor(wet.fixed, 3);
    const healed3 = { ...emptySectionOverrides(), hidden: hidden3, numbers: reflowSectionNumbers(wet.fixed, [], {}, hidden3, wet.parentHeadings).numberOverrides };
    expect(templateParentForDisplay('3.1', wet.fixed, healed3, wet.parentHeadings)).toBe('4.1');
    expect(templateParentForDisplay('1.3', wet.fixed, healed3, wet.parentHeadings)).toBe('1.3');
    expect(resolveXref('parent:4.1', modelOf(trt, {}, healed3)).label).toBe('Section 3.1');

    // PS with major 1 hidden: a custom 1.3.1 under the new major 1 prints a "1.3" parent
    // heading; it is not template parent 1.3 (hidden), so a reference to that stays missing.
    const tpl = getOmTemplate('PS', { psTemplateId: 'ps-go-by' });
    const hidden = idsForMajor(tpl.fixed, 1);
    const customs: CustomSection[] = [{ id: 'cX', sectionNum: '2.3.1', title: 'Custom', content: 'x', level: 3 }];
    const flowed = reflowSectionNumbers(tpl.fixed, customs, {}, hidden, tpl.parentHeadings);
    const overrides = { ...emptySectionOverrides(), hidden, numbers: flowed.numberOverrides };
    const html = exportHtml(ps, { s2_1: '{xref:parent:1.3} {xref:cX}' }, { 2: flowed.customs as CustomSection[] }, overrides);
    expect(resolveXref('parent:1.3', modelOf(ps, { 2: flowed.customs as CustomSection[] }, overrides)).state).toBe('hidden');
    expect(xrefLinks(html)).toEqual([{ href: '#' + xrefAnchorId('cX'), text: 'Section 1.3.1' }]);
    expect(countMissingXrefs(html)).toBe(1);
    expect(html).not.toContain(xrefAnchorId('parent:1.3'));
  });

  it('hidden and deleted', () => {
    const m = modelOf(ps, {}, { ...emptySectionOverrides(), hidden: ['s3_1', 's5', 's5_1'] });
    expect(resolveXref('s3_1', m).state).toBe('hidden');
    expect(resolveXref('s5_1', m).state).toBe('hidden');
    expect(resolveXref('c999', m)).toMatchObject({ state: 'missing', label: 'Section ?' });
    const ids = listXrefTargets(m).map((t) => t.id);
    expect(ids).not.toContain('s3_1');
    expect(ids).toContain('s3_2');
    expect(ids.indexOf('s1')).toBeLessThan(ids.indexOf('s1_1'));
  });

  it('custom number updates after an earlier sibling is deleted', () => {
    const tpl = getOmTemplate('PS', { psTemplateId: 'ps-go-by' });
    const customs: CustomSection[] = [
      { id: 'cA', sectionNum: '3.6', title: 'A', content: '', level: 2 },
      { id: 'cB', sectionNum: '3.7', title: 'B', content: '', level: 2 },
    ];
    expect(resolveXref('cB', modelOf(ps, { 3: customs })).label).toBe('Section 3.7');
    const after = deleteCustomAndResequence({ major: 3, idToDelete: 'cA', fixed: tpl.fixed, customs, numberOverrides: {} });
    const m = modelOf(ps, { 3: after.customs }, { ...emptySectionOverrides(), numbers: after.numberOverrides });
    expect(resolveXref('cB', m).label).toBe('Section 3.6');
    expect(resolveXref('cA', m).state).toBe('missing');
  });
});

describe('export HTML', () => {
  const fields = {
    s1_1: 'See {xref:s3_1}, {xref:s11}, {xref:parent:1.3} and {xref:c11}.',
    s3_1: 'Start-up text.',
    s11: 'Appendix text.',
  };

  it('links to the printed heading, with the heading number as text', () => {
    const html = exportHtml(ps, fields);
    const links = xrefLinks(html);
    expect(links.map((l) => l.href)).toEqual(['#' + xrefAnchorId('s3_1'), '#' + xrefAnchorId('s11'), '#' + xrefAnchorId('parent:1.3')]);
    links.forEach((l) => {
      expect(l.text).toBe('Section ' + headingNum(html, l.href.slice(1)));
    });
    expect(links.map((l) => l.text)).toEqual(['Section 3.1', 'Section 11.0', 'Section 1.3']);
    expect(html).toContain(`<span class="om-xref-missing">${XREF_MISSING_TEXT}</span>`);
    expect(countMissingXrefs(html)).toBe(1);
    expect(html.match(/id="om-x-/g)).toHaveLength(3);
    expect(html).not.toMatch(/<!--om-x/);
  });

  it('editor resolver agrees with the export for printed targets', () => {
    const overrides = { ...emptySectionOverrides(), numbers: { s3_1: '3.1' } };
    const html = exportHtml(ps, fields, {}, overrides);
    const m = modelOf(ps, {}, overrides);
    xrefLinks(html).forEach((l) => {
      const id = ['s3_1', 's11', 'parent:1.3'].find((x) => '#' + xrefAnchorId(x) === l.href) as string;
      expect(resolveXref(id, m).label).toBe(l.text);
    });
  });

  it('hidden and deleted targets print plain text with no anchor; empty fixed still links (always-emit)', () => {
    // Empty fixed s4_4 still emits its heading, so {xref:s4_4} stays a live link.
    const html = exportHtml(ps, { ...fields, s4_4: '', s1_2: 'Ref {xref:s4_4}.' }, {}, { ...emptySectionOverrides(), hidden: ['s3_1', 's11'] });
    expect(xrefLinks(html).map((l) => l.text).sort()).toEqual(['Section 1.3', 'Section 4.4'].sort());
    expect(countMissingXrefs(html)).toBe(3);
    expect(html).not.toContain(xrefAnchorId('s3_1'));
    expect(html).not.toContain(xrefAnchorId('s11'));
    expect(html).toContain(xrefAnchorId('s4_4'));
    expect(missingXrefNotice(3)).toBe('3 cross-references point to sections that are hidden, deleted or not printed. They print as "[missing section reference]".');
    expect(missingXrefNotice(0)).toBe('');
  });

  it('custom 11 over a hidden fixed 11 points at the custom section', () => {
    const html = exportHtml(
      trt,
      { s1_1: 'See {xref:c11} and {xref:s11}.' },
      { 11: [{ id: 'c11', sectionNum: '11', title: 'Custom Eleven', content: 'Body', level: 1 }] },
      { ...emptySectionOverrides(), hidden: ['s11'] }
    );
    const links = xrefLinks(html);
    expect(links).toEqual([{ href: '#' + xrefAnchorId('c11'), text: 'Section 11.0' }]);
    expect(headingNum(html, xrefAnchorId('c11'))).toBe('11.0');
    expect(countMissingXrefs(html)).toBe(1);
  });

  it('heading anchors survive the print flattening', () => {
    const html = exportHtml(ps, fields);
    document.body.innerHTML = `<div id="om-root">${html}</div>`;
    sanitizePrintForAcrobat(document);
    const anchor = document.getElementById(xrefAnchorId('s3_1'));
    expect(anchor?.closest('h3')?.textContent).toMatch(/^Section 3\.1 /);
  });
});
