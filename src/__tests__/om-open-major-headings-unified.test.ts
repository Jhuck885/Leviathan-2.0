/**
 * Body + TOC majors come from one numbering path (majorHeadingsFromState).
 * @vitest-environment node
 */
import { describe, expect, it } from 'vitest';
import { insertCustomAfter } from '@/lib/om-section-numbering';
import { selectOmTemplate } from '@/lib/om-template-select';
import { emptySectionOverrides } from '@/lib/om-section-overrides';
import { zipCustomSections } from '@/lib/om-custom-buckets';
import {
  majorHeadingsFromState,
  majorTocHeadingsFromState,
} from '@/lib/om-major-headings';

describe('majorHeadingsFromState ≡ majorTocHeadingsFromState', () => {
  it('PS intercalate-after-1: body major nums === TOC major nums', () => {
    const ctx = {
      documentNumber: 'MCI-PS-9999997-OMM-REV0',
      projectType: 'PS',
      docType: 'OMM',
      psTemplateId: 'ps-go-by',
    };
    const tpl = selectOmTemplate('PS', {
      psTemplateId: 'ps-go-by',
      documentNumber: ctx.documentNumber,
      docType: 'OMM',
    });
    const r = insertCustomAfter({
      major: 1,
      contextNum: '1',
      level: 1,
      title: 'INSERTED',
      content: 'x',
      fixed: tpl.fixed,
      customs: [],
      numberOverrides: {},
      hiddenIds: [],
    });
    const buckets = zipCustomSections({}, r.customs, {
      fixed: tpl.fixed,
      numberOverrides: r.numberOverrides,
      hiddenIds: [],
    });
    const input = {
      tpl,
      customSections: buckets,
      sectionOverrides: { ...emptySectionOverrides(), numbers: r.numberOverrides },
    };
    const body = majorHeadingsFromState(input).map((h) => h.num);
    const toc = majorTocHeadingsFromState(input).map((h) => h.num);
    expect(body).toContain('2.0');
    expect(body).toEqual(toc);
  });
});
