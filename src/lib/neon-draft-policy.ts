/**
 * Free-tier Neon is limited. Until Windows host is online, only one writer
 * is allowed to persist O&M drafts to Postgres. Everyone else uses the app
 * but their Save Draft does not write to Neon (browser local only).
 *
 * Change NEON_DRAFT_OWNER_EMAIL when IT moves to internal server / paid DB.
 */

export const NEON_DRAFT_OWNER_EMAIL = 'jhuckabee@motorcontrols.com';

export function normalizeEmail(email: string | null | undefined): string {
  return String(email || '')
    .trim()
    .toLowerCase();
}

export function isNeonDraftOwner(email: string | null | undefined): boolean {
  return normalizeEmail(email) === normalizeEmail(NEON_DRAFT_OWNER_EMAIL);
}
