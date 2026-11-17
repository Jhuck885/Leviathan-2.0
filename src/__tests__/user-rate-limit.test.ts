import { describe, expect, it, vi } from 'vitest';
import { PUBLISH_USER_POLICY, UPLOAD_USER_POLICY, type ThrottleState, type ThrottleStore } from '@/lib/auth-throttle';
import { takeUserLimit, userLimitMessage } from '@/lib/user-rate-limit';

function memoryStore(): ThrottleStore & { rows: Map<string, ThrottleState> } {
  const rows = new Map<string, ThrottleState>();
  return {
    rows,
    async transaction(fn) {
      return fn({
        async lockRows(keys, now) {
          const out = new Map<string, ThrottleState>();
          for (const k of keys) out.set(k, rows.get(k) ?? { failures: 0, windowStart: now, lockedUntil: null });
          return out;
        },
        async save(k, st) {
          rows.set(k, st);
        },
      });
    },
    async remove(keys) {
      keys.forEach((k) => rows.delete(k));
    },
  };
}

const now = new Date('2026-11-16T12:00:00Z');

describe('per-user limits on PDF generation and uploads', () => {
  it('allows up to the hourly limit, then answers with a wait message', async () => {
    const store = memoryStore();
    for (let i = 0; i < PUBLISH_USER_POLICY.maxFailures - 1; i++) {
      expect(await takeUserLimit('publish', 'writer@motorcontrols.com', now, store)).toBeNull();
    }
    // The use that reaches the limit still goes ahead; the next one waits.
    expect(await takeUserLimit('publish', 'writer@motorcontrols.com', now, store)).toBeNull();
    expect(await takeUserLimit('publish', 'writer@motorcontrols.com', now, store)).toBe(userLimitMessage('publish', 15));
  });

  it('counts each user separately, whatever the email case', async () => {
    const store = memoryStore();
    for (let i = 0; i < PUBLISH_USER_POLICY.maxFailures; i++) await takeUserLimit('publish', 'Writer@MotorControls.com', now, store);
    expect(await takeUserLimit('publish', 'writer@motorcontrols.com', now, store)).not.toBeNull();
    expect(await takeUserLimit('publish', 'other@motorcontrols.com', now, store)).toBeNull();
  });

  it('keeps uploads and PDF generation apart', async () => {
    const store = memoryStore();
    for (let i = 0; i < PUBLISH_USER_POLICY.maxFailures; i++) await takeUserLimit('publish', 'w@motorcontrols.com', now, store);
    expect(await takeUserLimit('upload', 'w@motorcontrols.com', now, store)).toBeNull();
    expect(UPLOAD_USER_POLICY.maxFailures).toBeGreaterThan(PUBLISH_USER_POLICY.maxFailures);
  });

  it('opens again once the lock ends', async () => {
    const store = memoryStore();
    for (let i = 0; i < PUBLISH_USER_POLICY.maxFailures; i++) await takeUserLimit('publish', 'w@motorcontrols.com', now, store);
    const later = new Date(now.getTime() + PUBLISH_USER_POLICY.windowMs + 1);
    expect(await takeUserLimit('publish', 'w@motorcontrols.com', later, store)).toBeNull();
  });

  it('stores no raw email', async () => {
    const store = memoryStore();
    await takeUserLimit('upload', 'w@motorcontrols.com', now, store);
    expect([...store.rows.keys()].join(' ')).not.toContain('motorcontrols');
  });

  it('goes ahead when the limit table cannot be reached', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    const broken: ThrottleStore = { transaction: async () => { throw new Error('db down'); }, remove: async () => {} };
    expect(await takeUserLimit('publish', 'w@motorcontrols.com', now, broken)).toBeNull();
    expect(err).toHaveBeenCalled();
    err.mockRestore();
  });

  it('wording', () => {
    expect(userLimitMessage('publish', 1)).toBe('Too many PDF generations in the last hour. Try again in 1 minute.');
    expect(userLimitMessage('upload', 15)).toBe('Too many uploads in the last hour. Try again in 15 minutes.');
  });
});
