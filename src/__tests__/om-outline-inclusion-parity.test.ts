/**
 * Outline inclusion parity: TOC, nav, and print share one empty-section rule.
 * Print (renderFieldBlock) is authoritative — TOC/nav must match it, not the reverse.
 * Also pins: nav never shows the same section number twice (pre-#150 dup 1.7 regression).
 *
 * Cortex-shaped fixture: gapped numbers (no s1_7), empty s3_5 HMI, customs bucket 12→2.
 *
 * @vitest-environment node
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { selectOmTemplate } from '@/lib/om-template-select';
import {
  emptySectionOverrides,
  buildEffectiveToc,
  type SectionOverrides,
} from '@/lib/om-section-overrides';
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { emptyCover } from '@/lib/om-front-matter';
import { listXrefTargets, type XrefModel } from '@/lib/om-xref';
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

/** Empty-HMI book on stock template (no Cortex renumber) — isolates inclusion. */
function emptyHmiSetup(b: Builder) {
  const tpl = selectOmTemplate(b.ctx as never);
  const overrides = emptySectionOverrides();
  const fields: Record<string, string> = {};
  tpl.fixed.forEach(([id]) => {
    fields[id] = id === HMI_SECTION_ID ? '' : 'Body ' + id;
  });
  const mediaMap: MediaMap = {};
  const inclusion = {
    fields,
    mediaMap,
    projectType: String(b.ctx.projectType || 'PS'),
    documentNumber: String(b.ctx.documentNumber || ''),
    docType: String(b.ctx.docType || 'OMM'),
  };
  const toc = buildEffectiveToc(tpl.officialToc, tpl.fixed, overrides, {}, inclusion);
  const nav = listXrefTargets({
    fixed: tpl.fixed,
    customSections: {},
    overrides,
    parentHeadings: tpl.parentHeadings,
    inclusion,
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
  return { tpl, toc, nav, print: printHeadings(html), inclusion };
}

/** Cortex-shaped FB book: gapped map, empty HMI, Tech Specs at 2. */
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
  const inclusion = {
    fields,
    mediaMap,
    projectType: 'FB',
    documentNumber: String(ctx.documentNumber),
    docType: 'OMM',
  };
  const toc = buildEffectiveToc(
    tpl.officialToc,
    tpl.fixed,
    densOverrides,
    densified.customSections,
    inclusion
  );
  const nav = listXrefTargets({
    fixed: tpl.fixed,
    customSections: densified.customSections,
    overrides: densOverrides,
    parentHeadings: tpl.parentHeadings,
    inclusion,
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
  return { toc, nav, print: printHeadings(html), densified };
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

    it(`${b.name}: empty HMI in TOC/nav matches print`, () => {
      const { toc, nav, print, tpl } = emptyHmiSetup(b);
      if (!tpl.fixed.some(([id]) => id === HMI_SECTION_ID)) return;
      const pred = (t: string) => /HMI Touch Screen Interface/i.test(t);
      const printHas = print.some((h) => pred(h.title));
      expect(toc.some((e) => pred(e.title) || e.id === HMI_SECTION_ID)).toBe(printHas);
      expect(nav.some((t) => pred(t.title) || t.id === HMI_SECTION_ID)).toBe(printHas);
    });
  }

  it('PS prints empty HMI (Flowtronex); TOC and nav keep it', () => {
    const { toc, nav, print } = emptyHmiSetup(BUILDERS.find((x) => x.name === 'PS')!);
    expect(print.some((h) => /HMI Touch Screen Interface/i.test(h.title))).toBe(true);
    expect(toc.some((e) => /HMI Touch Screen Interface/i.test(e.title))).toBe(true);
    expect(nav.some((t) => /HMI Touch Screen Interface/i.test(t.title))).toBe(true);
  });

  it('FB omits empty HMI from print, TOC and nav', () => {
    const { toc, nav, print } = emptyHmiSetup(BUILDERS.find((x) => x.name === 'FB')!);
    expect(print.some((h) => /HMI Touch Screen Interface/i.test(h.title))).toBe(false);
    expect(toc.some((e) => /HMI Touch Screen Interface/i.test(e.title) || e.id === HMI_SECTION_ID)).toBe(
      false
    );
    expect(nav.some((t) => /HMI Touch Screen Interface/i.test(t.title) || t.id === HMI_SECTION_ID)).toBe(
      false
    );
  });

  it('Cortex-shaped FB: gapped map has no dup nums; empty 4.5 HMI omitted everywhere', () => {
    const { toc, nav, print } = cortexFbSetup();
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

    const hmi = (title: string) => /HMI Touch Screen Interface/i.test(title);
    expect(print.filter((h) => hmi(h.title))).toEqual([]);
    expect(toc.filter((e) => hmi(e.title) || e.id === HMI_SECTION_ID)).toEqual([]);
    expect(nav.filter((t) => hmi(t.title) || t.id === HMI_SECTION_ID)).toEqual([]);
  });
});
