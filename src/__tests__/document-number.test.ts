import { describe, expect, it } from 'vitest';
import {
  buildDocumentNumber,
  formatRevisionTag,
  parseDocumentNumber,
  replaceRevisionSegment,
  type DocumentNumberParts,
} from '@/domain/document-number';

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
