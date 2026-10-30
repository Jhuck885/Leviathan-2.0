/**
 * TOC page overrides must key by section id (like hidden), not shown number,
 * so they stay attached after a renumber / densify-first L1 insert.
 *
 * @vitest-environment jsdom
 */
import { describe, expect, it } from 'vitest';
import { selectOmTemplate } from '@/lib/om-template-select';
import {
  emptySectionOverrides,
  buildEffectiveToc,
  resolveTocPage,
} from '@/lib/om-section-overrides';
import { insertCustomAfter } from '@/lib/om-section-numbering';
import { zipCustomSections } from '@/lib/om-custom-buckets';
import { displayDensifiedFromState } from '@/lib/om-major-headings';
import type { CustomSection } from '@/components/OmSectionInsert';

describe('TOC pages keyed by section id', () => {
  it('resolveTocPage prefers id over shown number; legacy num still resolves', () => {
    const pages = { s2: '42', '3': '99', '3.0': '88' };
    expect(resolveTocPage(pages, { id: 's2', num: '2.0' })).toBe('42');
    // Legacy draft keyed by shown number only
    expect(resolveTocPage(pages, { id: 's3', num: '3.0' })).toBe('88');
    expect(resolveTocPage(pages, { id: 'gone', num: '3' })).toBe('99');
    expect(resolveTocPage(pages, { id: 'missing', num: '9.0' })).toBe('');
  });

  it('page override by id survives densify-first L1 intercalate renumber', () => {
    const tpl = selectOmTemplate('PS', {
      psTemplateId: 'ps-go-by',
      documentNumber: 'MCI-PS-9999997-OMM-REV0',
      docType: 'OMM',
    });
    // Pin a page override on template section s2 by id while it is still shown as 2
    const before = emptySectionOverrides();
    before.pages = { s2: '77' };

    const dens0 = displayDensifiedFromState({
      tpl,
      customSections: {},
      sectionOverrides: before,
    });
    const toc0 = buildEffectiveToc(
      tpl.officialToc,
      tpl.fixed,
      { ...before, numbers: dens0.numbers },
      dens0.customSections
    );
    const s2entry0 = toc0.find((e) => e.id === 's2');
    expect(s2entry0).toBeTruthy();
    expect(resolveTocPage(before.pages, s2entry0!)).toBe('77');

    // Insert L1 after 1 → former 2 becomes 3
    const r = insertCustomAfter({
      major: 1,
      contextNum: '1',
      level: 1,
      title: 'INSERTED',
      content: 'x',
      fixed: tpl.fixed,
      customs: [] as CustomSection[],
      numberOverrides: {},
      hiddenIds: [],
    });
    const customs = zipCustomSections({}, r.customs, {
      fixed: tpl.fixed,
      numberOverrides: r.numberOverrides,
      hiddenIds: [],
    });
    const after = {
      ...before,
      numbers: r.numberOverrides,
      pages: { s2: '77' } as Record<string, string>, // still keyed by id, not the new shown "3"
    };
    const dens1 = displayDensifiedFromState({
      tpl,
      customSections: customs,
      sectionOverrides: after,
    });
    const toc1 = buildEffectiveToc(
      tpl.officialToc,
      tpl.fixed,
      { ...after, numbers: dens1.numbers },
      dens1.customSections
    );
    const s2entry1 = toc1.find((e) => e.id === 's2');
    expect(s2entry1).toBeTruthy();
    // Shown number moved (2 → 3) but id-keyed page still resolves
    expect(String(s2entry1!.num).replace(/\.0$/, '')).not.toBe('2');
    expect(resolveTocPage(after.pages, s2entry1!)).toBe('77');
    // Looking up by the old shown number alone must not be required
    expect(after.pages['3']).toBeUndefined();
    expect(after.pages['2']).toBeUndefined();
  });
});
