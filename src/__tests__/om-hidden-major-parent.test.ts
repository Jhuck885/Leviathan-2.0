// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { emptyCover, defaultRevisionRows } from '@/lib/om-front-matter';
import { emptySectionOverrides } from '@/lib/om-section-overrides';
import { getOmTemplate } from '@/lib/om-template';
import { reflowSectionNumbers } from '@/lib/om-section-numbering';
import { idsForMajor } from '@/lib/om-hide-sections';
import type { CustomSection } from '@/components/OmSectionInsert';

type Opts = Parameters<typeof buildOmDocumentHtml>[0];
type Ctx = Opts['ctx'];

const ps = { documentNumber: 'MCI-PS-9999997-OMM-REV0', projectType: 'PS', projectNumber: '9999997', docType: 'OMM', psTemplateId: 'ps-go-by' } as Ctx;
const trt = { ...ps, documentNumber: 'MCI-TRT-9999997-OMM-REV0', projectType: 'TRT', wetTemplateId: 'plh-goby' } as Ctx;

function build(
  ctx: Ctx,
  hideMajor: number,
  custom: { major: number; num: string } | null,
  extra: { hideParent?: string; hideIds?: string[]; titles?: Record<string, string>; reflow?: boolean } = {}
) {
  const tpl = getOmTemplate(ctx.projectType, { psTemplateId: ctx.psTemplateId, wetTemplateId: ctx.wetTemplateId, documentNumber: ctx.documentNumber });
  const p = extra.hideParent;
  const hidden = [
    ...idsForMajor(tpl.fixed, hideMajor),
    ...(p ? tpl.fixed.filter(([, , n]) => n === p || n.startsWith(p + '.')).map(([id]) => id) : []),
    ...(extra.hideIds || []),
  ];
  const customs: CustomSection[] = custom ? [{ id: 'cX', sectionNum: custom.num, title: 'Custom', content: 'x', level: 3 }] : [];
  const flowed =
    extra.reflow === false
      ? { customs, numberOverrides: {} }
      : reflowSectionNumbers(tpl.fixed, customs, {}, hidden, tpl.parentHeadings);
  const html = buildOmDocumentHtml({
    ctx,
    cover: emptyCover(),
    revisionRows: defaultRevisionRows(ctx),
    fields: {},
    fixed: tpl.fixed,
    customSections: custom ? { [custom.major]: flowed.customs as CustomSection[] } : {},
    mediaMap: {},
    sectionOverrides: { ...emptySectionOverrides(), hidden, numbers: flowed.numberOverrides, titles: extra.titles || {} },
  });
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const headings = [...doc.querySelectorAll('h2, h3, h4')]
    .map((h) => (h.textContent || '').trim())
    .filter((t) => t.startsWith('Section '))
    .map((t) => t.replace(/^Section /, ''));
  const toc = [...doc.querySelectorAll('.toc-line')].map(
    (l) => `${l.querySelector('.toc-num')?.textContent || ''} ${l.querySelector('.toc-title')?.textContent || ''}`.trim()
  );
  return { html, headings, toc, sameEntries: [...headings].sort().join('\n') === [...toc].sort().join('\n'), legends: (html.match(/om-safety-legend/g) || []).length };
}

describe('custom section under a renumbered parent when an earlier major is hidden', () => {
  it('PS, major 1 hidden, custom 2.3.1: no Section 1.3 Safety Information heading or legend, every heading is a TOC entry', () => {
    const out = build(ps, 1, { major: 2, num: '2.3.1' });
    expect(out.headings.filter((h) => h.startsWith('1.3'))).toEqual(['1.3 Leveling the Pump Station', '1.3.1 Custom']);
    expect(out.headings.join('|')).not.toContain('Safety Information');
    expect(out.legends).toBe(0);
    expect(out.sameEntries).toBe(true);
  });

  it('PS, major 1 hidden alone, matches the TOC as before', () => {
    const out = build(ps, 1, null);
    expect(out.legends).toBe(0);
    expect(out.headings).toEqual(out.toc);
  });

  it('TRT, an earlier major hidden: no parent heading borrowed from another major', () => {
    for (const [hide, num] of [[1, '3.1.1'], [2, '3.2.1'], [3, '5.1.1'], [4, '5.2.1']] as const) {
      const out = build(trt, hide, { major: Number(num[0]), num });
      expect(out.sameEntries, `${hide} ${num}`).toBe(true);
    }
  });

  it('PS with nothing hidden still prints 1.3 Safety Information and the legend over a custom 1.3.8', () => {
    const out = build(ps, 0, { major: 1, num: '1.3.8' });
    expect(out.headings).toContain('1.3 Safety Information');
    expect(out.headings.find((h) => h.endsWith(' Custom'))).toMatch(/^1\.3\.\d+ Custom$/);
    expect(out.headings).toEqual(out.toc);
    expect(out.legends).toBeGreaterThan(0);
  });
});

describe('custom section under a renumbered parent when an earlier level-2 parent is hidden', () => {
  it('TRT, 2.1 hidden, custom under 2.2: no Section 2.1 System Components heading, every heading is a TOC entry', () => {
    const out = build(trt, 0, { major: 2, num: '2.2.9' }, { hideParent: '2.1' });
    expect(out.headings.join('|')).not.toContain('System Components');
    expect(out.headings).toContain('2.1 Auxiliary Components');
    expect(out.headings.filter((h) => h.startsWith('2.1 '))).toEqual(['2.1 Auxiliary Components']);
    expect(out.sameEntries).toBe(true);
  });

  it('TRT, 4.1 hidden, custom under 4.1 or 4.2: no Section 4.1 RO Control Panel Components heading', () => {
    for (const num of ['4.1.9', '4.2.9']) {
      const out = build(trt, 0, { major: 4, num }, { hideParent: '4.1' });
      expect(out.headings.join('|'), num).not.toContain('RO Control Panel Components');
      expect(out.sameEntries, num).toBe(true);
    }
  });
});

describe('a parent heading printed over a custom section uses the renamed parent title', () => {
  it('PS, 1.3 renamed, first child hidden and a custom in its place: prints the renamed title once, legend kept', () => {
    const out = build(ps, 0, { major: 1, num: '1.3.1' }, { hideIds: ['s1_3_1'], titles: { s1_3: 'Renamed Safety' }, reflow: false });
    expect(out.headings.filter((h) => h.startsWith('1.3 '))).toEqual(['1.3 Renamed Safety']);
    expect(out.headings.join('|')).not.toContain('Safety Information');
    expect(out.headings).toContain('1.3.1 Custom');
    expect(out.legends).toBeGreaterThan(0);
    // Same title the parent prints over its own first child when nothing is hidden.
    const plain = build(ps, 0, null, { titles: { s1_3: 'Renamed Safety' }, reflow: false });
    expect(plain.headings.filter((h) => h.startsWith('1.3 '))).toEqual(['1.3 Renamed Safety']);
  });

  it('TRT, 2.2 renamed, first child hidden and a custom in its place: prints the renamed title', () => {
    const out = build(trt, 0, { major: 2, num: '2.2.1' }, { hideIds: ['s2_2_1'], titles: { s2_2: 'Renamed Auxiliary' }, reflow: false });
    expect(out.headings.filter((h) => h.startsWith('2.2 '))).toEqual(['2.2 Renamed Auxiliary']);
    expect(out.headings.join('|')).not.toContain('Auxiliary Components');
  });
});
