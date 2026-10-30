/**
 * Print body walks the same section list as the TOC: every TOC entry appears as a
 * printed heading, in order. Hidden sections stay out of both. Covers every template
 * (WET, FB, PS, TRT, CP, PCN, WSP) plus a mismatched-outline case (FTX fixed under
 * TRT plh-goby) that drops the Warranty parent on main.
 *
 * TOC nums are read from the printed TOC page (data-toc-sec) — the same list
 * buildOmDocumentHtml built — not a second unhealed buildEffectiveToc call.
 *
 * @vitest-environment node
 */
import { describe, expect, it } from 'vitest';
import { ftxOmTemplate, getOmTemplate } from '@/lib/om-template';
import {
  emptySectionOverrides,
  type SectionOverrides,
} from '@/lib/om-section-overrides';
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { emptyCover } from '@/lib/om-front-matter';
import { builderEditState, hideSectionsEdit, zipBuilderEdit } from '@/lib/om-builder-edits';
import type { FixedSection } from '@/lib/om-template';

type Case = {
  name: string;
  projectType: string;
  ctx: Record<string, unknown>;
  forceFixed?: FixedSection[];
  hideNums?: string[];
};

const TEMPLATES: Case[] = [
  {
    name: 'WET',
    projectType: 'WET',
    ctx: {
      documentNumber: 'MCI-WET-9999997-OMM-REV0',
      projectType: 'WET',
      docType: 'OMM',
      wetTemplateId: 'plh-goby',
    },
  },
  {
    name: 'FB',
    projectType: 'FB',
    ctx: {
      documentNumber: 'MCI-FB-9999997-OMM-REV0',
      projectType: 'FB',
      docType: 'OMM',
    },
  },
  {
    name: 'PS',
    projectType: 'PS',
    ctx: {
      documentNumber: 'MCI-PS-9999997-OMM-REV0',
      projectType: 'PS',
      docType: 'OMM',
      psTemplateId: 'ps-go-by',
    },
  },
  {
    name: 'TRT',
    projectType: 'TRT',
    ctx: {
      documentNumber: 'MCI-TRT-9999997-OMM-REV0',
      projectType: 'TRT',
      docType: 'OMM',
      wetTemplateId: 'plh-goby',
    },
  },
  {
    name: 'TRT-ro',
    projectType: 'TRT',
    ctx: {
      documentNumber: 'MCI-TRT-9999997-OMM-REV0',
      projectType: 'TRT',
      docType: 'OMM',
      wetTemplateId: 'ro-template',
    },
  },
  {
    name: 'CP',
    projectType: 'CP',
    ctx: {
      documentNumber: 'MCI-CP-9999997-OMM-REV0',
      projectType: 'CP',
      docType: 'OMM',
      psTemplateId: 'cp-vms-omm',
    },
  },
  {
    name: 'PCN',
    projectType: 'PCN',
    ctx: {
      documentNumber: 'MCI-PCN-9999997-OMM-REV0',
      projectType: 'PCN',
      docType: 'OMM',
    },
  },
  {
    name: 'WSP',
    projectType: 'PS',
    ctx: {
      documentNumber: 'MCI-PS-9999997-WSP-REV0',
      projectType: 'PS',
      docType: 'WSP',
      wspTemplateId: 'wsp-endurance',
    },
  },
  {
    name: 'mismatch-TRT-plh+FTXfixed',
    projectType: 'TRT',
    ctx: {
      documentNumber: 'MCI-TRT-9999997-OMM-REV0',
      projectType: 'TRT',
      docType: 'OMM',
      wetTemplateId: 'plh-goby',
    },
    forceFixed: ftxOmTemplate().fixed,
    hideNums: ['1.5', '1.6'],
  },
];

function tocNumsFromHtml(html: string): string[] {
  return [...html.matchAll(/data-toc-sec="([^"]+)"/g)].map((m) => m[1]);
}

function printHeadingNums(html: string): string[] {
  // Body headings only — skip the TOC page's data-toc-sec.
  return [...html.matchAll(/data-sec="([^"]+)"/g)].map((m) => m[1]);
}

function norm(n: string): string {
  const s = String(n).trim();
  if (/^\d+$/.test(s)) return s;
  return s.replace(/\.0$/, '');
}

function setup(c: Case) {
  const tpl = getOmTemplate(c.projectType, c.ctx as never);
  const fixed = (c.forceFixed || tpl.fixed) as FixedSection[];
  let numbers: Record<string, string> = {};
  let hidden: string[] = [];
  let customs: Record<number, { id: string; sectionNum: string; title: string; level: number }[]> = {};
  if (c.hideNums?.length) {
    const hideIds = fixed.filter(([, , n]) => c.hideNums!.includes(n)).map(([id]) => id);
    const e = hideSectionsEdit(
      { ...tpl, fixed } as never,
      builderEditState({}, {}),
      hideIds
    );
    numbers = e.numbers;
    hidden = e.hidden;
    customs = zipBuilderEdit({}, e, fixed) as never;
  }
  const overrides: SectionOverrides = {
    ...emptySectionOverrides(),
    numbers,
    hidden,
  };
  const fields: Record<string, string> = {};
  fixed.forEach(([id]) => {
    fields[id] = 'Body';
  });
  const html = buildOmDocumentHtml({
    ctx: c.ctx as never,
    cover: emptyCover(),
    revisionRows: [],
    fields,
    fixed,
    customSections: customs,
    mediaMap: {},
    sectionOverrides: overrides,
  } as never);
  return {
    tpl,
    fixed,
    overrides,
    html,
    toc: tocNumsFromHtml(html),
    print: printHeadingNums(html),
  };
}

describe('print TOC section-list parity', () => {
  for (const c of TEMPLATES) {
    it(`${c.name}: every TOC entry appears as a printed heading, in order`, () => {
      const { toc, print } = setup(c);
      expect(toc.length, 'printed TOC must not be empty').toBeGreaterThan(0);
      const printNorm = print.map(norm);
      let pi = 0;
      for (const entry of toc) {
        const want = norm(entry);
        const found = printNorm.indexOf(want, pi);
        expect(
          found,
          `${c.name}: TOC ${entry} missing from print headings after index ${pi}\n` +
            `toc=${toc.join(',')}\nprint=${print.join(',')}`
        ).toBeGreaterThanOrEqual(0);
        pi = found + 1;
      }
    });
  }

  it('mismatch-TRT-plh+FTXfixed: Warranty parent prints (densified 1.5) with its kids', () => {
    const c = TEMPLATES.find((t) => t.name === 'mismatch-TRT-plh+FTXfixed')!;
    const { print, toc } = setup(c);
    expect(toc).toContain('1.5');
    expect(print).toContain('1.5');
    const i = print.indexOf('1.5');
    expect(print[i + 1]).toBe('1.5.1');
    expect(print[i + 2]).toBe('1.5.2');
  });

  it('hidden sections stay out of both TOC and print (FB hide 1.5+1.6)', () => {
    const c: Case = {
      name: 'FB-hide',
      projectType: 'FB',
      ctx: {
        documentNumber: 'MCI-FB-9999997-OMM-REV0',
        projectType: 'FB',
        docType: 'OMM',
      },
      hideNums: ['1.5', '1.6'],
    };
    const { toc, print, html } = setup(c);
    expect(html).not.toMatch(/Receiving the Pump Station/i);
    expect(html).not.toMatch(/Temporary Storage/i);
    // Densified Warranty parent remains at 1.5; stock 1.6 Temporary is gone.
    expect(toc.includes('1.6') || print.includes('1.6')).toBe(false);
    expect(toc).toContain('1.5');
    expect(print).toContain('1.5');
  });
});
