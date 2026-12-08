import { describe, expect, it } from 'vitest';
import {
  COPY_EXISTS_MESSAGE,
  COPY_FAILED_MESSAGE,
  COPY_SAME_NUMBER_MESSAGE,
  copyNumberProblem,
  copyNumberStart,
  copyServerError,
  normalizeCopyNumber,
} from '@/lib/om-copy-number';

const FROM = 'MCI\u2013TRT-9999997\u2013PLH\u2013COCO\u2013OMM\u2013REV0.1';

describe('normalizeCopyNumber', () => {
  it('gives plain hyphens the en-dash form', () => {
    expect(normalizeCopyNumber('MCI-TRT-9999998-PLH-COCO-OMM-REV0.1')).toBe('MCI\u2013TRT-9999998\u2013PLH\u2013COCO\u2013OMM\u2013REV0.1');
  });
  it('turns em dashes into en dashes and trims', () => {
    expect(normalizeCopyNumber('  MCI\u2014TRT-9999998\u2014PLH\u2014COCO\u2014OMM\u2014REV0.1 ')).toBe('MCI\u2013TRT-9999998\u2013PLH\u2013COCO\u2013OMM\u2013REV0.1');
  });
  it('fixes the hyphen typed after the project number', () => {
    expect(normalizeCopyNumber('MCI\u2013TRT-0000562-SNDL\u2013STL\u2013OMM\u2013REV0.1')).toBe('MCI\u2013TRT-0000562\u2013SNDL\u2013STL\u2013OMM\u2013REV0.1');
  });
  it('leaves a number it cannot read alone', () => {
    expect(normalizeCopyNumber('MCI-TRT-1-A-B-C-D-OMM-REV0.1')).toBe('MCI-TRT-1-A-B-C-D-OMM-REV0.1');
    expect(normalizeCopyNumber('hello')).toBe('hello');
  });
});

describe('copyNumberStart', () => {
  it('selects the project number', () => {
    const s = copyNumberStart(FROM)!;
    expect(FROM.slice(s.selStart, s.selEnd)).toBe('9999997');
  });
  it('is null for numbers with no project part to edit', () => {
    expect(copyNumberStart('UNNUMBERED-abcdefghij0123456789')).toBeNull();
    expect(copyNumberStart('PCN-12')).toBeNull();
  });
});

describe('copyNumberProblem', () => {
  it('accepts a new full number, with plain hyphens', () => {
    expect(copyNumberProblem(FROM, 'MCI-TRT-9999998-PLH-COCO-OMM-REV0.1')).toBe('');
  });
  it('says the same number is the same', () => {
    expect(copyNumberProblem(FROM, FROM)).toBe(COPY_SAME_NUMBER_MESSAGE);
  });
  it('explains a bad number with an example', () => {
    expect(copyNumberProblem(FROM, 'abc')).toMatch(/not a full document number.*MCI\u2013TRT-0000630\u2013PLH\u2013COCO\u2013OMM\u2013REV0\.1/);
    expect(copyNumberProblem(FROM, '')).toBe('Type the new document number.');
  });
});

describe('copyServerError', () => {
  it('maps the book-exists answer and server faults', () => {
    expect(copyServerError(409, 'X already has a book. Open that number or pick a different one.', FROM)).toBe(COPY_EXISTS_MESSAGE);
    expect(copyServerError(500, 'Could not copy the book.', FROM)).toBe(COPY_FAILED_MESSAGE);
    expect(copyServerError(401, 'Unauthorized', FROM)).toMatch(/signed out/);
  });
  it('passes the plain division and register answers through', () => {
    const m = 'This number is for division PS, but this manual is TRT. Use a TRT number.';
    expect(copyServerError(400, m, FROM)).toBe(m);
  });
});

describe('the copy flow uses no browser dialog boxes', () => {
  it.each(['src/components/OmCopyBookButton.tsx', 'src/components/OmCopyBookDialog.tsx'])('%s', async (file) => {
    const { readFileSync } = await import('node:fs');
    expect(readFileSync(file, 'utf8')).not.toMatch(/\b(?:window\.)?(?:prompt|confirm|alert)\(/);
  });
});
