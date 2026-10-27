import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import {
  ASSIGN_INVALID_MESSAGE,
  DASH_TARGET_MESSAGE,
  PCN_SOURCE_MESSAGE,
  PCN_TARGET_MESSAGE,
  PLACEHOLDER_TARGET_MESSAGE,
  RENAME_INVALID_MESSAGE,
  TEMPLATE_TARGET_MESSAGE,
  checkNumberTarget,
  COVER_NUMBER_EXAMPLE,
  DOCUMENT_NUMBER_EXAMPLE,
  isDocumentNumber,
  manualDivision,
} from '@/lib/om-number-target';
import { docTypeNameFor } from '@/lib/om-wsp-detect';
import { DOC_TYPE_NAMES } from '@/domain/config/taxonomies';
import { buildDocumentNumber, parseDocumentNumber } from '@/domain/document-number';
import { assignDocumentNumber } from '@/lib/om-assign-number';
import { draftDeletePrompt, savedTimeCentral } from '@/lib/om-unnumbered';

const U = 'UNNUMBERED-abcdefghij0123456789';
const SHORT = 'MCI-PS-9999997-OMM-REV0';
const VALID = [
  SHORT,
  'MCI-PS-9999997-E2E-OMM-REV0',
  'MCI-TRT-0000502-ACME-PLANT-OMM-REV0.1',
  'MCI\u2013PS-9999997\u2013OMM\u2013REV0',
  'MCI\u2013PS-12345\u2013CLIENT\u2013DESC\u2013OMM\u2013REV0.1',
  'mci-ps-9999997-omm-rev0',
];
const INVALID = ['not a number', 'MCI-PS-9999997', 'MCI-PS-OMM-REV0', 'MCI-XX-123-OMM-REV0', 'MCI-PS-123-XYZ-REV0', 'PS-9999997-OMM-REV0', '', U];

describe('shared number check (rename route and Assign number)', () => {
  it('accepts the short and the full forms', () => {
    for (const n of VALID) expect(isDocumentNumber(n), n).toBe(true);
  });

  it('rejects numbers that are not MCI document numbers, and placeholder keys', () => {
    for (const n of INVALID) expect(isDocumentNumber(n), n).toBe(false);
  });

  it('the short form parses with the right baseKey; a short form needs a known docType', () => {
    expect(parseDocumentNumber(SHORT)).toEqual({ projectType: 'PS', projectNumber: '9999997', docType: 'OMM', revision: '0', baseKey: 'PS|9999997|OMM' });
    expect(parseDocumentNumber('MCI-PS-123-ACME-PLANT-OMM-REV0.1')?.baseKey).toBe('PS|123|OMM');
    for (const dt of ['OMM', 'SOP', 'MNT', 'WSP']) expect(parseDocumentNumber(`MCI-PS-123-${dt}-REV0`)?.docType).toBe(dt);
    expect(parseDocumentNumber('MCI-PS-123-XYZ-REV0')).toBeNull();
  });

  it('stored numbers main could read still parse (lenient parser); targets stay strict', () => {
    const stored: [string, string, string][] = [
      ['MCI\u2013PS-123\u2013A\u2013B\u2013IOM\u2013REV0', '123', 'IOM'],
      ['MCI\u2013PS-123\u2013Acme\u2013Desc\u2013XYZ\u2013REV0', '123', 'XYZ'],
      ['MCI-PS-12_3-ACME-OMM-REV0', '12_3', 'OMM'],
      ['MCI-PS-12 3-ACME-OMM-REV0', '12 3', 'OMM'],
      ['MCI-PS-12/3-ACME-OMM-REV0', '12/3', 'OMM'],
      ['MCI-PS-12#3-ACME-OMM-REV0', '12#3', 'OMM'],
      ['MCI-PS-123-ACME-IOM-REV0', '123', 'IOM'],
    ];
    for (const [n, projectNumber, docType] of stored) {
      expect(parseDocumentNumber(n), n).toMatchObject({ projectType: 'PS', projectNumber, docType });
      expect(isDocumentNumber(n), n).toBe(false);
      expect(checkNumberTarget(SHORT, n)).toEqual({ ok: false, error: RENAME_INVALID_MESSAGE });
    }
  });

  it('en-dash targets the parser does not read are refused with the hyphen hint; built en-dash numbers still pass', () => {
    for (const t of ['MCI\u2013PS\u20139999997\u2013OMM\u2013REV0', 'mci\u2013ps\u20139999997\u2013omm\u2013rev0']) {
      expect(checkNumberTarget(SHORT, t), t).toEqual({ ok: false, error: DASH_TARGET_MESSAGE });
      expect(checkNumberTarget(U, t), t).toEqual({ ok: false, error: DASH_TARGET_MESSAGE });
    }
    expect(checkNumberTarget(SHORT, 'MCI\u2013PS\u2013123\u2013XYZ\u2013REV0')).toEqual({ ok: false, error: RENAME_INVALID_MESSAGE });
    expect(checkNumberTarget(SHORT, 'MCI\u2013PS-12345\u2013CLIENT\u2013DESC\u2013OMM\u2013REV0.1')).toEqual({ ok: true });
  });

  it('checkNumberTarget: assign', () => {
    expect(checkNumberTarget(U, SHORT)).toEqual({ ok: true });
    expect(checkNumberTarget(U, 'MCI-PS-9999997')).toEqual({ ok: false, error: ASSIGN_INVALID_MESSAGE });
    expect(checkNumberTarget(U, 'PCN-77')).toEqual({ ok: false, error: ASSIGN_INVALID_MESSAGE });
    expect(checkNumberTarget(U, U)).toEqual({ ok: true });
  });

  it('checkNumberTarget: numbered Change #', () => {
    expect(checkNumberTarget(SHORT, SHORT)).toEqual({ ok: true });
    expect(checkNumberTarget(SHORT, 'MCI-PS-9999997-E2E-OMM-REV0')).toEqual({ ok: true });
    expect(checkNumberTarget(SHORT, 'PCN-77')).toEqual({ ok: false, error: PCN_TARGET_MESSAGE });
    expect(checkNumberTarget('PCN-12', 'PCN-77')).toEqual({ ok: true });
    expect(checkNumberTarget(SHORT, U)).toEqual({ ok: false, error: PLACEHOLDER_TARGET_MESSAGE });
    expect(checkNumberTarget(SHORT, 'UNNUMBERED-x')).toEqual({ ok: false, error: PLACEHOLDER_TARGET_MESSAGE });
    expect(checkNumberTarget(SHORT, 'TEMPLATE::user:x')).toEqual({ ok: false, error: TEMPLATE_TARGET_MESSAGE });
    expect(checkNumberTarget(SHORT, 'anything else')).toEqual({ ok: false, error: RENAME_INVALID_MESSAGE });
  });

  it('every code docTypeNameFor names also parses, including the WS alias', () => {
    for (const code of Object.keys(DOC_TYPE_NAMES)) {
      expect(docTypeNameFor(code)).toBe(DOC_TYPE_NAMES[code]);
      expect(parseDocumentNumber(`MCI-PS-123-ACME-${code}-REV0`)?.docType, code).toBe(code);
    }
    expect(docTypeNameFor('ws')).toBe('Written Specs');
    expect(docTypeNameFor('XYZ')).toBe('XYZ');
    expect(parseDocumentNumber('MCI\u2013PS-12345\u2013Acme\u2013Lift Station\u2013WS\u2013REV0')?.baseKey).toBe('PS|12345|WS');
  });

  it('manualDivision: a parsed MCI number decides; otherwise ctx (PROJECT_TYPES codes) for PCN, unparsed and unnumbered books', () => {
    expect(manualDivision('TRT', U)).toBe('TRT');
    expect(manualDivision('trt', U)).toBe('TRT');
    expect(manualDivision('WET', U)).toBeNull();
    expect(manualDivision(undefined, U)).toBeNull();
    expect(manualDivision('', 'MCI-CP-1-OMM-REV0')).toBe('CP');
    expect(manualDivision('TRT', 'MCI-PS-1-OMM-REV0')).toBe('PS');
    expect(manualDivision('TRT', 'MCI\u2013PS-12345\u2013A\u2013B\u2013OMM\u2013REV0')).toBe('PS');
    expect(manualDivision('TRT', 'PCN-12')).toBe('TRT');
    expect(manualDivision('TRT', 'something else')).toBe('TRT');
    expect(manualDivision(undefined, 'PCN-12')).toBeNull();
  });

  it('PCN: a stored PCN key with an en dash can move to another PCN', () => {
    expect(checkNumberTarget('PCN\u201312', 'PCN-77')).toEqual({ ok: true });
    expect(checkNumberTarget('PCN\u201412', 'PCN-77')).toEqual({ ok: true });
    expect(checkNumberTarget('PCN-12', 'PCN\u201377')).toEqual({ ok: false, error: DASH_TARGET_MESSAGE });
    expect(checkNumberTarget(SHORT, 'PCN\u201377')).toEqual({ ok: false, error: RENAME_INVALID_MESSAGE });
  });

  it('PCN: a PCN manual can only take another PCN number', () => {
    for (const from of ['PCN-12', 'PCN\u201312', 'PCN\u201412']) {
      for (const to of [SHORT, 'MCI-TRT-9999997-OMM-REV0', DOCUMENT_NUMBER_EXAMPLE]) {
        expect(checkNumberTarget(from, to)).toEqual({ ok: false, error: PCN_SOURCE_MESSAGE });
        expect(checkNumberTarget(from, to, { division: 'PS' })).toEqual({ ok: false, error: PCN_SOURCE_MESSAGE });
      }
      expect(checkNumberTarget(from, 'PCN-77')).toEqual({ ok: true });
      expect(checkNumberTarget(from, from)).toEqual({ ok: true });
    }
    // Other rules are unchanged: MCI books cannot take PCN numbers, and division still has to match.
    expect(checkNumberTarget(SHORT, 'PCN-77')).toEqual({ ok: false, error: PCN_TARGET_MESSAGE });
    expect(checkNumberTarget(SHORT, 'MCI-PS-9999997-OMM-REV0.1', { division: 'PS' })).toEqual({ ok: true });
    expect(checkNumberTarget(SHORT, 'MCI-TRT-9999997-OMM-REV0', { division: 'PS' }).ok).toBe(false);
  });

  it('checkNumberTarget: division must match; same number and PCN are exempt; unknown division is not checked', () => {
    expect(checkNumberTarget(U, 'MCI-TRT-1-OMM-REV0', { division: 'TRT' })).toEqual({ ok: true });
    const bad = checkNumberTarget(U, 'MCI-PS-1-OMM-REV0', { division: 'TRT' });
    expect(bad.ok).toBe(false);
    expect(!bad.ok && bad.error).toMatch(/division PS, but this manual is TRT/);
    expect(checkNumberTarget(SHORT, 'MCI-TRT-1-OMM-REV0', { division: 'PS' }).ok).toBe(false);
    expect(checkNumberTarget(SHORT, SHORT, { division: 'TRT' })).toEqual({ ok: true });
    expect(checkNumberTarget('PCN-12', 'PCN-77', { division: 'TRT' })).toEqual({ ok: true });
    expect(checkNumberTarget(U, 'MCI-PS-1-OMM-REV0', { division: null })).toEqual({ ok: true });
  });

  it('Assign number on the client refuses another division before flushing', async () => {
    const flush = vi.fn(async () => true);
    const fetchImpl = vi.fn(async () => new Response('{}', { status: 200 }));
    const r = await assignDocumentNumber({ from: U, to: SHORT, patch: {}, flush, fetchImpl, division: 'TRT' });
    expect(r.ok).toBe(false);
    expect(flush).not.toHaveBeenCalled();
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('Assign number on the client accepts the short number and calls the rename route', async () => {
    const flush = vi.fn(async () => true);
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ ok: true, ctx: { documentNumber: SHORT } }), { status: 200 }));
    const r = await assignDocumentNumber({ from: U, to: SHORT, patch: {}, flush, fetchImpl });
    expect(r).toEqual({ ok: true, ctx: { documentNumber: SHORT } });
    expect(flush).toHaveBeenCalledTimes(1);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
});

describe('Drafts list delete prompt', () => {
  it('names division, label and saved time (Central) for an unnumbered manual', () => {
    const p = draftDeletePrompt({ documentNumber: U, projectType: 'TRT', manualStatus: 'Master', updatedAt: '2026-10-19T18:16:39.804Z' });
    expect(p).toBe(
      'Delete this unnumbered manual?\n\nDivision: TRT – WET water treatment\nLabel: Master\nSaved: Oct 19, 2026, 1:16 PM CT\n\nThe book is deleted.'
    );
    expect(p).not.toContain('UNNUMBERED');
  });

  it('defaults the label to Working and tolerates missing fields', () => {
    const p = draftDeletePrompt({ documentNumber: U });
    expect(p).toContain('Division: Unknown division');
    expect(p).toContain('Label: Working');
    expect(p).toContain('Saved: unknown');
  });

  it('uses Central time across daylight saving', () => {
    expect(savedTimeCentral('2026-01-15T18:00:00Z')).toBe('Jan 15, 2026, 12:00 PM CT');
    expect(savedTimeCentral('2026-07-15T18:00:00Z')).toBe('Jul 15, 2026, 1:00 PM CT');
  });

  it('keeps the numbered prompt unchanged', () => {
    expect(draftDeletePrompt({ documentNumber: SHORT, projectType: 'PS', updatedAt: '2026-10-19T18:16:39Z' })).toBe(
      `Delete this draft?\n\n${SHORT}\n\nThe book and its register entry are deleted. The document number can be used again.`
    );
  });
});

describe('Change # on unnumbered rows', () => {
  it('both Change # buttons carry the existing disabled styling', () => {
    const src = readFileSync(fileURLToPath(new URL('../components/DraftsList.tsx', import.meta.url)), 'utf8');
    const buttons = src.split('<button').filter((b) => b.includes('Change #'));
    expect(buttons).toHaveLength(2);
    for (const b of buttons) {
      expect(b).toContain('disabled={deleting || isPlaceholderDocNumber(d.documentNumber)}');
      expect(b).toContain('disabled:opacity-40');
      expect(b).toContain('disabled:cursor-not-allowed');
    }
  });
});

describe('example numbers in the number fields', () => {
  it('both examples pass checkNumberTarget from a numbered and an unnumbered book', () => {
    for (const example of [DOCUMENT_NUMBER_EXAMPLE, COVER_NUMBER_EXAMPLE]) {
      expect(checkNumberTarget(SHORT, example), example).toEqual({ ok: true });
      expect(checkNumberTarget(U, example), example).toEqual({ ok: true });
    }
  });

  it('the Change # / Assign number example is the buildDocumentNumber form', () => {
    expect(
      buildDocumentNumber({
        projectType: 'PS',
        projectNumber: '12345',
        client: 'CLIENT',
        description: 'DESC',
        category: 'om',
        docType: 'OMM',
        revision: '0.1',
        revisionType: 'review',
      })
    ).toBe(DOCUMENT_NUMBER_EXAMPLE);
  });
});
