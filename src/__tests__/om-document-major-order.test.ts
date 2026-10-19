import { describe, expect, it } from 'vitest';
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { emptyCover, defaultRevisionRows } from '@/lib/om-front-matter';
import { emptySectionOverrides } from '@/lib/om-section-overrides';
import { getOmTemplate } from '@/lib/om-template';

type Ctx = Parameters<typeof buildOmDocumentHtml>[0]['ctx'];
type Customs = Parameters<typeof buildOmDocumentHtml>[0]['customSections'];

function majorOrder(ctx: Ctx, hiddenMajors: number[], customMajors: number[]): string[] {
  const tpl = getOmTemplate(ctx.projectType, { wetTemplateId: ctx.wetTemplateId, psTemplateId: ctx.psTemplateId, documentNumber: ctx.documentNumber });
  const hidden = tpl.fixed
    .map(([id]) => id)
    .filter((id) => hiddenMajors.some((n) => id === 's' + n || id.startsWith('s' + n + '_')));
  const customSections: Customs = {};
  customMajors.forEach((n) => {
    customSections[n] = [{ id: 'c' + n, sectionNum: String(n), title: 'Custom ' + n, content: 'Body ' + n, level: 1 }];
  });
  const html = buildOmDocumentHtml({
    ctx,
    cover: emptyCover(),
    revisionRows: defaultRevisionRows(ctx),
    fields: {},
    fixed: tpl.fixed,
    customSections,
    mediaMap: {},
    sectionOverrides: { ...emptySectionOverrides(), hidden },
  });
  return [...html.matchAll(/<h2[^>]*data-sec="([^"]+)"[^>]*class="om-major-heading"/g)].map((m) => m[1]);
}

const trt = { documentNumber: 'MCI-TRT-9999998-OMM-REV0', projectType: 'TRT', docType: 'OMM', wetTemplateId: 'plh-goby' } as Ctx;
const ps = { documentNumber: 'MCI-PS-9999998-OMM-REV0', projectType: 'PS', docType: 'OMM', psTemplateId: 'ps-go-by' } as Ctx;

describe('export body major order', () => {
  it('repro: stock 3–6 hidden, custom majors 3–6, packs 7–12 → 1..12 in order', () => {
    const order = majorOrder(trt, [3, 4, 5, 6], [3, 4, 5, 6]);
    expect(order).toEqual(['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12']);
  });

  it('PS: hidden stock majors replaced by custom majors stay in number order', () => {
    const tpl = getOmTemplate('PS', { psTemplateId: 'ps-go-by' });
    const order = majorOrder(ps, [3, 4], [3, 4]).map(Number);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(order.slice(0, 4)).toEqual([1, 2, 3, 4]);
    expect(order.length).toBeGreaterThanOrEqual(Math.min(tpl.majorSectionCount, 6));
  });

  it('tie: a visible stock major and a custom major with the same number render once, in place', () => {
    const order = majorOrder(trt, [], [3]);
    expect(order.filter((n) => n === '3')).toHaveLength(1);
    expect(order).toEqual([...order].sort((a, b) => Number(a) - Number(b)));
  });
});
