// Password rules for every place a password is set (register today, reset later).
// Pure and dependency-free so the server routes and the form share one copy.
// Existing passwords are not re-checked at sign-in.

export const PASSWORD_MIN_CHARS = 9;
// bcrypt ignores everything after 72 bytes, so longer input is refused rather than truncated.
export const PASSWORD_MAX_BYTES = 72;

export type PasswordRuleId = 'length' | 'letter' | 'number' | 'special' | 'maxBytes';

export interface PasswordRuleResult {
  id: PasswordRuleId;
  label: string;
  met: boolean;
}

const LETTER = /\p{L}/u;
const NUMBER = /\p{Nd}/u;
// Special = anything that is not a letter, a digit or whitespace.
const SPECIAL = /[^\p{L}\p{Nd}\s]/u;

export function passwordByteLength(password: string): number {
  return new TextEncoder().encode(password).length;
}

export function checkPasswordRules(password: string): PasswordRuleResult[] {
  const pw = typeof password === 'string' ? password : '';
  return [
    {
      id: 'length',
      label: `At least ${PASSWORD_MIN_CHARS} characters`,
      met: Array.from(pw).length >= PASSWORD_MIN_CHARS,
    },
    { id: 'letter', label: 'At least 1 letter', met: LETTER.test(pw) },
    { id: 'number', label: 'At least 1 number', met: NUMBER.test(pw) },
    {
      id: 'special',
      label: 'At least 1 special character (!\u00A0@\u00A0#\u00A0$\u00A0%)',
      met: SPECIAL.test(pw),
    },
    {
      id: 'maxBytes',
      label: '72 characters or fewer (accented letters and symbols count extra)',
      met: passwordByteLength(pw) <= PASSWORD_MAX_BYTES,
    },
  ];
}

export type PasswordPolicyResult = { ok: true } | { ok: false; message: string; unmet: PasswordRuleId[] };

export function validatePassword(password: string): PasswordPolicyResult {
  const rules = checkPasswordRules(password);
  const unmet = rules.filter((r) => !r.met);
  if (!unmet.length) return { ok: true };
  return {
    ok: false,
    unmet: unmet.map((r) => r.id),
    message: `Password must meet every rule: ${unmet.map((r) => r.label.toLowerCase()).join('; ')}.`,
  };
}
