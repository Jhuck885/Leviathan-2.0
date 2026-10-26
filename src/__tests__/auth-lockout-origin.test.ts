import { afterEach, describe, expect, it, vi } from 'vitest';
import { lockMinutes, lockoutMessage } from '@/lib/auth-throttle';
import { isSameOriginRequest } from '@/lib/same-origin';

describe('lockout wording', () => {
  it('rounds the wait up to whole minutes, at least 1', () => {
    expect(lockMinutes(0)).toBe(1);
    expect(lockMinutes(1)).toBe(1);
    expect(lockMinutes(60_000)).toBe(1);
    expect(lockMinutes(60_001)).toBe(2);
    expect(lockMinutes(15 * 60_000)).toBe(15);
    expect(lockMinutes(15 * 60_000 + 1)).toBe(15); // never "16 minutes"
    expect(lockMinutes(60 * 60_000)).toBe(15);
  });
  it('reads "Try again in N minutes."', () => {
    expect(lockoutMessage(1)).toBe('Too many attempts. Try again in 1 minute.');
    expect(lockoutMessage(15)).toBe('Too many attempts. Try again in 15 minutes.');
  });
});

describe('same-origin check', () => {
  afterEach(() => vi.unstubAllEnvs());
  const h = (origin?: string) => new Headers(origin ? { origin } : {});
  it('accepts the app origin and refuses others or a missing Origin', () => {
    vi.stubEnv('APP_BASE_URL', '');
    vi.stubEnv('NEXTAUTH_URL', '');
    vi.stubEnv('VERCEL_URL', '');
    vi.stubEnv('VERCEL_BRANCH_URL', '');
    expect(isSameOriginRequest(h('https://www.mcidocs.xyz'))).toBe(true);
    expect(isSameOriginRequest(h('https://evil.example'))).toBe(false);
    expect(isSameOriginRequest(h('https://www.mcidocs.xyz.evil.example'))).toBe(false);
    expect(isSameOriginRequest(h('null'))).toBe(false);
    expect(isSameOriginRequest(h())).toBe(false);
  });
  it('accepts this deployment\'s Vercel URL', () => {
    vi.stubEnv('VERCEL_URL', 'leviathan-abc.vercel.app');
    expect(isSameOriginRequest(h('https://leviathan-abc.vercel.app'))).toBe(true);
    expect(isSameOriginRequest(h('http://leviathan-abc.vercel.app'))).toBe(false);
  });
});
