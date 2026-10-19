import { KNOWN_DOC_TYPES, parseDocumentNumber } from '@/domain/document-number';
import { PROJECT_TYPES } from '@/domain/config/project-types';
import { isPlaceholderDocNumber, PLACEHOLDER_PREFIX } from './om-unnumbered';

export const ASSIGN_INVALID_MESSAGE = 'Enter a full MCI document number, ending in its REV segment.';
export const RENAME_INVALID_MESSAGE = 'Enter a full MCI document number, ending in its REV segment, or a PCN number.';
export const PLACEHOLDER_TARGET_MESSAGE = 'A book cannot be moved to an unnumbered key.';
export const TEMPLATE_TARGET_MESSAGE = 'A book cannot be moved to a template key.';
export const DASH_TARGET_MESSAGE = 'Use hyphens (-), not en dashes, in the new number.';
export const PCN_TARGET_MESSAGE = 'Only a PCN book can take a PCN number. Use an MCI document number.';

export function divisionMismatchMessage(numberDivision: string, manualDivision: string): string {
  return `This number is for division ${numberDivision}, but this manual is ${manualDivision}. Use a ${manualDivision} number.`;
}

/** A book's division failed the number check (400 on the route). */
export class NumberTargetError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'NumberTargetError';
  }
}

const PROJECT_TYPE_CODES: readonly string[] = PROJECT_TYPES.map((p) => p.code);

/**
 * A manual's division code (PS, TRT, CP, FB, ENG; PROJECT_TYPES in project-types.ts): its
 * ctx.projectType, else the division of its current number. TRT is the code; WET is only its
 * branding. Null when neither is known.
 */
export function manualDivision(projectType: unknown, documentNumber?: string | null): string | null {
  const code = String(projectType || '').trim().toUpperCase();
  if (PROJECT_TYPE_CODES.includes(code)) return code;
  return parseDocumentNumber(String(documentNumber || ''))?.projectType ?? null;
}

const PCN_NUMBER_RE = /^PCN-[0-9A-Za-z.]+$/i;

const TARGET_PROJECT_NUMBER_RE = /^[0-9A-Za-z.]+$/;

/**
 * True for an MCI document number a book may be moved to, never a placeholder key. Stricter than
 * parseDocumentNumber, which stays lenient so stored numbers keep reading: the docType must be a
 * known code (DOC_TYPE_NAMES) and the project number only letters, digits and dots.
 */
export function isDocumentNumber(raw: unknown): boolean {
  if (typeof raw !== 'string') return false;
  const s = raw.trim();
  if (!s || isPlaceholderDocNumber(s)) return false;
  const parsed = parseDocumentNumber(s);
  if (!parsed) return false;
  return KNOWN_DOC_TYPES.includes(parsed.docType) && TARGET_PROJECT_NUMBER_RE.test(parsed.projectNumber);
}

/** PCN numbers are built as PCN-<n> (buildDocumentNumber) and have no REV segment. */
export function isPcnNumber(raw: unknown): boolean {
  return typeof raw === 'string' && PCN_NUMBER_RE.test(raw.trim());
}

export type NumberTargetCheck = { ok: true } | { ok: false; error: string };

/**
 * The one number check for moving a book from `from` to `to`, used by the rename route (Change #
 * and Assign number), renameBook, and both client dialogs.
 * - Same number: allowed (saves client, project number or description only).
 * - Template and unnumbered keys are never a target.
 * - An unnumbered manual can only be given an MCI document number.
 * - A numbered book can move to an MCI document number; only a PCN book can move to another PCN number.
 * - When the manual's division is known, an MCI number must be for that division. PCN is exempt.
 */
export function checkNumberTarget(
  from: string,
  to: string,
  opts: { division?: string | null } = {}
): NumberTargetCheck {
  const f = String(from || '').trim();
  const t = String(to || '').trim();
  if (f === t) return { ok: true };
  if (t.startsWith('TEMPLATE::')) return { ok: false, error: TEMPLATE_TARGET_MESSAGE };
  if (t.toUpperCase().startsWith(PLACEHOLDER_PREFIX)) return { ok: false, error: PLACEHOLDER_TARGET_MESSAGE };
  const invalid = (message: string): NumberTargetCheck =>
    /[\u2013\u2014]/.test(t) && isDocumentNumber(t.replace(/[\u2013\u2014]/g, '-'))
      ? { ok: false, error: DASH_TARGET_MESSAGE }
      : { ok: false, error: message };
  if (isPlaceholderDocNumber(f)) {
    if (!isDocumentNumber(t)) return invalid(ASSIGN_INVALID_MESSAGE);
  } else if (isPcnNumber(t)) {
    return isPcnNumber(f) ? { ok: true } : { ok: false, error: PCN_TARGET_MESSAGE };
  } else if (!isDocumentNumber(t)) {
    return invalid(RENAME_INVALID_MESSAGE);
  }
  const division = opts.division ? String(opts.division).trim().toUpperCase() : '';
  const target = parseDocumentNumber(t)?.projectType;
  if (division && target && target !== division) {
    return { ok: false, error: divisionMismatchMessage(target, division) };
  }
  return { ok: true };
}
