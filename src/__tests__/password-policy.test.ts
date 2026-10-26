import { describe, expect, it } from 'vitest';
import { checkPasswordRules, validatePassword, passwordByteLength } from '@/lib/password-policy';

const met = (pw: string) =>
  Object.fromEntries(checkPasswordRules(pw).map((r) => [r.id, r.met]));

describe('password policy', () => {
  it('accepts 9 chars with a letter, a number and a special', () => {
    expect(validatePassword('abcdefg1!')).toEqual({ ok: true });
    expect(validatePassword('Leviathan#2026')).toEqual({ ok: true });
  });

  it('rejects 8 chars even when the other rules pass', () => {
    const r = validatePassword('abcdef1!');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.unmet).toEqual(['length']);
  });

  it('needs a letter, a number and a special character', () => {
    expect(met('123456789!')).toMatchObject({ letter: false, number: true, special: true });
    expect(met('abcdefghi!')).toMatchObject({ letter: true, number: false, special: true });
    expect(met('abcdefgh12')).toMatchObject({ letter: true, number: true, special: false });
  });

  it('does not count whitespace as the special character', () => {
    expect(met('abcdefg1  ').special).toBe(false);
    expect(validatePassword('abc def 1!').ok).toBe(true);
  });

  it('counts characters, not bytes, for the minimum', () => {
    // 8 accented letters (16 bytes) + digit = 9 chars but no special.
    expect(met('éééééééé1').length).toBe(true);
  });

  it('refuses more than 72 UTF-8 bytes (bcrypt limit)', () => {
    const ok72 = 'a1!' + 'x'.repeat(69);
    expect(passwordByteLength(ok72)).toBe(72);
    expect(validatePassword(ok72).ok).toBe(true);
    const r = validatePassword(ok72 + 'x');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.unmet).toEqual(['maxBytes']);
    // 36 two-byte letters + 1! = 74 bytes, 38 chars.
    expect(validatePassword('é'.repeat(36) + '1!').ok).toBe(false);
  });

  it('empty input meets nothing but the length cap', () => {
    expect(met('')).toEqual({ length: false, letter: false, number: false, special: false, maxBytes: true });
  });

  it('message lists every unmet rule', () => {
    const r = validatePassword('abc');
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.unmet).toEqual(['length', 'number', 'special']);
      expect(r.message).toMatch(/^Password must meet every rule: at least 9 characters; at least 1 number; at least 1 special/);
    }
  });
});
