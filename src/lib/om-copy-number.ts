import { parseDocumentNumber } from '@/domain/document-number';
import { checkNumberTarget, DOCUMENT_NUMBER_EXAMPLE, isDocumentNumber, sameStoredNumber } from './om-number-target';

const EN = '\u2013';
const DIVISION_RE = /^(?:PS|CP|TRT|FB|ENG)$/i;

/**
 * What a person types in the copy dialog, in the app's stored form
 * MCI–TRT-0000630–CLIENT–DESC–OMM–REV0.1 (en dashes between parts, a hyphen inside TRT-0000630).
 * Em dashes become en dashes. A number typed with plain hyphens only gets en dashes when its parts
 * are unambiguous (division, project number, client, description, type, REV); anything else is left
 * as typed and the number check says what is wrong.
 */
export function normalizeCopyNumber(raw: string): string {
  let s = String(raw ?? '').trim().replace(/\s+/g, ' ').replace(/[\u2014\u2015]/g, EN);
  if (!s.includes(EN)) {
    const p = s.split('-').map((x) => x.trim());
    if (p.length === 7 && p[0].toUpperCase() === 'MCI' && DIVISION_RE.test(p[1]) && /^REV/i.test(p[6])) {
      return `${p[0]}${EN}${p[1]}-${p[2]}${EN}${p[3]}${EN}${p[4]}${EN}${p[5]}${EN}${p[6]}`;
    }
    return s;
  }
  // MCI–TRT-0000562-SNDL–STL–OMM–REV0.1: the dash after the project number was typed as a hyphen.
  const parts = s.split(EN).map((x) => x.trim());
  if (parts.length === 5 && parts[0].toUpperCase() === 'MCI' && /^REV/i.test(parts[4])) {
    const m = parts[1].match(/^(PS|CP|TRT|FB|ENG)-([^-]+)-(.+)$/i);
    if (m) s = [parts[0], `${m[1]}-${m[2]}`, m[3], parts[2], parts[3], parts[4]].join(EN);
  }
  return s;
}

/** The current number as a starting point, with the project number selected, or null when it has no such part. */
export function copyNumberStart(current: string): { value: string; selStart: number; selEnd: number } | null {
  const value = String(current ?? '').trim();
  if (!isDocumentNumber(value)) return null;
  const parsed = parseDocumentNumber(value);
  if (!parsed) return null;
  const at = value.indexOf(`${EN}${parsed.projectType}-`);
  if (at < 0) return null;
  const selStart = at + 1 + parsed.projectType.length + 1;
  if (value.slice(selStart, selStart + parsed.projectNumber.length) !== parsed.projectNumber) return null;
  return { value, selStart, selEnd: selStart + parsed.projectNumber.length };
}

/** An example in the shape of this book's own number, so the person sees what to type. */
export function copyNumberExample(current: string): string {
  const start = copyNumberStart(current);
  if (!start) return DOCUMENT_NUMBER_EXAMPLE;
  return start.value.slice(0, start.selStart) + '0000630' + start.value.slice(start.selEnd);
}

export const COPY_SAME_NUMBER_MESSAGE = "That is the same number as this book. Change the project number to make a copy.";
export const COPY_EXISTS_MESSAGE = 'That number already has a book. Open it from the Dashboard, or type a different number.';
export const COPY_SIGNED_OUT_MESSAGE = "You're signed out. Sign in again, then try again.";
export const COPY_FAILED_MESSAGE = "The copy wasn't made. Try again.";
export const COPY_OFFLINE_MESSAGE = "Couldn't reach the server. Check your connection and try again.";

/** Plain-words problem with a typed number, or '' when it can be sent. */
export function copyNumberProblem(from: string, typed: string): string {
  const to = normalizeCopyNumber(typed);
  if (!to) return 'Type the new document number.';
  if (sameStoredNumber(from, to)) return COPY_SAME_NUMBER_MESSAGE;
  const check = checkNumberTarget(from, to);
  if (check.ok) return '';
  if (/Enter a full MCI document number/i.test(check.error)) {
    return `That is not a full document number. It looks like this: ${copyNumberExample(from)}`;
  }
  if (/Use hyphens/i.test(check.error)) {
    return `Use a plain hyphen inside the division and project number, like TRT-0000630. Example: ${copyNumberExample(from)}`;
  }
  return check.error;
}

/** The server's answer to a refused copy, in words for the dialog. */
export function copyServerError(status: number, message: unknown, from: string): string {
  const m = typeof message === 'string' ? message.trim() : '';
  if (status === 401) return COPY_SIGNED_OUT_MESSAGE;
  if (/already has a book/i.test(m)) return COPY_EXISTS_MESSAGE;
  if (status === 409) return m || COPY_EXISTS_MESSAGE;
  if (/full MCI document number/i.test(m)) {
    return `That is not a full document number. It looks like this: ${copyNumberExample(from)}`;
  }
  if (status >= 500 || !m) return COPY_FAILED_MESSAGE;
  return m;
}
