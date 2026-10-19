import { parseDocumentNumber, PROJECT_TYPE_RE } from '@/domain/document-number';
import { isPlaceholderDocNumber } from './om-unnumbered';

export const ASSIGN_INVALID_MESSAGE = 'Enter a full MCI document number, ending in its REV segment.';
export const PLACEHOLDER_TARGET_MESSAGE = 'A book cannot be moved to an unnumbered key.';

// Hyphen form, with or without CLIENT / DESC segments: MCI-PS-123-OMM-REV0, MCI-PS-123-ACME-PLANT-OMM-REV0.1
const HYPHEN_NUMBER_RE = new RegExp(
  `^MCI-(?:${PROJECT_TYPE_RE})-[^-\\s]+(?:-[^-\\s]+)*-[A-Za-z]{2,4}-REV[0-9A-Za-z.]+$`,
  'i'
);

/** True for an MCI document number in the dash or the hyphen form, including the short form without CLIENT / DESC. */
export function isDocumentNumber(raw: unknown): boolean {
  if (typeof raw !== 'string') return false;
  const s = raw.trim();
  if (!s || isPlaceholderDocNumber(s)) return false;
  return !!parseDocumentNumber(s) || HYPHEN_NUMBER_RE.test(s);
}

export type NumberTargetCheck = { ok: true } | { ok: false; error: string };

/**
 * The one number check for moving a book from `from` to `to`, used by the rename route and by
 * Assign number on the client. A placeholder key is never a target. An unnumbered manual
 * (placeholder `from`) can only be given a real MCI document number. A numbered book keeps the
 * existing rename rules.
 */
export function checkNumberTarget(from: string, to: string): NumberTargetCheck {
  const f = String(from || '').trim();
  const t = String(to || '').trim();
  if (f === t) return { ok: true };
  if (isPlaceholderDocNumber(t)) return { ok: false, error: PLACEHOLDER_TARGET_MESSAGE };
  if (isPlaceholderDocNumber(f) && !isDocumentNumber(t)) return { ok: false, error: ASSIGN_INVALID_MESSAGE };
  return { ok: true };
}
