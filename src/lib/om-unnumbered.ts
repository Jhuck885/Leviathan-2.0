/**
 * Manuals saved before they have a document number.
 *
 * An unnumbered manual is stored under a placeholder key, `UNNUMBERED-<20 base36 chars>`, in the
 * existing unique `documentNumber` column (no schema change), the same way templates use
 * `TEMPLATE::<id>`. The key is stable for the life of the manual; assigning a real number later
 * goes through the normal rename route. An unnumbered manual is never added to the register.
 *
 * Master / Working is a label only: it is stored in ctx.manualStatus, shown in the UI, and has no
 * effect on saving, the register, numbering or export.
 */

export const PLACEHOLDER_PREFIX = 'UNNUMBERED-';
const PLACEHOLDER_RE = /^UNNUMBERED-[a-z0-9]{20}$/;
const ID_CHARS = 'abcdefghijklmnopqrstuvwxyz0123456789';

export type ManualStatus = 'Master' | 'Working';
export const MANUAL_STATUSES: readonly ManualStatus[] = ['Working', 'Master'];

/** The one check for "this key is a placeholder, not a document number". */
export function isPlaceholderDocNumber(documentNumber: unknown): boolean {
  return typeof documentNumber === 'string' && PLACEHOLDER_RE.test(documentNumber.trim());
}

export function newPlaceholderDocNumber(): string {
  const bytes = new Uint8Array(20);
  globalThis.crypto.getRandomValues(bytes);
  let id = '';
  for (const b of bytes) id += ID_CHARS[b % ID_CHARS.length];
  return PLACEHOLDER_PREFIX + id;
}

/** The number to print or show: empty for a placeholder, otherwise the number itself. */
export function displayDocNumber(documentNumber: string | null | undefined): string {
  const n = String(documentNumber || '').trim();
  return isPlaceholderDocNumber(n) ? '' : n;
}

/** Label only. Unnumbered manuals default to Working; numbered books have no label. */
export function manualStatusOf(ctx: { documentNumber?: string; manualStatus?: unknown } | null | undefined): ManualStatus | null {
  const raw = ctx?.manualStatus;
  if (raw === 'Master' || raw === 'Working') return raw;
  return isPlaceholderDocNumber(ctx?.documentNumber) ? 'Working' : null;
}

export function unnumberedLabel(ctx: { documentNumber?: string; manualStatus?: unknown }): string {
  return `Unnumbered (${manualStatusOf(ctx) || 'Working'})`;
}
