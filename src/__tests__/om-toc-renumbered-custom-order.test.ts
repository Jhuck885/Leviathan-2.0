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
const trt = { ...ps, documentNumber: 'MCI-TRT-9999997-OMM-REV0', projectType: 'TRT', psTemplateId: undefined, wetTemplateId: 'plh-goby' } as Ctx;
const cp = { ...ps, documentNumber: 'MCI-CP-9999997-OMM-REV0', projectType: 'CP', psTemplateId: undefined } as Ctx;

function build(ctx: Ctx, hideMajor: number, custom: { major: number; num: string }) {
  const tpl = getOmTemplate(ctx.projectType, { psTemplateId: ctx.psTemplateId, wetTemplateId: ctx.wetTemplateId, documentNumber: ctx.documentNumber });
  const hidden = hideMajor ? idsForMajor(tpl.fixed, hideMajor) : [];
  const customs: CustomSection[] = [{ id: 'cX', sectionNum: custom.num, title: 'Custom', content: 'x', level: 3 }];
  const flowed = reflowSectionNumbers(tpl.fixed, customs, {}, hidden, tpl.parentHeadings);
  const html = buildOmDocumentHtml({
    ctx,
    cover: emptyCover(),
    revisionRows: defaultRevisionRows(ctx),
    fields: { s1_1: 'Body' },
    fixed: tpl.fixed,
    customSections: { [custom.major]: flowed.customs as CustomSection[] },
    mediaMap: {},
    sectionOverrides: { ...emptySectionOverrides(), hidden, numbers: flowed.numberOverrides },
  });
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const body = [...doc.querySelectorAll('.om-body h2, .om-body h3, .om-body h4')]
    .map((h) => ((h.textContent || '').trim().match(/^Section (\S+)/) || [])[1])
    .filter((n): n is string => !!n);
  const toc = [...doc.querySelectorAll('.toc-line')].map((l) => (l.querySelector('.toc-num')?.textContent || '').trim());
  // Compare the order of the numbers that appear in both; the body omits empty sections.
  const shared = new Set(toc.filter((n) => body.includes(n)));
  const uniq = (xs: string[]) => xs.filter((x, i) => shared.has(x) && xs.indexOf(x) === i);
  return { customNum: (flowed.customs[0] as CustomSection).sectionNum, toc, tocOrder: uniq(toc), bodyOrder: uniq(body) };
}

describe('TOC order of a custom section when an earlier major is hidden and renumbered', () => {
  it('PS, major 1 hidden, custom 2.3.1 shown as 1.3.1: TOC lists it right after 1.3, as the body prints it', () => {
    const out = build(ps, 1, { major: 2, num: '2.3.1' });
    expect(out.customNum).toBe('1.3.1');
    expect(out.tocOrder).toEqual(out.bodyOrder);
    const i = out.toc.indexOf('1.3.1');
    expect(out.toc[i - 1]).toBe('1.3');
  });

  it('TRT and CP, each earlier major hidden: TOC order matches the body headings', () => {
    const cases: [Ctx, number, string][] = [
      [trt, 1, '2.1.1'], [trt, 1, '3.1.1'], [trt, 2, '3.2.1'], [trt, 3, '5.1.1'], [trt, 4, '5.2.1'],
      [cp, 1, '2.1.1'], [cp, 1, '3.2.1'], [cp, 2, '3.1.1'], [cp, 5, '6.1.1'],
    ];
    for (const [ctx, hide, num] of cases) {
      const out = build(ctx, hide, { major: Number(num.split('.')[0]), num });
      expect(out.customNum, `${ctx.projectType} ${hide} ${num}`).not.toBe(num);
      expect(out.tocOrder, `${ctx.projectType} ${hide} ${num}`).toEqual(out.bodyOrder);
    }
  });

  it('nothing hidden: custom stays in place and the TOC still matches the body', () => {
    const out = build(ps, 0, { major: 2, num: '2.3.1' });
    expect(out.customNum).toBe('2.3.1');
    expect(out.tocOrder).toEqual(out.bodyOrder);
    expect(out.toc[out.toc.indexOf('2.3.1') - 1]).toBe('2.3');
  });
});
