import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import {
  ASSIGN_INVALID_MESSAGE,
  PLACEHOLDER_TARGET_MESSAGE,
  checkNumberTarget,
  isDocumentNumber,
} from '@/lib/om-number-target';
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
const INVALID = ['not a number', 'MCI-PS-9999997', 'MCI-PS-OMM-REV0', 'MCI-XX-123-OMM-REV0', 'PS-9999997-OMM-REV0', '', U];

describe('shared number check (rename route and Assign number)', () => {
  it('accepts the short and the full forms', () => {
    for (const n of VALID) expect(isDocumentNumber(n), n).toBe(true);
  });

  it('rejects numbers that are not MCI document numbers, and placeholder keys', () => {
    for (const n of INVALID) expect(isDocumentNumber(n), n).toBe(false);
  });

  it('checkNumberTarget: assign needs a document number, nothing moves onto a placeholder', () => {
    expect(checkNumberTarget(U, SHORT)).toEqual({ ok: true });
    expect(checkNumberTarget(U, 'MCI-PS-9999997')).toEqual({ ok: false, error: ASSIGN_INVALID_MESSAGE });
    expect(checkNumberTarget(SHORT, U)).toEqual({ ok: false, error: PLACEHOLDER_TARGET_MESSAGE });
    expect(checkNumberTarget(U, U)).toEqual({ ok: true });
    // Numbered books keep the existing rename rules.
    expect(checkNumberTarget(SHORT, 'anything else')).toEqual({ ok: true });
  });

  it('Assign number on the client accepts the short number and calls the rename route', async () => {
    const flush = vi.fn(async () => true);
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ ok: true, ctx: { documentNumber: SHORT } }), { status: 200 }));
    const r = await assignDocumentNumber({ from: U, to: SHORT, patch: {}, flush, fetchImpl });
    expect(r).toEqual({ ok: true, ctx: { documentNumber: SHORT } });
    expect(flush).toHaveBeenCalledTimes(1);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('the client and the route use the same check', () => {
    const route = readFileSync(fileURLToPath(new URL('../app/api/drafts/rename/route.ts', import.meta.url)), 'utf8');
    const client = readFileSync(fileURLToPath(new URL('../lib/om-assign-number.ts', import.meta.url)), 'utf8');
    expect(route).toContain("from '@/lib/om-number-target'");
    expect(client).toContain("from './om-number-target'");
    for (const src of [route, client]) {
      expect(src).toContain('checkNumberTarget(');
      expect(src).not.toContain('parseDocumentNumber');
    }
  });
});

describe('Drafts list delete prompt', () => {
  it('names division, label and saved time (Central) for an unnumbered manual', () => {
    const p = draftDeletePrompt({ documentNumber: U, projectType: 'TRT', manualStatus: 'Master', updatedAt: '2026-10-19T18:16:39.804Z' });
    expect(p).toBe(
      'Delete this unnumbered manual?\n\nDivision: TRT – WET water treatment\nLabel: Master\nSaved: Oct 19, 2026, 1:16 PM CT\n\nThe book is removed.'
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
      `Delete this draft?\n\n${SHORT}\n\nThe document number stays on the register. The book is removed.`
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
