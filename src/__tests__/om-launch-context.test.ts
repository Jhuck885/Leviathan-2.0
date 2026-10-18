// Repros for #11 and the blank Client/Description on reopened drafts.
// `it.fails` = current defect; flip to `it` in the fix.
import { describe, it, expect } from 'vitest';
import { buildLaunchContext, launchActionFor } from '@/lib/om-launch-context';

const NUM = 'MCI-PS-9999997-OMM-REV0.1';

describe('O&M launch context', () => {
  it('Generator "Open O&M Builder" is left to the Generator handler (typed Client/Description/template)', () => {
    expect(launchActionFor('Open O&M Builder')).toBeNull();
  });

  it('register O&M is left to the Generator (full register entry); Blank is still handled', () => {
    expect(launchActionFor('O&M')).toBeNull();
    expect(launchActionFor('Blank')).toBe('blank');
  });

  it('a stored context for a different number does not leak in', () => {
    const stored = {
      documentNumber: 'MCI-CP-1111111-OMM-REV0',
      client: 'Old Client',
      description: 'Old Job',
      revision: 'REV0',
      psTemplateId: 'blank',
      blankDocument: '1',
    };
    const ctx = buildLaunchContext(NUM, stored, { client: 'E2E TEST - delete me', description: 'E2E TEST - delete me' });
    expect(ctx.client).toBe('E2E TEST - delete me');
    expect(ctx.description).toBe('E2E TEST - delete me');
    expect(ctx.projectType).toBe('PS');
    expect(ctx.revision).toBe('');
    expect(ctx.psTemplateId).toBeUndefined();
    expect(ctx.blankDocument).toBeUndefined();
  });

  it('register row values are used when nothing is stored', () => {
    const ctx = buildLaunchContext(NUM, {}, { client: 'Acme', description: 'Pump Station' });
    expect(ctx.client).toBe('Acme');
    expect(ctx.description).toBe('Pump Station');
  });

  it('a stored context for the same number still fills revision', () => {
    const ctx = buildLaunchContext(NUM, { documentNumber: NUM, revision: 'REV0.1', client: 'Acme' }, {});
    expect(ctx.revision).toBe('REV0.1');
    expect(ctx.client).toBe('Acme');
  });
});
