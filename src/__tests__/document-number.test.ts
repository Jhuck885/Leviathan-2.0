import { describe, expect, it } from 'vitest';
import {
  buildBaseKey,
  buildDocumentNumber,
  formatRevisionTag,
  parseDocumentNumber,
  replaceRevisionSegment,
  type DocumentNumberParts,
} from '@/domain/document-number';
import { FLOBOY_BRAND_PREFIX, FLOBOY_STATIONS } from '@/domain/config/floboy-stations';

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

describe('FloBoy station document numbers (FP-CTX-…)', () => {
  const cortex = FLOBOY_STATIONS.find((s) => s.id === 'cortex')!;
  const fbParts = {
    ...parts,
    projectType: 'FB',
    projectNumber: '9999997',
    floboyStationId: cortex.id,
    revision: '0.1',
  } as DocumentNumberParts;

  it('exposes Cortex as the first config-driven station', () => {
    expect(FLOBOY_BRAND_PREFIX).toBe('FP');
    expect(cortex.code).toBe('CTX');
    expect(cortex.label).toBe('Cortex');
  });

  it('builds FP-CTX-<doc#>-OMM-REV… and parses back with station baseKey', () => {
    const num = buildDocumentNumber(fbParts);
    expect(num).toBe('FP-CTX-9999997-OMM-REV0.1');
    expect(parseDocumentNumber(num!)).toEqual({
      projectType: 'FB',
      projectNumber: '9999997',
      docType: 'OMM',
      revision: '0.1',
      baseKey: 'FB|CTX|9999997|OMM',
      stationCode: 'CTX',
    });
    expect(buildBaseKey('FB', '9999997', 'OMM', 'CTX')).toBe('FB|CTX|9999997|OMM');
  });

  it('refuses FB without a known station id', () => {
    expect(buildDocumentNumber({ ...fbParts, floboyStationId: null })).toBeNull();
    expect(buildDocumentNumber({ ...fbParts, floboyStationId: 'nope' })).toBeNull();
  });

  it('still parses legacy MCI-FB-… numbers without a station', () => {
    expect(parseDocumentNumber('MCI-FB-9999997-OMM-REV0')).toEqual({
      projectType: 'FB',
      projectNumber: '9999997',
      docType: 'OMM',
      revision: '0',
      baseKey: 'FB|9999997|OMM',
    });
  });
});
