import { describe, expect, it } from 'vitest';
import { isOwner, OWNER_EMAILS } from '@/lib/owner';

describe('owner list', () => {
  it('both listed emails are owners; a third company email, blank, null, and undefined are not', () => {
    expect([...OWNER_EMAILS]).toEqual([
      'jhuckabee@motorcontrols.com',
      'pranganath@motorcontrols.com',
    ]);
    expect(isOwner('jhuckabee@motorcontrols.com')).toBe(true);
    expect(isOwner('pranganath@motorcontrols.com')).toBe(true);
    expect(isOwner('  JHuckabee@MotorControls.COM \t')).toBe(true);
    expect(isOwner('\n Pranganath@MotorControls.com  ')).toBe(true);
    expect(isOwner('someone@motorcontrols.com')).toBe(false);
    expect(isOwner('')).toBe(false);
    expect(isOwner(null)).toBe(false);
    expect(isOwner(undefined)).toBe(false);
  });
});
