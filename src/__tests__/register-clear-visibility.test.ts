import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ReactElement } from 'react';

let sessionEmail: string | null = null;
vi.mock('next-auth', () => ({
  getServerSession: async () => (sessionEmail ? { user: { email: sessionEmail } } : null),
}));
vi.mock('@/lib/auth', () => ({ authOptions: {} }));
vi.mock('@/components/AppNav', () => ({ AppNav: () => null }));
vi.mock('@/components/GeneratorOmLaunch', () => ({ GeneratorOmLaunch: () => null }));
vi.mock('@/components/DocumentNumberGenerator', () => ({ DocumentNumberGenerator: () => null }));

import HomePage from '@/app/page';
import { DocumentNumberGenerator } from '@/components/DocumentNumberGenerator';
import { checkRegisterClear, REGISTER_CLEAR_CONFIRM } from '@/lib/register-admin';
import { OWNER_EMAIL } from '@/lib/owner';

const ADMIN = OWNER_EMAIL;
const OTHER_ADMIN = 'admin@motorcontrols.com';

async function canClearProp(): Promise<boolean> {
  const page = (await HomePage()) as ReactElement<{ children: ReactElement[] }>;
  const gen = page.props.children.find((c) => c?.type === DocumentNumberGenerator) as ReactElement<{ canClearRegister: boolean }>;
  return gen.props.canClearRegister;
}

afterEach(() => {
  delete process.env.LEVIATHAN_ADMIN_EMAILS;
  sessionEmail = null;
});

describe('home page Clear all flag', () => {
  it('matches the server clear check for an admin, a non-admin and signed out', async () => {
    process.env.LEVIATHAN_ADMIN_EMAILS = `${ADMIN},${OTHER_ADMIN}`;
    for (const email of [ADMIN, OTHER_ADMIN, 'docnum.writer@motorcontrols.com', null]) {
      sessionEmail = email;
      expect(await canClearProp()).toBe(checkRegisterClear(email, REGISTER_CLEAR_CONFIRM).ok);
    }
  });

  it('is true for a listed admin and false for anyone else', async () => {
    process.env.LEVIATHAN_ADMIN_EMAILS = ADMIN;
    sessionEmail = ADMIN;
    expect(await canClearProp()).toBe(true);
    sessionEmail = 'docnum.writer@motorcontrols.com';
    expect(await canClearProp()).toBe(false);
  });

  it('is false for a listed admin who is not the owner', async () => {
    process.env.LEVIATHAN_ADMIN_EMAILS = `${ADMIN},${OTHER_ADMIN}`;
    sessionEmail = OTHER_ADMIN;
    expect(await canClearProp()).toBe(false);
  });

  it('is false for everyone when no admins are configured', async () => {
    sessionEmail = ADMIN;
    expect(await canClearProp()).toBe(false);
  });
});
