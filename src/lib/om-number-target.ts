import { parseDocumentNumber } from '@/domain/document-number';
import { isPlaceholderDocNumber, PLACEHOLDER_PREFIX } from './om-unnumbered';

export const ASSIGN_INVALID_MESSAGE = 'Enter a full MCI document number, ending in its REV segment.';
export const RENAME_INVALID_MESSAGE = 'Enter a full MCI document number, ending in its REV segment, or a PCN number.';
export const PLACEHOLDER_TARGET_MESSAGE = 'A book cannot be moved to an unnumbered key.';
export const TEMPLATE_TARGET_MESSAGE = 'A book cannot be moved to a template key.';

const PCN_NUMBER_RE = /^PCN-[0-9A-Za-z.]+$/i;

/** True for an MCI document number that parseDocumentNumber accepts (the one parser), never a placeholder key. */
export function isDocumentNumber(raw: unknown): boolean {
  if (typeof raw !== 'string') return false;
  const s = raw.trim();
  if (!s || isPlaceholderDocNumber(s)) return false;
  return !!parseDocumentNumber(s);
}

/** PCN numbers are built as PCN-<n> (buildDocumentNumber) and have no REV segment. */
export function isPcnNumber(raw: unknown): boolean {
  return typeof raw === 'string' && PCN_NUMBER_RE.test(raw.trim());
}

export type NumberTargetCheck = { ok: true } | { ok: false; error: string };

/**
 * The one number check for moving a book from `from` to `to`, used by the rename route (Change #
 * and Assign number) and by Assign number on the client.
 * - Same number: allowed (saves client, project number or description only).
 * - Template and unnumbered keys are never a target.
 * - An unnumbered manual can only be given an MCI document number.
 * - A numbered book can move to an MCI document number or a PCN number.
 */
export function checkNumberTarget(from: string, to: string): NumberTargetCheck {
  const f = String(from || '').trim();
  const t = String(to || '').trim();
  if (f === t) return { ok: true };
  if (t.startsWith('TEMPLATE::')) return { ok: false, error: TEMPLATE_TARGET_MESSAGE };
  if (t.toUpperCase().startsWith(PLACEHOLDER_PREFIX)) return { ok: false, error: PLACEHOLDER_TARGET_MESSAGE };
  if (isPlaceholderDocNumber(f)) {
    return isDocumentNumber(t) ? { ok: true } : { ok: false, error: ASSIGN_INVALID_MESSAGE };
  }
  return isDocumentNumber(t) || isPcnNumber(t) ? { ok: true } : { ok: false, error: RENAME_INVALID_MESSAGE };
}
