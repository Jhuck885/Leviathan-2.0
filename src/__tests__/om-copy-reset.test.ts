import { describe, it, expect } from 'vitest';
import { copyContext, copyCover, resetJobDetailsForCopy } from '@/lib/om-copy-reset';

const TO = 'MCI\u2013TRT-9999997\u2013NEWJOB\u2013WET\u2013OMM\u2013REV0';

const source = {
  documentNumber: 'MCI-TRT-1234567-OLDJOB-WET-OMM-REV0',
  ctx: {
    documentNumber: 'MCI-TRT-1234567-OLDJOB-WET-OMM-REV0',
    projectType: 'TRT',
    projectNumber: '1234567',
    revision: 'A',
    revisionLabel: 'Rev A \u2013 IFA',
    client: 'Old Client',
    description: 'Old Job',
    wetTemplateId: 'plh-goby',
    sectionOverrides: { hidden: ['s2_2_1'], titles: { s1: 'Intro' }, numbers: {}, safetyLegend: { DANGER: { label: 'X' } } },
  },
  fields: { s1_1: 'Master text' },
  customSections: { 12: [{ id: 'c1', title: 'Custom major' }] },
  mediaMap: { s1: { images: [{ id: 'i1', dataUrl: 'data:image/png;base64,AAAA' }], alerts: [{ type: 'DANGER' }], tables: [] } },
  cover: {
    documentNumber: 'MCI-TRT-1234567-OLDJOB-WET-OMM-REV0',
    projectTitle: 'Old Site',
    systemSpecs: 'Old specs',
    systemLine: 'TRT system',
    numberLineAbove: 'Old above',
    numberLineBelow: 'Old below',
    bannerTitle: 'OPERATION & MAINTENANCE MANUAL',
    systemImageDataUrl: 'data:image/png;base64,BBBB',
    logoWidthPercent: 40,
    gapBeforeBanner: 2,
  },
  revisionRows: [{ issue: 'IFR', revision: '0', date: '01/01/2026', description: 'Old issue' }],
};

describe('Copy to new number resets the old job', () => {
  const out = resetJobDetailsForCopy(source, TO);
  const ctx = out.ctx as Record<string, unknown>;
  const cover = out.cover as Record<string, unknown>;

  it('client is cleared', () => expect(ctx.client).toBe(''));
  it('description is cleared', () => expect(ctx.description).toBe(''));
  it('project number comes from the new number', () => expect(ctx.projectNumber).toBe('9999997'));
  it('project number is cleared when the new number does not parse', () =>
    expect(copyContext(source.ctx, 'UNNUMBERED-abc').projectNumber).toBe(''));
  it('revision and revision label come from the new number', () => {
    expect(ctx.revision).toBe('0');
    const draft = copyContext(source.ctx, 'MCI\u2013TRT-9999997\u2013NEWJOB\u2013WET\u2013OMM\u2013REV0.1');
    expect(draft.revision).toBe('0.1');
    expect(draft.revisionLabel).toBe('Draft 1 \u2013 IFR');
  });
  it('a lower-case revision in the new number gets the upper-case code and its label', () => {
    const c = copyContext(source.ctx, 'MCI-TRT-9999997-NEWJOB-WET-OMM-REVa');
    expect(c.revision).toBe('A');
    expect(c.revisionLabel).toBe('Rev A \u2013 IFA');
  });
  it('revision and label are cleared when the new number does not parse', () => {
    const c = copyContext(source.ctx, 'UNNUMBERED-abc');
    expect(c.revision).toBe('');
    expect(c.revisionLabel).toBe('');
  });
  it('the cover system line (not a job line) is kept', () => expect(cover.systemLine).toBe('TRT system'));
  it('number is the new one', () => {
    expect(out.documentNumber).toBe(TO);
    expect(ctx.documentNumber).toBe(TO);
    expect(ctx.num).toBe(TO);
    expect(cover.documentNumber).toBe(TO);
  });
  it('cover job lines are cleared', () => {
    expect(cover.projectTitle).toBe('');
    expect(cover.systemSpecs).toBe('');
    expect(cover.numberLineAbove).toBe('');
    expect(cover.numberLineBelow).toBe('');
  });
  it('revision history is cleared', () => expect(out.revisionRows).toEqual([]));
  it('division, template, sections, hidden sections and legend are kept', () => {
    expect(ctx.projectType).toBe('TRT');
    expect(ctx.wetTemplateId).toBe('plh-goby');
    expect(ctx.sectionOverrides).toEqual(source.ctx.sectionOverrides);
    expect(out.fields).toEqual(source.fields);
    expect(out.customSections).toEqual(source.customSections);
  });
  it('images, alerts and cover layout are kept', () => {
    expect(out.mediaMap).toEqual(source.mediaMap);
    expect(cover.systemImageDataUrl).toBe(source.cover.systemImageDataUrl);
    expect(cover.bannerTitle).toBe(source.cover.bannerTitle);
    expect(cover.logoWidthPercent).toBe(40);
    expect(cover.gapBeforeBanner).toBe(2);
  });
  it('the source book is not changed', () => {
    expect(source.ctx.client).toBe('Old Client');
    expect(source.cover.projectTitle).toBe('Old Site');
    expect(source.revisionRows).toHaveLength(1);
  });
  it('a cover without job lines gets none added', () => expect(copyCover({ logoWidthPercent: 50 }, TO)).toEqual({ logoWidthPercent: 50 }));
});
