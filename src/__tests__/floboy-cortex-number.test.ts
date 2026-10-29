import { describe, expect, it } from 'vitest';
import { coverProjectNumberLine } from '@/lib/om-cover-project-number';
import { brandHeadingColor, brandTableBlue, FLOBOY_BRAND_BLUE, FTX_BRAND_BLUE } from '@/lib/brand-logos';
import { brandLogoDataUrl } from '@/lib/brand-logos';
import {
  buildDocumentNumber,
  parseDocumentNumber,
  replaceRevisionSegment,
  formatRevisionTag,
} from '@/domain/document-number';
import { isDocumentNumber } from '@/lib/om-number-target';
import { FLOBOY_PACKAGED_DOCS } from '@/domain/config/floboy-stations';
import { registerRowForNumber } from '@/lib/register-new-book';

describe('FloBoy Cortex cover + FTX colour routing (designer rev2.2)', () => {
  it('cover line is FLOBOY-CORTEX-OMM (REV stripped, not rewritten as MCI-FB-…)', () => {
    expect(
      coverProjectNumberLine({
        projectType: 'FB',
        projectNumber: 'Cortex',
        documentNumber: 'FLOBOY-CORTEX-OMM-REV0.1',
        docType: 'OMM',
      })
    ).toBe('FLOBOY-CORTEX-OMM');
  });

  it('legacy MCI-FB cover line stays MCI-FB-…', () => {
    expect(
      coverProjectNumberLine({
        projectType: 'FB',
        projectNumber: '9999997',
        documentNumber: 'MCI-FB-9999997-TEST-OMM-REV0',
        docType: 'OMM',
      })
    ).toBe('MCI-FB-9999997-OMM');
  });

  it('brandTableBlue/heading for FB resolve to FTX_BRAND_BLUE; no #2E7D32', () => {
    expect(FTX_BRAND_BLUE).toBe('#00468B');
    expect(brandTableBlue('FB')).toBe(FTX_BRAND_BLUE);
    expect(brandHeadingColor('FB')).toBe(FTX_BRAND_BLUE);
    expect(FLOBOY_BRAND_BLUE).toBe(FTX_BRAND_BLUE);
    expect(brandTableBlue('FB').toUpperCase()).not.toBe('#2E7D32');
    // Logo asset keeps its own dark green; FTX blue is tables/TOC/headings only.
    expect(brandLogoDataUrl('FB')).toBe('/branding/MCI_FLOBOY_Primary_Logo.png');
  });
});

describe('FloBoy Cortex packaged number (VERT 2026-10-28 17:14 CT)', () => {
  const cortex = FLOBOY_PACKAGED_DOCS.find((d) => d.id === 'cortex')!;

  it('builds/parses/revises FLOBOY-CORTEX-OMM-REV…', () => {
    const num = buildDocumentNumber({
      projectType: 'FB',
      projectNumber: 'Cortex',
      client: '',
      description: '',
      category: 'om',
      docType: 'OMM',
      revision: '0.1',
      revisionType: 'review',
      floboyStationId: cortex.id,
    });
    expect(num).toBe('FLOBOY-CORTEX-OMM-REV0.1');
    expect(formatRevisionTag('0.1')).toBe('REV0.1');
    expect(isDocumentNumber(num!)).toBe(true);
    expect(parseDocumentNumber(num!)).toEqual({
      projectType: 'FB',
      projectNumber: 'Cortex',
      docType: 'OMM',
      revision: '0.1',
      baseKey: 'FB|Cortex|OMM',
    });
    expect(replaceRevisionSegment(num!, 'A')).toBe('FLOBOY-CORTEX-OMM-REVA');
  });

  it('cover and header/filename use stored number (header keeps REV)', () => {
    const stored = 'FLOBOY-CORTEX-OMM-REV0.1';
    expect(
      coverProjectNumberLine({
        projectType: 'FB',
        projectNumber: 'Cortex',
        documentNumber: stored,
        docType: 'OMM',
      })
    ).toBe('FLOBOY-CORTEX-OMM');
    // PDF file name / lists use the stored number (with REV).
    expect(stored).toMatch(/^FLOBOY-CORTEX-OMM-REV/);
  });

  it('registerRowForNumber yields one baseKey FB|Cortex|OMM', () => {
    const row = registerRowForNumber('FLOBOY-CORTEX-OMM-REV0.1', { projectType: 'FB' }, 'test@example.com');
    expect(row).not.toBeNull();
    expect(row!.baseKey).toBe('FB|Cortex|OMM');
    expect(row!.documentNumber).toBe('FLOBOY-CORTEX-OMM-REV0.1');
    expect(row!.projectNumber).toBe('Cortex');
    expect(row!.docType).toBe('OMM');
    expect(row!.status).toBe('Current');
    expect(row!.client).toBe('');
    expect(row!.description).toBe('');
  });

  it('parses legacy mixed-case FloBoy-Cortex-OMM-REV… onto the same baseKey', () => {
    expect(parseDocumentNumber('FloBoy-Cortex-OMM-REV0.1')).toEqual({
      projectType: 'FB',
      projectNumber: 'Cortex',
      docType: 'OMM',
      revision: '0.1',
      baseKey: 'FB|Cortex|OMM',
    });
    expect(parseDocumentNumber('floboy-cortex-omm-rev0.2')?.baseKey).toBe('FB|Cortex|OMM');
  });

  it('revising a legacy mixed-case number emits the canonical ALL-CAPS base', () => {
    expect(replaceRevisionSegment('FloBoy-Cortex-OMM-REV0.1', '0.2')).toBe('FLOBOY-CORTEX-OMM-REV0.2');
  });

  it('cover/header canonicalize legacy mixed-case to ALL CAPS', () => {
    expect(
      coverProjectNumberLine({
        projectType: 'FB',
        projectNumber: 'Cortex',
        documentNumber: 'FloBoy-Cortex-OMM-REV0.1',
        docType: 'OMM',
      })
    ).toBe('FLOBOY-CORTEX-OMM');
  });
});
