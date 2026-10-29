import { describe, expect, it } from 'vitest';
import {
  buildBaseKey,
  buildDocumentNumber,
  formatRevisionTag,
  parseDocumentNumber,
  replaceRevisionSegment,
  type DocumentNumberParts,
} from '@/domain/document-number';
import { FLOBOY_STATIONS } from '@/domain/config/floboy-stations';

const parts = {
  projectType: 'PS',
  projectNumber: ' 12345 ',
  client: 'Acme',
  description: 'Lift Station',
  category: 'OM',
  docType: 'OMM',
  revision: '0',
  revisionType: 'Initial',
} as unknown as DocumentNumberParts;

describe('document number', () => {
  it('formats revision tags', () => {
    expect(formatRevisionTag('1')).toBe('REV1');
    expect(formatRevisionTag('rev2')).toBe('REV2');
    expect(formatRevisionTag('  ')).toBe('');
  });

  it('builds and parses back to the same key and revision', () => {
    const num = buildDocumentNumber(parts);
    expect(num).toBe('MCI\u2013PS-12345\u2013Acme\u2013Lift Station\u2013OMM\u2013REV0');
    expect(parseDocumentNumber(num!)).toEqual({
      projectType: 'PS',
      projectNumber: '12345',
      docType: 'OMM',
      revision: '0',
      baseKey: 'PS|12345|OMM',
    });
  });

  it('replaces only the revision segment', () => {
    const num = buildDocumentNumber(parts)!;
    const next = replaceRevisionSegment(num, '1');
    expect(next).toBe(num.replace(/REV0$/, 'REV1'));
    expect(parseDocumentNumber(next!)?.baseKey).toBe('PS|12345|OMM');
  });

  it('returns null for incomplete input and unparseable strings', () => {
    expect(buildDocumentNumber({ ...parts, projectNumber: ' ' })).toBeNull();
    expect(parseDocumentNumber('not a number')).toBeNull();
  });

  it('builds PCN numbers', () => {
    expect(buildDocumentNumber({ ...parts, docType: 'PCN', projectNumber: 'PCN-77' })).toBe('PCN-77');
  });
});

describe('FloBoy Cortex packaged document numbers (FLOBOY-CORTEX-OMM-REV…)', () => {
  const cortex = FLOBOY_STATIONS.find((s) => s.id === 'cortex')!;
  const fbParts = {
    ...parts,
    projectType: 'FB',
    projectNumber: 'Cortex',
    floboyStationId: cortex.id,
    revision: '0.1',
  } as DocumentNumberParts;

  it('exposes Cortex as the packaged doc with fixed documentBase', () => {
    expect(cortex.documentBase).toBe('FLOBOY-CORTEX-OMM');
    expect(cortex.baseKey).toBe('FB|Cortex|OMM');
    expect(cortex.label).toBe('Cortex');
  });

  it('builds FLOBOY-CORTEX-OMM-REV… and parses back with fixed baseKey', () => {
    const num = buildDocumentNumber(fbParts);
    expect(num).toBe('FLOBOY-CORTEX-OMM-REV0.1');
    expect(parseDocumentNumber(num!)).toEqual({
      projectType: 'FB',
      projectNumber: 'Cortex',
      docType: 'OMM',
      revision: '0.1',
      baseKey: 'FB|Cortex|OMM',
    });
    expect(buildBaseKey('FB', 'Cortex', 'OMM')).toBe('FB|Cortex|OMM');
  });

  it('revises only the REV segment', () => {
    const num = buildDocumentNumber({ ...fbParts, revision: '0.1' })!;
    expect(replaceRevisionSegment(num, '0.2')).toBe('FLOBOY-CORTEX-OMM-REV0.2');
  });

  it('refuses FB without a known packaged doc id', () => {
    expect(buildDocumentNumber({ ...fbParts, floboyStationId: null })).toBeNull();
    expect(buildDocumentNumber({ ...fbParts, floboyStationId: 'nope' })).toBeNull();
  });

  it('still parses legacy MCI-FB-… numbers without a packaged id', () => {
    expect(parseDocumentNumber('MCI-FB-9999997-OMM-REV0')).toEqual({
      projectType: 'FB',
      projectNumber: '9999997',
      docType: 'OMM',
      revision: '0',
      baseKey: 'FB|9999997|OMM',
    });
  });

  it('legacy mixed-case FloBoy-Cortex-OMM-REV… parses to the same baseKey', () => {
    expect(parseDocumentNumber('FloBoy-Cortex-OMM-REV0.1')).toEqual({
      projectType: 'FB',
      projectNumber: 'Cortex',
      docType: 'OMM',
      revision: '0.1',
      baseKey: 'FB|Cortex|OMM',
    });
    expect(replaceRevisionSegment('FloBoy-Cortex-OMM-REV0.1', '0.2')).toBe('FLOBOY-CORTEX-OMM-REV0.2');
  });
});
