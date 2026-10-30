/**
 * Subgroup gray-bar labels: densified numbers + title, never template baked-in numbers.
 * @vitest-environment node
 */
import { describe, expect, it } from 'vitest';
import {
  displaySubGroupLabel,
  isRangeSubGroupLabel,
  subgroupTitleOnly,
  titleFromTemplateLabel,
} from '@/lib/om-subgroup-label';
import { displaySectionNum } from '@/lib/om-section-numbering';

describe('subgroupTitleOnly / titleFromTemplateLabel', () => {
  it('prefers parentHeadings over the template label', () => {
    expect(
      subgroupTitleOnly('1.7 Warranty and Limitations', '1.7', {
        '1.7': 'Warranty and Limitations',
      })
    ).toBe('Warranty and Limitations');
  });

  it('strips a single leading number', () => {
    expect(subgroupTitleOnly('1.4 System Overview', '1.4')).toBe('System Overview');
    expect(titleFromTemplateLabel('1.7.1 Limitation of Liability', '1.7.1')).toBe(
      'Limitation of Liability'
    );
  });

  it('strips a range prefix', () => {
    expect(subgroupTitleOnly('2.1 – 2.6 Installation', '2')).toBe('Installation');
    expect(isRangeSubGroupLabel('2.1 – 2.6 Installation')).toBe(true);
    expect(isRangeSubGroupLabel('1.7 Warranty and Limitations')).toBe(false);
  });

  it('handles major-only labels', () => {
    expect(subgroupTitleOnly('7 Pump and Motors', '7')).toBe('Pump and Motors');
  });

  it('leaves hyphenated titles that are not section numbers alone (3-Phase…)', () => {
    expect(titleFromTemplateLabel('3-Phase Power Connection')).toBe('3-Phase Power Connection');
    expect(titleFromTemplateLabel('3-Phase Power Connection', '3')).toBe('3-Phase Power Connection');
    expect(subgroupTitleOnly('3-Phase Power Connection', '3')).toBe('3-Phase Power Connection');
  });

  it('number-only label with trailing space keeps the number (empty strip is falsy)', () => {
    expect(titleFromTemplateLabel('1.7 ', '1.7')).toBe('1.7');
    expect(subgroupTitleOnly('1.7 ', '1.7')).toBe('1.7');
  });
});

describe('displaySubGroupLabel', () => {
  it('densifies a parent heading when earlier L2s are hidden (Cortex: 1.7 → 1.5)', () => {
    const label = displaySubGroupLabel({
      key: '1.7',
      label: '1.7 Warranty and Limitations',
      visibleFields: [
        { id: 's1_7_1', templateNum: '1.7.1' },
        { id: 's1_7_2', templateNum: '1.7.2' },
      ],
      displayForTemplateKey: (k) => (k === '1.7' ? '1.5' : k),
      displayForField: (_id, tn) => tn.replace(/^1\.7/, '1.5'),
      parentHeadings: { '1.7': 'Warranty and Limitations' },
    });
    expect(label).toBe('1.5 Warranty and Limitations');
    expect(label).not.toMatch(/1\.7/);
  });


  it('densifies a leaf subgroup key from displayForTemplateKey (1.6 Temporary Storage → 1.5)', () => {
    // Prod finding after #155: parentSlotId("1.6") is empty so a parentSlot-only
    // resolver fell back to template "1.6" while TOC densified s1_6 → 1.5.
    const label = displaySubGroupLabel({
      key: '1.6',
      label: '1.6 Temporary Storage',
      visibleFields: [{ id: 's1_6', templateNum: '1.6' }],
      displayForTemplateKey: (k) => (k === '1.6' ? '1.5' : k),
      displayForField: (id, tn) => (id === 's1_6' ? '1.5' : tn),
      parentHeadings: {},
    });
    expect(label).toBe('1.5 Temporary Storage');
    expect(label).not.toMatch(/^1\.6\b/);
  });

  it('rewrites a range from visible densified first–last (hidden 2.5 → 2.1 – 2.5)', () => {
    const densify: Record<string, string> = {
      '2.1': '2.1',
      '2.2': '2.2',
      '2.3': '2.3',
      '2.4': '2.4',
      '2.6': '2.5',
    };
    const label = displaySubGroupLabel({
      key: '2',
      label: '2.1 – 2.6 Installation',
      visibleFields: [
        { id: 's2_1', templateNum: '2.1' },
        { id: 's2_2', templateNum: '2.2' },
        { id: 's2_3', templateNum: '2.3' },
        { id: 's2_4', templateNum: '2.4' },
        { id: 's2_6', templateNum: '2.6' },
      ],
      displayForTemplateKey: (k) => k,
      displayForField: (_id, tn) => densify[tn] || tn,
      parentHeadings: {},
    });
    expect(label).toBe('2.1 – 2.5 Installation');
    expect(label).not.toMatch(/2\.6/);
  });

  it('uses displaySectionNum for majors (6 → 6.0)', () => {
    const label = displaySubGroupLabel({
      key: '6',
      label: '6 Pumps and Motors',
      visibleFields: [],
      displayForTemplateKey: () => '6',
      displayForField: (_i, t) => t,
    });
    expect(label).toBe(`${displaySectionNum('6')} Pumps and Motors`);
    expect(label).toBe('6.0 Pumps and Motors');
  });
});
