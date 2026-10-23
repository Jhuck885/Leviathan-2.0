import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({ findUnique: vi.fn() }));
vi.mock('@/lib/prisma', () => ({ prisma: { user: db }, isDatabaseConfigured: () => true }));
const compare = vi.hoisted(() => vi.fn(async () => false));
vi.mock('bcryptjs', async (orig) => {
  const real = (await orig<{ default: typeof import('bcryptjs') }>()).default;
  return { default: { ...real, compare } };
});

import { verifyUserCredentials, DEFAULT_ALLOWED_EMAILS } from '@/lib/auth-users';

beforeEach(() => {
  compare.mockClear();
  db.findUnique.mockReset();
});

describe('every refusal runs one bcrypt compare', () => {
  it('not-allowlisted email', async () => {
    expect(await verifyUserCredentials('nobody@motorcontrols.com', 'x')).toBeNull();
    expect(compare).toHaveBeenCalledTimes(1);
    expect(db.findUnique).not.toHaveBeenCalled();
  });

  it('other domain', async () => {
    expect(await verifyUserCredentials('x@example.com', 'x')).toBeNull();
    expect(compare).toHaveBeenCalledTimes(1);
  });

  it('approved email with no account', async () => {
    db.findUnique.mockResolvedValue(null);
    expect(await verifyUserCredentials(DEFAULT_ALLOWED_EMAILS[0], 'x')).toBeNull();
    expect(compare).toHaveBeenCalledTimes(1);
  });

  it('wrong password', async () => {
    db.findUnique.mockResolvedValue({ email: DEFAULT_ALLOWED_EMAILS[0], passwordHash: '$2a$10$abc', name: 'A' });
    expect(await verifyUserCredentials(DEFAULT_ALLOWED_EMAILS[0], 'x')).toBeNull();
    expect(compare).toHaveBeenCalledTimes(1);
  });
});
