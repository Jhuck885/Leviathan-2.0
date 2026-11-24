import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NextRequest } from 'next/server';
import { checkNumberTarget } from '@/lib/om-number-target';
import { closeRegisterMatch, editDistance, looksLikeMciNumber, normalizeNumberText } from '@/lib/register-near-match';

// The register row the user meant (mixed en dashes, as stored).
const SANDALS_ROW = {
  documentNumber: 'MCI\u2013TRT-1672330\u2013SANDALS\u2013ST LUCIA RO\u2013OMM\u2013REV0.1',
  client: 'SANDALS',
  description: 'ST LUCIA RO',
  status: 'Current',
};
const SANDALS_HYPHEN = 'MCI-TRT-1672330-SANDALS-ST LUCIA RO-OMM-REV0.1';

describe('closeRegisterMatch', () => {
  it('finds the Sandals register number from what the user typed, with or without OMM', () => {
    expect(closeRegisterMatch('MCI-TRT-167230-SANDALS-ST LUCIA RO-OMM-REV0.1', [SANDALS_ROW])).toBe(SANDALS_HYPHEN);
    expect(closeRegisterMatch('MCI-TRT-167230-SANDALS-ST LUCIA RO-REV0.1', [SANDALS_ROW])).toBe(SANDALS_HYPHEN);
  });

  it('returns the hyphen form, which the dialog check accepts', () => {
    expect(checkNumberTarget('UNNUMBERED-aaaaaaaaaaaaaaaaaaaa', SANDALS_HYPHEN, { division: 'TRT' })).toEqual({ ok: true });
    expect(checkNumberTarget('MCI-TRT-167230-SANDALS-ST LUCIA RO-OMM-REV0.1', SANDALS_HYPHEN)).toEqual({ ok: true });
  });

  it('ignores the kind of dash, case and spacing', () => {
    expect(closeRegisterMatch('mci\u2013trt\u2013167230\u2013sandals\u2013st  lucia ro\u2013omm\u2013rev0.1', [SANDALS_ROW])).toBe(SANDALS_HYPHEN);
    expect(closeRegisterMatch('MCI - TRT - 167230 - Sandals - St Lucia RO - REV0.1', [SANDALS_ROW])).toBe(SANDALS_HYPHEN);
  });

  it('allows up to two edits on the project number, with the same REV', () => {
    expect(closeRegisterMatch('MCI-TRT-167233-SANDALS-ST LUCIA RO-OMM-REV0.1', [SANDALS_ROW])).toBe(SANDALS_HYPHEN); // 2
    expect(closeRegisterMatch('MCI-TRT-1672300-SANDALS-ST LUCIA RO-OMM-REV0.1', [SANDALS_ROW])).toBe(SANDALS_HYPHEN); // 1
  });

  it('requires the REV to match exactly: another REV is another document', () => {
    const rev0 = { ...SANDALS_ROW, documentNumber: 'MCI\u2013TRT-167230\u2013SANDALS\u2013ST LUCIA RO\u2013OMM\u2013REV0' };
    expect(closeRegisterMatch('MCI-TRT-167230-SANDALS-ST LUCIA RO-REV0.1', [rev0])).toBeNull();
    expect(closeRegisterMatch('MCI-TRT-167230-SANDALS-ST LUCIA RO-OMM-REV0.1', [rev0])).toBeNull();
    expect(closeRegisterMatch('MCI-TRT-1672330-SANDALS-ST LUCIA RO-OMM-REV0.2', [SANDALS_ROW])).toBeNull();
    expect(closeRegisterMatch('MCI-TRT-167230-SANDALS-ST LUCIA RO-OMM-REV0.2', [SANDALS_ROW])).toBeNull();
    expect(closeRegisterMatch('MCI - TRT - 167230 - Sandals - St Lucia RO - rev0.1', [SANDALS_ROW])).toBe(SANDALS_HYPHEN);
  });

  it('offers nothing three characters off', () => {
    expect(closeRegisterMatch('MCI-TRT-1672-SANDALS-ST LUCIA RO-OMM-REV0.1', [SANDALS_ROW])).toBeNull();
    expect(closeRegisterMatch('MCI-TRT-167230-SANDALS-ST LUCIA RO-OMM-REV0.123', [SANDALS_ROW])).toBeNull();
    expect(closeRegisterMatch('MCI-TRT-9672999-SANDALS-ST LUCIA RO-OMM-REV0.1', [SANDALS_ROW])).toBeNull();
  });

  it('offers nothing for a different client or description', () => {
    expect(closeRegisterMatch('MCI-TRT-167230-SANDAL-ST LUCIA RO-OMM-REV0.1', [SANDALS_ROW])).toBeNull();
    expect(closeRegisterMatch('MCI-TRT-167230-BEACHES-ST LUCIA RO-OMM-REV0.1', [SANDALS_ROW])).toBeNull();
    expect(closeRegisterMatch('MCI-TRT-167230-SANDALS-ST LUCIA-OMM-REV0.1', [SANDALS_ROW])).toBeNull();
  });

  it('offers nothing for another division or another doc type', () => {
    expect(closeRegisterMatch('MCI-PS-167230-SANDALS-ST LUCIA RO-OMM-REV0.1', [SANDALS_ROW])).toBeNull();
    expect(closeRegisterMatch('MCI-TRT-167230-SANDALS-ST LUCIA RO-MNT-REV0.1', [SANDALS_ROW])).toBeNull();
  });

  it('offers nothing when the input already is the register number', () => {
    expect(closeRegisterMatch(SANDALS_HYPHEN, [SANDALS_ROW])).toBeNull();
    expect(closeRegisterMatch(SANDALS_ROW.documentNumber, [SANDALS_ROW])).toBeNull();
  });

  it('offers the register number when only the doc type is missing', () => {
    expect(closeRegisterMatch('MCI-TRT-1672330-SANDALS-ST LUCIA RO-REV0.1', [SANDALS_ROW])).toBe(SANDALS_HYPHEN);
  });

  it('skips rows without client or description, and non-MCI input', () => {
    expect(closeRegisterMatch('MCI-TRT-167230-SANDALS-ST LUCIA RO-OMM-REV0.1', [{ ...SANDALS_ROW, client: '' }])).toBeNull();
    expect(closeRegisterMatch('PCN-12', [SANDALS_ROW])).toBeNull();
    expect(closeRegisterMatch('UNNUMBERED-aaaaaaaaaaaaaaaaaaaa', [SANDALS_ROW])).toBeNull();
    expect(closeRegisterMatch('', [SANDALS_ROW])).toBeNull();
  });

  it('picks the closest row, a Current one on a tie', () => {
    const near = { ...SANDALS_ROW, documentNumber: 'MCI\u2013TRT-1672308\u2013SANDALS\u2013ST LUCIA RO\u2013OMM\u2013REV0.1' };
    // 1672309: one edit from 1672308, two from 1672330.
    expect(closeRegisterMatch('MCI-TRT-1672309-SANDALS-ST LUCIA RO-OMM-REV0.1', [SANDALS_ROW, near])).toBe(
      'MCI-TRT-1672308-SANDALS-ST LUCIA RO-OMM-REV0.1'
    );
    const tie = [
      { ...SANDALS_ROW, documentNumber: 'MCI\u2013TRT-1672331\u2013SANDALS\u2013ST LUCIA RO\u2013OMM\u2013REV0.1', status: 'Superseded' },
      SANDALS_ROW,
    ];
    // 1672333 is one edit from each row: the Current one wins.
    expect(closeRegisterMatch('MCI-TRT-1672333-SANDALS-ST LUCIA RO-OMM-REV0.1', tie)).toBe(SANDALS_HYPHEN);
  });

  it('helpers', () => {
    expect(normalizeNumberText(' mci\u2013ps \u2014 12 ')).toBe('MCI-PS-12');
    expect(editDistance('167230', '1672330')).toBe(1);
    expect(editDistance('abc', 'xyz', 1)).toBe(2);
    expect(looksLikeMciNumber('MCI-TRT-1-A-B-REV0')).toBe(true);
    expect(looksLikeMciNumber('MCI-TRT-1-A-B')).toBe(false);
    expect(looksLikeMciNumber('MCI-TRT-1-A-B-REV0' + 'x'.repeat(300))).toBe(false);
  });
});

const route = vi.hoisted(() => ({
  session: { user: { email: 'writer@motorcontrols.com' } } as unknown,
  list: async () => [] as unknown[],
}));
vi.mock('next-auth', () => ({ getServerSession: async () => route.session }));
vi.mock('@/lib/auth', () => ({ authOptions: {} }));
vi.mock('@/lib/prisma', () => ({ isDatabaseConfigured: () => true, prisma: {} }));
vi.mock('@/repositories/implementations/prisma-document-register-repository', () => ({
  getPrismaDocumentRegisterRepository: () => ({ list: () => route.list() }),
}));

import { GET } from '@/app/api/register/near/route';

const get = (number: string) =>
  GET({ nextUrl: new URL('http://x/api/register/near?number=' + encodeURIComponent(number)) } as unknown as NextRequest);

describe('GET /api/register/near', () => {
  beforeEach(() => {
    route.session = { user: { email: 'writer@motorcontrols.com' } };
    route.list = async () => [SANDALS_ROW, { ...SANDALS_ROW, documentNumber: 'MCI\u2013PS-1\u2013OTHER\u2013JOB\u2013OMM\u2013REV0', client: 'OTHER', description: 'JOB' }];
  });

  it('answers with the one close number only, not the register', async () => {
    const res = await get('MCI-TRT-167230-SANDALS-ST LUCIA RO-REV0.1');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ suggestion: SANDALS_HYPHEN });
  });

  it('answers null when nothing is close', async () => {
    expect(await (await get('MCI-TRT-9-SANDALS-ST LUCIA RO-OMM-REV5')).json()).toEqual({ suggestion: null });
  });

  it('needs a signed-in user', async () => {
    route.session = null;
    const res = await get('MCI-TRT-167230-SANDALS-ST LUCIA RO-REV0.1');
    expect(res.status).toBe(401);
  });

  it('does not read the register for input that is not an MCI number', async () => {
    const list = vi.fn(async () => [SANDALS_ROW]);
    route.list = list;
    expect(await (await get('hello')).json()).toEqual({ suggestion: null });
    expect(list).not.toHaveBeenCalled();
  });
});
