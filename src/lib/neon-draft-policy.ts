

import { OWNER_EMAIL } from './owner';
import { DEFAULT_ALLOWED_EMAILS, normalizeEmail as authNormalize } from './auth-users';

export const NEON_DRAFT_OWNER_EMAIL = OWNER_EMAIL;

export function normalizeEmail(email: string | null | undefined): string {
  return authNormalize(String(email || ''));
}

export function isNeonDraftOwner(email: string | null | undefined): boolean {
  const e = normalizeEmail(email);
  if (!e) return false;
  if (e === normalizeEmail(NEON_DRAFT_OWNER_EMAIL)) return true;
  return DEFAULT_ALLOWED_EMAILS.map(authNormalize).includes(e);
}
