// @vitest-environment jsdom
// The navigation pane and the document strip search the same entries and go to a hit the same way.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { getOmTemplate } from '@/lib/om-template';
import { emptySectionOverrides } from '@/lib/om-section-overrides';
import { buildSectionTextEntries } from '@/components/om-builder-section-entries';
import { goToSearchHit, searchParentHeadings, useSectionSearchEntries, type SectionSearchSource } from '@/lib/om-section-search';
import type { SectionSearchHit, SectionTextEntry } from '@/lib/om-section-text';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const tpl = getOmTemplate('TRT', { wetTemplateId: 'plh-goby', documentNumber: 'MCI-TRT-9999997-OMM-REV0' });

afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = '';
});

describe('om-section-search', () => {
  it('parent headings are the x.y groups with no template section of their own', () => {
    const fixed = tpl.fixed.filter(([, , num]) => num !== '1.1');
    const groups = [{ major: 1, subs: [{ key: '1.1' }, { key: '1.2' }, { key: 'custom' }] }];
    const map = searchParentHeadings(fixed, groups);
    expect(map['1.1']).toBe('1.1');
    expect(map['1.2']).toBeUndefined();
    expect(map['custom']).toBeUndefined();
  });

  it('the hook gives the same entries as building them directly, and keeps them while the book is unchanged', () => {
    const src: SectionSearchSource = {
      fixed: tpl.fixed, fields: { [tpl.fixed[1][0]]: 'Backwash the zebrafish bed.' }, customSections: {},
      sectionOverrides: emptySectionOverrides(), sectionGroups: tpl.sectionGroups, documentNumber: 'MCI-TRT-9999997-OMM-REV0',
    };
    const seen: SectionTextEntry[][] = [];
    const Probe = (p: SectionSearchSource) => {
      seen.push(useSectionSearchEntries(p));
      return null;
    };
    const host = document.createElement('div');
    const root = createRoot(host);
    act(() => root.render(createElement(Probe, src)));
    act(() => root.render(createElement(Probe, { ...src })));
    act(() => root.unmount());
    const direct = buildSectionTextEntries({ ...src, parentHeadings: searchParentHeadings(src.fixed, src.sectionGroups) });
    expect(seen[0]).toEqual(direct);
    expect(seen[1]).toBe(seen[0]);
  });

  it('going to a hit opens its major and subsections, then highlights it', () => {
    vi.useFakeTimers();
    const card = document.createElement('div');
    card.id = 'om-sec-' + tpl.fixed[1][0];
    card.textContent = 'Backwash the zebrafish bed.';
    document.body.appendChild(card);
    Element.prototype.scrollIntoView = vi.fn() as unknown as Element['scrollIntoView'];
    let majors: Record<number, boolean> = {};
    let subs: Record<string, boolean> = {};
    const hit = { key: tpl.fixed[1][0], major: 1, sectionNum: '1.1', title: '', level: 2, where: 'body', snippet: '', matchStart: 0, matchLength: 0 } as SectionSearchHit;
    goToSearchHit(hit, tpl.sectionGroups, (fn) => (majors = (fn as (p: typeof majors) => typeof majors)(majors)), (fn) => (subs = (fn as (p: typeof subs) => typeof subs)(subs)));
    expect(majors).toEqual({ 1: true });
    const g1 = tpl.sectionGroups.find((g) => g.major === 1)!;
    expect(Object.keys(subs).sort()).toEqual(g1.subs.map((s) => s.key).sort());
    expect(document.querySelector('.om-search-hit')).toBeNull();
    vi.advanceTimersByTime(140);
    expect(document.querySelector('.om-search-hit')).not.toBeNull();
  });

  it('both the pane and the strip use it', () => {
    for (const f of ['src/components/OmNavPane.tsx', 'src/components/OmBuilderToolsSlot.tsx']) {
      const src = readFileSync(f, 'utf8');
      expect(src, f).toMatch(/useSectionSearchEntries\(/);
      expect(src, f).toMatch(/goToSearchHit\(hit, sectionGroups, setOpenMajors, setOpenSubs\)/);
      expect(src, f).not.toMatch(/buildSectionTextEntries|fixedNums/);
    }
  });
});
