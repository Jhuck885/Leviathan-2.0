import { describe, expect, it } from 'vitest';
import {
  ASSIGN_INVALID_MESSAGE,
  checkNumberTarget,
  isDocumentNumber,
  missingDocTypeHint,
  PLACEHOLDER_TARGET_MESSAGE,
  RENAME_INVALID_MESSAGE,
  TEMPLATE_TARGET_MESSAGE,
} from '@/lib/om-number-target';

const UNNUMBERED = 'UNNUMBERED-aaaaaaaaaaaaaaaaaaaa';
const TYPED_NUMBER = 'MCI-TRT-167230-SANDALS-ST LUCIA RO-REV0.1';
const EN = '\u2013';

describe('missingDocTypeHint', () => {
  it("explains the typed number and suggests the -OMM fix", () => {
    const hint = missingDocTypeHint(TYPED_NUMBER);
    expect(hint).toEqual({
      message: 'Add the document type before REV, for example \u2026-ST LUCIA RO-OMM-REV0.1 (OMM, MNT, SOP, WSP).',
      suggestion: 'MCI-TRT-167230-SANDALS-ST LUCIA RO-OMM-REV0.1',
    });
    expect(isDocumentNumber(hint!.suggestion)).toBe(true);
  });

  it('keeps en dashes in the en-dash form', () => {
    const hint = missingDocTypeHint(`MCI${EN}TRT-167230${EN}SANDALS${EN}ST LUCIA RO${EN}REV0.1`);
    expect(hint?.suggestion).toBe(`MCI${EN}TRT-167230${EN}SANDALS${EN}ST LUCIA RO${EN}OMM${EN}REV0.1`);
    expect(hint?.message).toContain(`\u2026${EN}ST LUCIA RO${EN}OMM${EN}REV0.1`);
    expect(isDocumentNumber(hint!.suggestion)).toBe(true);
  });

  it('handles lowercase input and the short form with no client/description', () => {
    const lower = missingDocTypeHint('mci-trt-167230-sandals-st lucia ro-rev0.1');
    expect(lower?.suggestion).toBe('mci-trt-167230-sandals-st lucia ro-OMM-rev0.1');
    expect(isDocumentNumber(lower!.suggestion)).toBe(true);
    expect(missingDocTypeHint('MCI-PS-9999997-REV0')?.suggestion).toBe('MCI-PS-9999997-OMM-REV0');
  });

  it("uses the manual's own known type, never PCN", () => {
    expect(missingDocTypeHint(TYPED_NUMBER, { docType: 'MNT' })?.suggestion).toBe('MCI-TRT-167230-SANDALS-ST LUCIA RO-MNT-REV0.1');
    expect(missingDocTypeHint(TYPED_NUMBER, { docType: 'sop' })?.message).toContain('-SOP-REV0.1');
    expect(missingDocTypeHint(TYPED_NUMBER, { docType: 'PCN' })?.suggestion).toContain('-OMM-REV0.1');
    expect(missingDocTypeHint(TYPED_NUMBER, { docType: 'XYZ' })?.suggestion).toContain('-OMM-REV0.1');
  });

  it('rename wording keeps the PCN option', () => {
    expect(missingDocTypeHint(TYPED_NUMBER, { rename: true })?.message).toBe(
      'Add the document type before REV, for example \u2026-ST LUCIA RO-OMM-REV0.1 (OMM, MNT, SOP, WSP), or enter a PCN number.'
    );
  });

  it('falls back to a short example when the segment is long', () => {
    const long = 'MCI-TRT-167230-SANDALS-A VERY LONG DESCRIPTION SEGMENT-REV0.1';
    expect(missingDocTypeHint(long)?.message).toBe('Add the document type before REV, for example \u2026-OMM-REV0.1 (OMM, MNT, SOP, WSP).');
  });

  it('gives nothing for other failures or numbers that already pass', () => {
    for (const s of [
      'MCI-TRT-167230-SANDALS-ST LUCIA RO-OMM-REV0.1', // known type: passes
      'MCI-PS-9999997-E2E-TEST-MNT-REV0',
      'PCN-12',
      'PCN-12-REV0',
      UNNUMBERED,
      'UNNUMBERED-x-REV0',
      'TEMPLATE::abc-REV0',
      'MCI-TRT-167230-SANDALS-ST LUCIA RO', // no REV
      'MCI-XX-167230-SANDALS-REV0.1', // unknown division
      'ABC-TRT-167230-SANDALS-REV0.1',
      '',
    ]) {
      expect(missingDocTypeHint(s), s).toBeNull();
    }
    expect(missingDocTypeHint(undefined)).toBeNull();
  });

  it('stays out of the way when adding the type would not fix it', () => {
    // Project number with a space: the validator refuses it with or without a doc type.
    expect(missingDocTypeHint('MCI-TRT-167 230-SANDALS-REV0.1')).toBeNull();
    expect(checkNumberTarget(UNNUMBERED, 'MCI-TRT-167 230-SANDALS-REV0.1')).toEqual({ ok: false, error: ASSIGN_INVALID_MESSAGE });
  });
});

describe('checkNumberTarget uses the specific message only for a missing doc type', () => {
  it('assign (unnumbered source)', () => {
    expect(checkNumberTarget(UNNUMBERED, TYPED_NUMBER)).toEqual({
      ok: false,
      error: 'Add the document type before REV, for example \u2026-ST LUCIA RO-OMM-REV0.1 (OMM, MNT, SOP, WSP).',
      suggestion: 'MCI-TRT-167230-SANDALS-ST LUCIA RO-OMM-REV0.1',
    });
    expect(checkNumberTarget(UNNUMBERED, 'MCI-TRT-167230-SANDALS-ST LUCIA RO-OMM-REV0.1', { division: 'TRT' })).toEqual({ ok: true });
    expect(checkNumberTarget(UNNUMBERED, 'nonsense')).toEqual({ ok: false, error: ASSIGN_INVALID_MESSAGE });
    expect(checkNumberTarget(UNNUMBERED, 'TEMPLATE::x')).toEqual({ ok: false, error: TEMPLATE_TARGET_MESSAGE });
    expect(checkNumberTarget(UNNUMBERED, 'UNNUMBERED-bbbbbbbbbbbbbbbbbbbb')).toEqual({ ok: false, error: PLACEHOLDER_TARGET_MESSAGE });
  });

  it('rename (numbered source) keeps PCN wording', () => {
    const r = checkNumberTarget('MCI-TRT-9999997-OMM-REV0', TYPED_NUMBER);
    expect(r).toMatchObject({ ok: false, suggestion: 'MCI-TRT-167230-SANDALS-ST LUCIA RO-OMM-REV0.1' });
    expect(!r.ok && r.error).toMatch(/or enter a PCN number\.$/);
    expect(checkNumberTarget('MCI-TRT-9999997-OMM-REV0', 'nonsense')).toEqual({ ok: false, error: RENAME_INVALID_MESSAGE });
  });

  it('a suggestion still goes through the division check on submit', () => {
    const r = checkNumberTarget(UNNUMBERED, 'MCI-TRT-167230-SANDALS-ST LUCIA RO-OMM-REV0.1', { division: 'PS' });
    expect(r.ok).toBe(false);
  });
});

describe('missingDocTypeHint: a wrong doc type is not a missing one', () => {
  it('keeps the current message when the parser reads a short code before REV as the doc type', () => {
    expect(missingDocTypeHint('MCI\u2013PS-123\u2013A\u2013B\u2013IOM\u2013REV0')).toBeNull();
    expect(missingDocTypeHint('MCI-PS-123-ACME-DESC-XYZ-REV0')).toBeNull();
    expect(missingDocTypeHint('MCI-PS-123-ACME-IOM-REV0')).toBeNull();
    // Trade-off: a short description right before REV reads the same way, so it keeps the current message too.
    expect(missingDocTypeHint('MCI-PS-123-OLDJOB-WET-REV0')).toBeNull();
  });
});

describe('missingDocTypeHint input cap', () => {
  it('reads at most 200 characters, like the register lookup', () => {
    const long = 'MCI-TRT-167230-SANDALS-' + 'X'.repeat(200) + '-REV0.1';
    expect(missingDocTypeHint(long)).toBeNull();
    expect(missingDocTypeHint('MCI-TRT-167230-SANDALS-ST LUCIA RO-REV0.1')).not.toBeNull();
  });
});
