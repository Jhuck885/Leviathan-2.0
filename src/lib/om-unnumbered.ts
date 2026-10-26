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

/** The number to show on screen (header, prompts): "UNNUMBERED" for a placeholder, otherwise the number. */
export function uiDocNumber(documentNumber: string | null | undefined): string {
  const n = String(documentNumber || '').trim();
  return isPlaceholderDocNumber(n) ? 'UNNUMBERED' : n;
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

/** Divisions offered for a manual without a number (dashboard card and delete prompt). */
export const UNNUMBERED_DIVISIONS = [
  ['PS', 'PS – FlowTronex pump stations'],
  ['TRT', 'TRT – WET water treatment'],
  ['CP', 'CP – Control panels'],
] as const;

function divisionName(code: unknown): string {
  const c = String(code || '').trim().toUpperCase();
  if (!c) return 'Unknown division';
  const hit = UNNUMBERED_DIVISIONS.find(([k]) => k === c);
  return hit ? hit[1] : c;
}

/** Saved time in America/Chicago, e.g. "Oct 19, 2026, 1:31 PM CT". */
export function savedTimeCentral(iso: unknown): string {
  const t = Date.parse(String(iso || ''));
  if (!Number.isFinite(t)) return 'unknown';
  const s = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Chicago',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(t));
  return `${s} CT`;
}

/** The Dashboard's bulk delete: the books go from Leviathan itself, not only from Google Drive. */
export function draftsBulkDeletePrompt(count: number): string {
  return (
    `Delete ${count} draft(s)?\n\n` +
    'The books are removed from Leviathan, with any Google Drive copy. ' +
    'Their document numbers stay on the register. Cannot be undone.'
  );
}

/** Confirm text for deleting a saved book from the Drafts list. */
export function draftDeletePrompt(d: {
  documentNumber: string;
  projectType?: string;
  manualStatus?: unknown;
  updatedAt?: string;
}): string {
  if (!isPlaceholderDocNumber(d.documentNumber)) {
    return `Delete this draft?\n\n${d.documentNumber}\n\nThe document number stays on the register. The book is removed.`;
  }
  return (
    'Delete this unnumbered manual?\n\n' +
    `Division: ${divisionName(d.projectType)}\n` +
    `Label: ${manualStatusOf(d) || 'Working'}\n` +
    `Saved: ${savedTimeCentral(d.updatedAt)}\n\n` +
    'The book is removed.'
  );
}
