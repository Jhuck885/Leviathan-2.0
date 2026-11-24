import { describe, expect, it } from 'vitest';
import { parseDocumentNumber, replaceRevisionSegment } from '@/domain/document-number';
import {
  canonicalFloboyDocumentNumber,
  isLegacyFloboyDocumentNumber,
} from '@/domain/config/floboy-stations';
import { isDocumentNumber, checkNumberTarget, manualDivision } from '@/lib/om-number-target';
import { printedDocNumber, displayDocNumber } from '@/lib/om-unnumbered';
import { registerRowForNumber } from '@/lib/register-new-book';

/**
 * The live Current Cortex book is still stored as FB-CTX-OMM-REV0.1 (legacy).
 * Change Number → Revise must emit FLOBOY-CORTEX-OMM-REV… (same baseKey).
 * Print/display stay verbatim until the stored number is rewritten.
 */
describe('FB-CTX legacy → FLOBOY-CORTEX (Change Number / Revise)', () => {
  const legacy = 'FB-CTX-OMM-REV0.1';
  const target = 'FLOBOY-CORTEX-OMM-REV0.1';
  const nextRev = 'FLOBOY-CORTEX-OMM-REV0.2';

  it('parses legacy FB-CTX with the same baseKey as FLOBOY-CORTEX', () => {
    expect(isLegacyFloboyDocumentNumber(legacy)).toBe(true);
    expect(isDocumentNumber(legacy)).toBe(true);
    expect(parseDocumentNumber(legacy)).toEqual({
      projectType: 'FB',
      projectNumber: 'Cortex',
      docType: 'OMM',
      revision: '0.1',
      baseKey: 'FB|Cortex|OMM',
    });
    expect(parseDocumentNumber(target)?.baseKey).toBe('FB|Cortex|OMM');
  });

  it('display/print stay verbatim on legacy until rename; canonical maps to FLOBOY', () => {
    expect(displayDocNumber(legacy)).toBe(legacy);
    expect(printedDocNumber(legacy)).toBe(legacy);
    expect(canonicalFloboyDocumentNumber(legacy)).toBe(target);
  });

  it('Revise (replaceRevisionSegment) migrates legacy → FLOBOY-CORTEX next REV', () => {
    expect(replaceRevisionSegment(legacy, '0.2')).toBe(nextRev);
    expect(replaceRevisionSegment(legacy, '0.1')).toBe(target);
  });

  it('checkNumberTarget allows legacy → FLOBOY correct-mode rename when not Current-blocked', () => {
    expect(manualDivision('FB', legacy)).toBe('FB');
    expect(checkNumberTarget(legacy, target, { division: 'FB' })).toEqual({ ok: true });
    expect(checkNumberTarget(legacy, nextRev, { division: 'FB' })).toEqual({ ok: true });
  });

  it('register row for canonical FLOBOY shares legacy baseKey', () => {
    const row = registerRowForNumber(target, { projectType: 'FB' }, 'test@example.com');
    expect(row?.baseKey).toBe('FB|Cortex|OMM');
    expect(row?.documentNumber).toBe(target);
  });

  it('throwaway 9999997-style legacy revise path yields FLOBOY next REV', () => {
    // Local proof shape: same legacy base, next REV via Change Number → Revise.
    const proof = 'FB-CTX-OMM-REV0.1';
    expect(replaceRevisionSegment(proof, '0.2')).toBe('FLOBOY-CORTEX-OMM-REV0.2');
    expect(printedDocNumber(proof)).toBe(proof);
  });
});
