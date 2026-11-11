import { describe, expect, it } from 'vitest';
import { printedDocNumber } from '@/lib/om-unnumbered';
import { pageHeaderHtml, renderCoverPageHtml, emptyCover } from '@/lib/om-front-matter';
import { coverJobTitle } from '@/lib/om-cover-title';
import { defaultCoverJobTitleFor, SHARED_DEFAULT_COVER_JOB_TITLE } from '@/domain/config/project-types';

/** Builders / doc shapes VERT listed for parity. */
const CASES: { name: string; projectType: string; documentNumber: string; docType?: string }[] = [
  { name: 'PS OMM', projectType: 'PS', documentNumber: 'MCI-PS-9999997-OMM-REV0' },
  { name: 'PS WSP', projectType: 'PS', documentNumber: 'MCI-PS-9999997-WSP-REV0', docType: 'WSP' },
  { name: 'PS MNT', projectType: 'PS', documentNumber: 'MCI-PS-9999997-MNT-REV0', docType: 'MNT' },
  { name: 'PS PCN', projectType: 'PS', documentNumber: 'PCN-9999997', docType: 'PCN' },
  { name: 'TRT/WET OMM', projectType: 'TRT', documentNumber: 'MCI-TRT-9999997-OMM-REV0' },
  { name: 'CP OMM', projectType: 'CP', documentNumber: 'MCI-CP-9999997-OMM-REV0' },
  { name: 'FB Cortex', projectType: 'FB', documentNumber: 'FLOBOY-CORTEX-OMM-REV0.1' },
  { name: 'FB legacy', projectType: 'FB', documentNumber: 'MCI-FB-9999997-OMM-REV0' },
  { name: 'ENG OMM', projectType: 'ENG', documentNumber: 'MCI-ENG-9999997-OMM-REV0' },
];

describe('cover number === header number (every builder)', () => {
  for (const c of CASES) {
    it(`${c.name}: cover prints the same string as the header`, () => {
      const want = printedDocNumber(c.documentNumber);
      expect(want.length).toBeGreaterThan(0);
      expect(want).not.toMatch(/REV.*REV/i);

      const header = pageHeaderHtml(c.projectType, c.documentNumber);
      expect(header.replace(/<wbr>/g, "")).toContain(want);

      const cover = renderCoverPageHtml(
        {
          documentNumber: c.documentNumber,
          projectType: c.projectType,
          projectNumber: '9999997',
          client: '',
          description: '',
          docType: c.docType,
        },
        { ...emptyCover(), projectTitle: 'Site', systemSpecs: '', numberLineAbove: '', numberLineBelow: '' }
      );
      expect(cover).toContain(want);
      // Number line equals header expression exactly
      expect(printedDocNumber(c.documentNumber)).toBe(want);
    });
  }

  it('Cortex never doubles REV', () => {
    expect(printedDocNumber('FLOBOY-CORTEX-OMM-REV0.1')).toBe('FLOBOY-CORTEX-OMM-REV0.1');
    expect(printedDocNumber('FLOBOY-CORTEX-OMM-REV0.1')).not.toMatch(/REV0\.1.*REV/i);
  });
});

describe('cover job title: unset / edit / clear', () => {
  it('unset (empty) prints template default — FB and PS byte-identical strings', () => {
    expect(coverJobTitle({ projectType: 'FB', projectTitle: '', description: '', client: '' })).toBe(
      'FloBoy Standard Turf System'
    );
    expect(coverJobTitle({ projectType: 'PS', projectTitle: '', description: '', client: '' })).toBe(
      'FTX Standard Turf MPC System'
    );
    expect(coverJobTitle({ projectType: 'TRT', projectTitle: '' })).toBe(SHARED_DEFAULT_COVER_JOB_TITLE);
    expect(defaultCoverJobTitleFor('FB')).toBe('FloBoy Standard Turf System');
  });

  it('edited value prints the edit', () => {
    expect(coverJobTitle({ projectType: 'FB', projectTitle: 'My Site' })).toBe('My Site');
  });

  it('cleared (null) prints nothing', () => {
    expect(coverJobTitle({ projectType: 'FB', projectTitle: null, description: 'ignored', client: 'ignored' })).toBe(
      ''
    );
  });

  it('defaults come from project-type config (parity keys)', () => {
    for (const code of ['PS', 'FB', 'TRT', 'CP', 'ENG'] as const) {
      expect(typeof defaultCoverJobTitleFor(code)).toBe('string');
      expect(defaultCoverJobTitleFor(code).length).toBeGreaterThan(0);
    }
  });
});
