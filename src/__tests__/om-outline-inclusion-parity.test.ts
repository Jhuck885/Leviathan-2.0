/**
 * Outline inclusion parity: canvas TOC, nav, print TOC, and print body share one rule.
 * VERT: every section heading shows in the body — an empty fixed section still emits
 * its heading (normal style/spacing). TOC/nav list the same numbers.
 * Also pins: nav never shows the same section number twice (pre-#150 dup 1.7 regression).
 *
 * Cortex-shaped fixture: gapped numbers (no s1_7), empty s3_5 HMI as 4.5, customs bucket 12→2.
 *
 * @vitest-environment node
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { selectOmTemplate } from '@/lib/om-template-select';
import { getOmTemplate } from '@/lib/om-template';
import {
  emptySectionOverrides,
  buildEffectiveToc,
  type SectionOverrides,
} from '@/lib/om-section-overrides';
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { emptyCover } from '@/lib/om-front-matter';
import { listXrefTargets, resolveXref, type XrefModel } from '@/lib/om-xref';
import { displayDensifiedFromState } from '@/lib/om-major-headings';
import { HMI_SECTION_ID } from '@/lib/om-presets/hmi-touchscreen';
import type { CustomSection } from '@/components/OmSectionInsert';
import type { MediaMap } from '@/lib/om-media';

const FIXTURE = JSON.parse(
  readFileSync(
    join(dirname(fileURLToPath(import.meta.url)), '../fixtures/cortex-outline-inclusion.json'),
    'utf8'
  )
) as {
  numbers: Record<string, string>;
  hidden: string[];
  customs: Record<string, CustomSection[]>;
  emptyFieldIds: string[];
};

type Builder = { name: string; ctx: Record<string, unknown> };

const BUILDERS: Builder[] = [
  {
    name: 'PS',
    ctx: {
      documentNumber: 'MCI-PS-9999997-OMM-REV0',
      projectType: 'PS',
      docType: 'OMM',
      psTemplateId: 'ps-go-by',
    },
  },
  {
    name: 'FB',
    ctx: {
      documentNumber: 'MCI-FB-9999997-OMM-REV0',
      projectType: 'FB',
      docType: 'OMM',
    },
  },
  {
    name: 'WET/TRT',
    ctx: {
      documentNumber: 'MCI-TRT-9999997-OMM-REV0',
      projectType: 'TRT',
      docType: 'OMM',
      wetTemplateId: 'plh-goby',
    },
  },
  {
    name: 'CP',
    ctx: {
      documentNumber: 'MCI-CP-9999997-OMM-REV0',
      projectType: 'CP',
      docType: 'OMM',
      psTemplateId: 'cp-vms-omm',
    },
  },
  {
    name: 'ENG',
    ctx: {
      documentNumber: 'MCI-ENG-9999997-OMM-REV0',
      projectType: 'ENG',
      docType: 'OMM',
    },
  },
];

function printHeadings(html: string): { num: string; title: string }[] {
  const out: { num: string; title: string }[] = [];
  const re =
    /class="(?:om-major-heading|om-sub-heading)[^"]*"[^>]*>[\s\S]*?Section\s+([0-9]+(?:\.[0-9]+)*)\s+([^<]+)/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    out.push({ num: m[1].replace(/\.0$/, ''), title: m[2].trim() });
  }
  return out;
}

function customsRecord(): Record<number, CustomSection[]> {
  const out: Record<number, CustomSection[]> = {};
  for (const [k, list] of Object.entries(FIXTURE.customs)) {
    out[Number(k)] = list as CustomSection[];
  }
  return out;
}


function normOutlineNum(n: string): string {
  const s = String(n).trim();
  // Majors: TOC/nav store "5"; print label shows "5.0" via displaySectionNum.
  if (/^\d+$/.test(s)) return s + '.0';
  return s;
}

function hasOutlineNum(nums: string[], want: string): boolean {
  const w = normOutlineNum(want);
  return nums.some((n) => normOutlineNum(n) === w);
}

function hmiTitle(t: string) {
  return /HMI Touch Screen Interface/i.test(t);
}

/** Empty-HMI book on stock template (no Cortex renumber) — isolates inclusion. */
function emptyHmiSetup(b: Builder) {
  // Same template print uses (getOmTemplate). selectOmTemplate can differ for CP/ENG.
  const tpl = getOmTemplate(String(b.ctx.projectType || 'PS'), b.ctx as never);
  const overrides = emptySectionOverrides();
  const fields: Record<string, string> = {};
  tpl.fixed.forEach(([id]) => {
    fields[id] = id === HMI_SECTION_ID ? '' : 'Body ' + id;
  });
  const mediaMap: MediaMap = {};
  const toc = buildEffectiveToc(tpl.officialToc, tpl.fixed, overrides, {});
  const nav = listXrefTargets({
    fixed: tpl.fixed,
    customSections: {},
    overrides,
    parentHeadings: tpl.parentHeadings,
  });
  const html = buildOmDocumentHtml({
    ctx: b.ctx as never,
    cover: emptyCover(),
    revisionRows: [],
    fields,
    fixed: tpl.fixed,
    customSections: {},
    mediaMap,
    sectionOverrides: overrides,
  } as never);
  return { tpl, toc, nav, print: printHeadings(html), html };
}

/** Cortex-shaped FB book: gapped map, empty HMI as 4.5, Tech Specs at 2. */
function cortexFbSetup() {
  const ctx = {
    documentNumber: 'MCI-FB-9999997-OMM-REV0',
    projectType: 'FB',
    docType: 'OMM',
  };
  const tpl = selectOmTemplate(ctx as never);
  const customs = customsRecord();
  const overrides: SectionOverrides = {
    ...emptySectionOverrides(),
    numbers: { ...FIXTURE.numbers },
    hidden: [...(FIXTURE.hidden || [])],
  };
  const fields: Record<string, string> = {};
  tpl.fixed.forEach(([id]) => {
    fields[id] = FIXTURE.emptyFieldIds.includes(id) ? '' : 'Body ' + id;
  });
  const mediaMap: MediaMap = {};
  const densified = displayDensifiedFromState({
    tpl,
    customSections: customs,
    sectionOverrides: overrides,
  });
  const densOverrides = { ...overrides, numbers: densified.numbers };
  const toc = buildEffectiveToc(
    tpl.officialToc,
    tpl.fixed,
    densOverrides,
    densified.customSections
  );
  const nav = listXrefTargets({
    fixed: tpl.fixed,
    customSections: densified.customSections,
    overrides: densOverrides,
    parentHeadings: tpl.parentHeadings,
  } as XrefModel);
  const html = buildOmDocumentHtml({
    ctx: ctx as never,
    cover: emptyCover(),
    revisionRows: [],
    fields,
    fixed: tpl.fixed,
    customSections: customs,
    mediaMap,
    sectionOverrides: overrides,
  } as never);
  return { toc, nav, print: printHeadings(html), html, densified };
}

describe('outline inclusion parity', () => {
  for (const b of BUILDERS) {
    it(`${b.name}: nav has one entry per section number (empty-HMI book)`, () => {
      const { nav } = emptyHmiSetup(b);
      const counts = new Map<string, string[]>();
      for (const t of nav) {
        const k = String(t.num).replace(/\.0$/, '');
        if (!counts.has(k)) counts.set(k, []);
        counts.get(k)!.push(`${t.id}:${t.title}`);
      }
      const dups = [...counts.entries()].filter(([, ids]) => ids.length > 1);
      expect(dups, JSON.stringify(dups)).toEqual([]);
    });

    it(`${b.name}: empty HMI has the same number in TOC, nav, and print`, () => {
      const { toc, nav, print, tpl } = emptyHmiSetup(b);
      const hmiRow = tpl.fixed.find(([id]) => id === HMI_SECTION_ID);
      if (!hmiRow || !hmiTitle(hmiRow[3] || '')) return;
      const tocH = toc.find((e) => hmiTitle(e.title) || e.id === HMI_SECTION_ID);
      const navH = nav.find((t) => hmiTitle(t.title) || t.id === HMI_SECTION_ID);
      const printH = print.find((h) => hmiTitle(h.title));
      expect(tocH, 'TOC lists empty HMI').toBeTruthy();
      expect(navH, 'nav lists empty HMI').toBeTruthy();
      expect(printH, 'print emits empty HMI heading').toBeTruthy();
      const num = normOutlineNum(String(tocH!.num));
      expect(normOutlineNum(String(navH!.num))).toBe(num);
      expect(normOutlineNum(String(printH!.num))).toBe(num);
    });
  }

  it('builders whose template has HMI print the empty HMI heading (shared default, no projectType gate)', () => {
    let checked = 0;
    for (const b of BUILDERS) {
      const { tpl, print } = emptyHmiSetup(b);
      const hmiRow = tpl.fixed.find(([id]) => id === HMI_SECTION_ID);
      if (!hmiRow || !hmiTitle(hmiRow[3] || '')) continue;
      checked += 1;
      expect(print.some((h) => hmiTitle(h.title)), b.name).toBe(true);
    }
    expect(checked, 'expected FB/PS (at least) to carry HMI').toBeGreaterThanOrEqual(2);
  });

  it('Cortex-shaped FB: 4.4 / 4.5 HMI / 5.0 in TOC, nav, and print; no renumber; no nav dups', () => {
    const { toc, nav, print, html } = cortexFbSetup();
    expect(FIXTURE.numbers.s1_7).toBeUndefined();
    expect(FIXTURE.numbers.s1_6).toBe('1.7');
    expect(FIXTURE.numbers['parent:1.7']).toBe('1.8');
    expect(FIXTURE.numbers.s3_5).toBe('4.5');

    const counts = new Map<string, number>();
    for (const t of nav) {
      const k = String(t.num).replace(/\.0$/, '');
      counts.set(k, (counts.get(k) || 0) + 1);
    }
    expect([...counts.entries()].filter(([, c]) => c > 1)).toEqual([]);

    const tocNums = toc.map((e) => String(e.num));
    const navNums = nav.map((t) => String(t.num));
    // printHeadings strips trailing .0 from the regex capture; restore major display as 5.0
    const printNums = print.map((h) => normOutlineNum(String(h.num)));

    expect(tocNums).toContain('4.4');
    expect(tocNums).toContain('4.5');
    expect(hasOutlineNum(tocNums, '5.0')).toBe(true);
    expect(navNums).toContain('4.4');
    expect(navNums).toContain('4.5');
    expect(hasOutlineNum(navNums, '5.0')).toBe(true);
    expect(printNums).toContain('4.4');
    expect(printNums).toContain('4.5');
    expect(printNums).toContain('5.0');
    // Print body label must show Section 5.0 (displaySectionNum)
    expect(html).toMatch(/Section\s+5\.0\s+Maintenance/i);

    const i44 = printNums.indexOf('4.4');
    const i45 = printNums.indexOf('4.5');
    const i50 = printNums.indexOf('5.0');
    expect(i45).toBe(i44 + 1);
    expect(i50).toBe(i45 + 1);
    expect(print[i45].title).toMatch(/HMI Touch Screen Interface/i);

    // Empty 4.5: same heading style as 4.4; closes then major 5 follows (no body para / stacked gap).
    const style44 = html.match(/data-sec="4\.4"[^>]*style="([^"]+)"/)?.[1];
    const style45 = html.match(/data-sec="4\.5"[^>]*style="([^"]+)"/)?.[1];
    expect(style45, '4.5 heading style').toBeTruthy();
    expect(style45).toBe(style44);
    const after45 = html.match(
      /data-sec="4\.5"[^>]*>[\s\S]*?HMI Touch Screen Interface[\s\S]*?<\/h3>([\s\S]{0,120})/
    );
    expect(after45, '4.5 heading closes').toBeTruthy();
    expect(after45![1]).not.toMatch(/om-indent|om-body|<p\b/);
    expect(html).toMatch(
      /data-sec="4\.5"[\s\S]*?<\/h3><\/div><div class="om-major-section"/
    );
  });

  it('Cortex-shaped FB: xref to empty fixed 4.5 HMI resolves to the same number as TOC, nav, and print', () => {
    const { toc, nav, print } = cortexFbSetup();
    const ctx = {
      documentNumber: 'MCI-FB-9999997-OMM-REV0',
      projectType: 'FB',
      docType: 'OMM',
    };
    const tpl = selectOmTemplate(ctx as never);
    const customs = customsRecord();
    const overrides: SectionOverrides = {
      ...emptySectionOverrides(),
      numbers: { ...FIXTURE.numbers },
      hidden: [...(FIXTURE.hidden || [])],
    };
    const densified = displayDensifiedFromState({
      tpl,
      customSections: customs,
      sectionOverrides: overrides,
    });
    const densOverrides = { ...overrides, numbers: densified.numbers };
    const model: XrefModel = {
      fixed: tpl.fixed,
      customSections: densified.customSections,
      overrides: densOverrides,
      parentHeadings: tpl.parentHeadings,
    };
    // HMI_SECTION_ID is s3_5 on stock FB; Cortex map puts it at 4.5 — used to be empty-hidden.
    const resolved = resolveXref(HMI_SECTION_ID, model);
    expect(resolved.state, 'xref to empty fixed HMI must resolve').toBe('ok');
    expect(normOutlineNum(resolved.num)).toBe('4.5');
    const tocH = toc.find((e) => e.id === HMI_SECTION_ID || /HMI Touch Screen Interface/i.test(e.title));
    const navH = nav.find((t) => t.id === HMI_SECTION_ID || /HMI Touch Screen Interface/i.test(t.title));
    const printH = print.find((h) => /HMI Touch Screen Interface/i.test(h.title));
    expect(tocH).toBeTruthy();
    expect(navH).toBeTruthy();
    expect(printH).toBeTruthy();
    expect(normOutlineNum(String(tocH!.num))).toBe('4.5');
    expect(normOutlineNum(String(navH!.num))).toBe('4.5');
    expect(normOutlineNum(String(printH!.num))).toBe('4.5');
    expect(normOutlineNum(resolved.num)).toBe(normOutlineNum(String(tocH!.num)));
    expect(normOutlineNum(resolved.num)).toBe(normOutlineNum(String(navH!.num)));
    expect(normOutlineNum(resolved.num)).toBe(normOutlineNum(String(printH!.num)));
  });

  /** Stock CP VMS with every fixed field empty — empty majors 4 / 7 / 7.1 / 8 must still print. */
  function emptyCpAllFieldsSetup(hidden: string[] = []) {
    const ctx = {
      documentNumber: 'MCI-CP-9999997-OMM-REV0',
      projectType: 'CP',
      docType: 'OMM',
      psTemplateId: 'cp-vms-omm',
    };
    const tpl = getOmTemplate('CP', ctx as never);
    const overrides: SectionOverrides = {
      ...emptySectionOverrides(),
      hidden: [...hidden],
    };
    const fields: Record<string, string> = {};
    tpl.fixed.forEach(([id]) => {
      fields[id] = '';
    });
    const mediaMap: MediaMap = {};
    const toc = buildEffectiveToc(tpl.officialToc, tpl.fixed, overrides, {});
    const nav = listXrefTargets({
      fixed: tpl.fixed,
      customSections: {},
      overrides,
      parentHeadings: tpl.parentHeadings,
    });
    const html = buildOmDocumentHtml({
      ctx: ctx as never,
      cover: emptyCover(),
      revisionRows: [],
      fields,
      fixed: tpl.fixed,
      customSections: {},
      mediaMap,
      sectionOverrides: overrides,
    } as never);
    return { tpl, toc, nav, print: printHeadings(html), html };
  }

  it('CP empty book: TOC, nav, and print heading counts match; empty majors 4/7/8 emit', () => {
    const { toc, nav, print } = emptyCpAllFieldsSetup();
    const tocNums = toc.map((e) => normOutlineNum(String(e.num))).sort();
    const navNums = nav.map((t) => normOutlineNum(String(t.num))).sort();
    const printNums = print.map((h) => normOutlineNum(String(h.num))).sort();
    expect(tocNums.length, 'TOC count').toBe(navNums.length);
    expect(navNums.length, 'nav=print count').toBe(printNums.length);
    expect(tocNums).toEqual(navNums);
    expect(navNums).toEqual(printNums);
    for (const n of ['4.0', '7.0', '7.1', '8.0']) {
      expect(hasOutlineNum(tocNums, n), `TOC ${n}`).toBe(true);
      expect(hasOutlineNum(navNums, n), `nav ${n}`).toBe(true);
      expect(hasOutlineNum(printNums, n), `print ${n}`).toBe(true);
    }
  });

  it('CP: deleted section stays absent from TOC, nav, and print (counts still match)', () => {
    const { toc, nav, print } = emptyCpAllFieldsSetup(['s7_1']);
    const tocNums = toc.map((e) => normOutlineNum(String(e.num))).sort();
    const navNums = nav.map((t) => normOutlineNum(String(t.num))).sort();
    const printNums = print.map((h) => normOutlineNum(String(h.num))).sort();
    expect(tocNums).toEqual(navNums);
    expect(navNums).toEqual(printNums);
    expect(hasOutlineNum(tocNums, '7.1')).toBe(false);
    expect(hasOutlineNum(navNums, '7.1')).toBe(false);
    expect(hasOutlineNum(printNums, '7.1')).toBe(false);
    // Sibling empty majors still present
    for (const n of ['4.0', '7.0', '8.0']) {
      expect(hasOutlineNum(printNums, n), n).toBe(true);
    }
    expect(nav.some((t) => t.id === 's7_1')).toBe(false);
  });

});
