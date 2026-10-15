import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/prisma', () => ({ prisma: {}, isDatabaseConfigured: () => false }));

import { canRegisterOrSignIn, DEFAULT_ALLOWED_EMAILS } from '@/lib/auth-users';

afterEach(() => {
  delete process.env.LEVIATHAN_ALLOWED_EMAILS;
});

describe('sign-in gate', () => {
  it('rejects non-company domains', () => {
    expect(canRegisterOrSignIn('someone@example.com').ok).toBe(false);
  });

  it('accepts an allowlisted company email, case-insensitively', () => {
    expect(canRegisterOrSignIn(`  ${DEFAULT_ALLOWED_EMAILS[0].toUpperCase()} `).ok).toBe(true);
  });

  it('rejects a company email not on the allowlist', () => {
    expect(canRegisterOrSignIn('not-listed@motorcontrols.com').ok).toBe(false);
  });

  it('accepts company emails added via LEVIATHAN_ALLOWED_EMAILS, ignoring other domains', () => {
    process.env.LEVIATHAN_ALLOWED_EMAILS = 'new.writer@motorcontrols.com, x@example.com';
    expect(canRegisterOrSignIn('new.writer@motorcontrols.com').ok).toBe(true);
    expect(canRegisterOrSignIn('x@example.com').ok).toBe(false);
  });
});
