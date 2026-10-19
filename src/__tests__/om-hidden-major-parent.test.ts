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

function build(ctx: Ctx, hideMajor: number, custom: { major: number; num: string } | null) {
  const tpl = getOmTemplate(ctx.projectType, { psTemplateId: ctx.psTemplateId, wetTemplateId: ctx.wetTemplateId, documentNumber: ctx.documentNumber });
  const hidden = idsForMajor(tpl.fixed, hideMajor);
  const customs: CustomSection[] = custom ? [{ id: 'cX', sectionNum: custom.num, title: 'Custom', content: 'x', level: 3 }] : [];
  const flowed = reflowSectionNumbers(tpl.fixed, customs, {}, hidden, tpl.parentHeadings);
  const html = buildOmDocumentHtml({
    ctx,
    cover: emptyCover(),
    revisionRows: defaultRevisionRows(ctx),
    fields: {},
    fixed: tpl.fixed,
    customSections: custom ? { [custom.major]: flowed.customs as CustomSection[] } : {},
    mediaMap: {},
    sectionOverrides: { ...emptySectionOverrides(), hidden, numbers: flowed.numberOverrides },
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
