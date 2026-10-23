import { bareRevision, getRevisionLabel, parseDocumentNumber } from '@/domain/document-number';
import { getProjectType } from '@/domain/config/project-types';
import { DOC_TYPE_NAMES } from '@/domain/config/taxonomies';
import type { ProjectTypeCode, RevisionType } from '@/domain/types';
import { looseNumberKey } from './loose-number';
import { checkNumberTarget, PLACEHOLDER_TARGET_MESSAGE, TEMPLATE_TARGET_MESSAGE } from './om-number-target';
import { PLACEHOLDER_PREFIX } from './om-unnumbered';

/**
 * Owner-only number edit: corrects a book's number in place (not a new revision). Shared by the
 * dialog and the server so both apply the same checks. The database work is in
 * admin-number-edit-db.ts.
 */

export const NUMBER_EDIT_MAX_LENGTH = 160;
export const NUMBER_EDIT_SAME_MESSAGE = 'The new number is the same as the current number.';
export const NUMBER_EDIT_EMPTY_MESSAGE = 'Enter the new document number.';
export const NUMBER_EDIT_CHARS_MESSAGE = 'The number cannot contain line breaks, tabs or other control characters.';
export const NUMBER_EDIT_LENGTH_MESSAGE = `The number is longer than ${NUMBER_EDIT_MAX_LENGTH} characters.`;
export const NUMBER_EDIT_TEMPLATE_SOURCE_MESSAGE = 'A template has no document number to edit.';
export const NUMBER_EDIT_STALE_MESSAGE =
  'This book’s number changed after the dialog opened (another tab or person may have changed it). Close the dialog, reload and try again.';
export const NUMBER_EDIT_DUPLICATE_CODE = 'NUMBER_TAKEN';
export const NUMBER_EDIT_STALE_CODE = 'NUMBER_STALE';
export const NUMBER_EDIT_AMBIGUOUS_CODE = 'REGISTER_AMBIGUOUS';
export const NUMBER_EDIT_FORBIDDEN_MESSAGE = 'Only the owner can edit document numbers.';
export const NUMBER_EDIT_PROTECTED_CODE = 'NUMBER_PROTECTED';
export const NUMBER_EDIT_PROTECTED_MESSAGE = 'This book is protected. Its number cannot be edited here.';

/** Book and register row ids the number edit never touches. */
export const NUMBER_EDIT_PROTECTED_IDS: readonly string[] = [
  'cmvfpdjaf0001ia08z8yh8xh3',
  'cmvgz1fib0000l608bz18teh5',
  'cmvfpd9ei0000ia08jkflr9df',
];
/** The MCI-TRT 0562 / 0000562 book: any digit run that is 562 with optional leading zeros. */
const PROTECTED_562_RE = /(^|[^0-9])0*562([^0-9]|$)/;

/** True when either number belongs to a protected book: the 0562 book or any unnumbered (UNNUMBERED-…) manual. */
export function isProtectedNumberEdit(from: string, to: string): boolean {
  const f = String(from ?? '').trim();
  const t = String(to ?? '').trim();
  if (f.toUpperCase().startsWith(PLACEHOLDER_PREFIX)) return true;
  return PROTECTED_562_RE.test(f) || PROTECTED_562_RE.test(t);
}

export function numberEditDuplicateMessage(to: string, where: 'book' | 'register'): string {
  return where === 'book'
    ? `${to} is already used by another saved book. Pick a different number.`
    : `${to} is already in the document register. Pick a different number.`;
}

/** One entry in a book's number edit history (ctx.numberEdits). */
export type NumberEdit = {
  at: string;
  by: string;
  from: string;
  to: string;
  /** Register rows renamed with the book (0 when the number was not in the register). */
  registerRows: number;
};

export const NUMBER_MOVED_CODE = 'NUMBER_MOVED';

/**
 * A save under a number the owner has since edited away (a tab opened before the edit). Saving
 * would recreate the old number as a second book, so nothing is written.
 */
export class NumberMovedError extends Error {
  readonly code = NUMBER_MOVED_CODE;
  constructor(
    readonly from: string,
    readonly to: string
  ) {
    super(`${from} was renumbered to ${to}. This tab is out of date: open ${to} from the dashboard. Nothing was saved.`);
    this.name = 'NumberMovedError';
  }
}

/** ctx.numberEdits is written only by the number edit route; saves keep the stored list. */
export const NUMBER_EDITS_KEY = 'numberEdits';

export function readNumberEdits(ctx: unknown): NumberEdit[] {
  const list = ctx && typeof ctx === 'object' ? (ctx as Record<string, unknown>)[NUMBER_EDITS_KEY] : null;
  if (!Array.isArray(list)) return [];
  return list.filter(
    (e): e is NumberEdit =>
      !!e && typeof e === 'object' && typeof (e as NumberEdit).from === 'string' && typeof (e as NumberEdit).to === 'string'
  );
}

export type NumberEditCheck = { ok: true; warnings: string[] } | { ok: false; error: string };

/**
 * Blocks only what can never be a book's number (empty, unchanged, template and unnumbered keys,
 * control characters, absurd length). Anything that breaks the normal number rules is a warning,
 * since the owner may need a number the rules do not know.
 */
export function checkNumberEdit(from: string, to: string): NumberEditCheck {
  const f = String(from ?? '').trim();
  const t = String(to ?? '').trim();
  if (!t) return { ok: false, error: NUMBER_EDIT_EMPTY_MESSAGE };
  if (f.startsWith('TEMPLATE::')) return { ok: false, error: NUMBER_EDIT_TEMPLATE_SOURCE_MESSAGE };
  if (isProtectedNumberEdit(f, t)) return { ok: false, error: NUMBER_EDIT_PROTECTED_MESSAGE };
  if (t === f) return { ok: false, error: NUMBER_EDIT_SAME_MESSAGE };
  if (/[\u0000-\u001f\u007f]/.test(String(to ?? '').replace(/^\s+|\s+$/g, ''))) return { ok: false, error: NUMBER_EDIT_CHARS_MESSAGE };
  if (t.length > NUMBER_EDIT_MAX_LENGTH) return { ok: false, error: NUMBER_EDIT_LENGTH_MESSAGE };
  if (t.startsWith('TEMPLATE::')) return { ok: false, error: TEMPLATE_TARGET_MESSAGE };
  if (t.toUpperCase().startsWith(PLACEHOLDER_PREFIX)) return { ok: false, error: PLACEHOLDER_TARGET_MESSAGE };
  const warnings: string[] = [];
  const normal = checkNumberTarget(f, t);
  if (!normal.ok) warnings.push(`Format: ${normal.error}`);
  const a = parseDocumentNumber(f)?.projectType;
  const b = parseDocumentNumber(t)?.projectType;
  if (a && b && a !== b) warnings.push(`The division changes from ${a} to ${b}. The book keeps its current template and layout.`);
  return { ok: true, warnings };
}

/** Same number apart from case and dash kind (the register's loose match). */
export function sameLooseNumber(a: string, b: string): boolean {
  return looseNumberKey(a) === looseNumberKey(b);
}

type Segments = Partial<{
  projectType: string;
  projectNumber: string;
  client: string;
  description: string;
  docType: string;
  revision: string;
}>;

/**
 * The parts a number spells out. Client and description are only separable in the en-dash form
 * (MCI–PS-123–CLIENT–DESC–OMM–REV0); the hyphen form gives division, project, type and revision.
 */
export function numberSegments(n: string): Segments {
  const s = String(n || '').trim();
  const parsed = parseDocumentNumber(s);
  if (!parsed) return {};
  const out: Segments = {
    projectType: parsed.projectType,
    projectNumber: parsed.projectNumber,
    docType: parsed.docType,
    revision: bareRevision(parsed.revision).toUpperCase(),
  };
  const parts = s.split(/[\u2013\u2014]/).map((p) => p.trim());
  if (parts.length >= 6 && parts[0].toUpperCase() === 'MCI' && /^REV/i.test(parts[parts.length - 1])) {
    const middle = parts.slice(2, parts.length - 2);
    out.client = middle[0];
    out.description = middle.slice(1).join('\u2013');
  }
  return out;
}

const norm = (v: unknown) => String(v ?? '').trim().toUpperCase();

/**
 * A ctx field follows the number only when it still shows the old number's part (or is empty),
 * so a hand-typed client or description is never overwritten.
 */
function follows(current: unknown, oldPart: string | undefined, newPart: string | undefined, bare = false): boolean {
  if (newPart === undefined || oldPart === undefined) return false;
  const c = bare ? bareRevision(String(current ?? '')).toUpperCase() : norm(current);
  const o = bare ? bareRevision(oldPart).toUpperCase() : norm(oldPart);
  const n = bare ? bareRevision(newPart).toUpperCase() : norm(newPart);
  if (o === n && newPart === oldPart) return false;
  return c === '' || c === o;
}

/** The book's context on the new number. The edit history is appended by the caller. */
export function contextForNumberEdit(ctxIn: unknown, from: string, to: string): Record<string, unknown> {
  const ctx: Record<string, unknown> =
    ctxIn && typeof ctxIn === 'object' && !Array.isArray(ctxIn) ? { ...(ctxIn as Record<string, unknown>) } : {};
  ctx.documentNumber = to;
  ctx.num = to;
  const a = numberSegments(from);
  const b = numberSegments(to);
  if (follows(ctx.projectType, a.projectType, b.projectType)) ctx.projectType = b.projectType;
  if (follows(ctx.projectNumber, a.projectNumber, b.projectNumber)) ctx.projectNumber = b.projectNumber;
  if (follows(ctx.client, a.client, b.client)) ctx.client = b.client;
  if (follows(ctx.description, a.description, b.description)) ctx.description = b.description;
  if (follows(ctx.docType, a.docType, b.docType)) {
    ctx.docType = b.docType;
    ctx.docTypeName = DOC_TYPE_NAMES[String(b.docType)] ?? ctx.docTypeName;
  }
  if (follows(ctx.revision, a.revision, b.revision, true)) {
    ctx.revision = b.revision;
    ctx.revisionLabel = getRevisionLabel(String(b.revision));
  }
  return ctx;
}

/** Register columns that follow from the number. Columns the number does not spell out are kept. */
export function registerFieldsForNumber(
  row: { projectType: string; projectTypeName: string; projectNumber: string; client: string; description: string; docType: string; docTypeName: string; revision: string; revisionType: string; revisionLabel: string; baseKey: string },
  from: string,
  to: string
): Record<string, string> {
  const out: Record<string, string> = {};
  const p = parseDocumentNumber(to);
  if (!p) return out;
  const a = numberSegments(from);
  const b = numberSegments(to);
  out.baseKey = p.baseKey;
  if (p.projectType !== row.projectType) {
    out.projectType = p.projectType;
    try {
      out.projectTypeName = getProjectType(p.projectType as ProjectTypeCode).name;
    } catch {
      /* keep the old name for an unknown code */
    }
  }
  if (p.projectNumber !== row.projectNumber) out.projectNumber = p.projectNumber;
  if (p.docType !== row.docType) {
    out.docType = p.docType;
    out.docTypeName = DOC_TYPE_NAMES[p.docType] ?? p.docType;
  }
  const rev = bareRevision(p.revision).toUpperCase();
  if (rev !== norm(row.revision)) {
    out.revision = rev;
    out.revisionLabel = getRevisionLabel(rev);
    out.revisionType = (/^[A-E]$/.test(rev) ? 'approval' : 'review') satisfies RevisionType;
  }
  if (b.client !== undefined && follows(row.client, a.client, b.client)) out.client = b.client;
  if (b.description !== undefined && follows(row.description, a.description, b.description)) out.description = b.description;
  return out;
}

/** How many times the old number appears as typed text in the book (left for the owner to edit). */
export function countNumberMentions(from: string, book: Record<string, unknown>): number {
  const f = String(from || '').trim();
  if (!f) return 0;
  const cover = book.cover && typeof book.cover === 'object' ? { ...(book.cover as Record<string, unknown>) } : {};
  delete cover.documentNumber;
  const text = JSON.stringify([book.fields ?? {}, book.customSections ?? {}, cover, book.revisionRows ?? []]);
  const needle = JSON.stringify(f).slice(1, -1);
  let n = 0;
  for (let i = text.indexOf(needle); i !== -1; i = text.indexOf(needle, i + needle.length)) n++;
  return n;
}

/**
 * Splits the new number around the part that differs from the old one (longest common prefix and
 * suffix, not overlapping), so the confirm panel can highlight just the change.
 */
export function splitNumberChange(from: string, to: string): { before: string; changed: string; after: string } {
  const a = String(from ?? '');
  const b = String(to ?? '');
  let pre = 0;
  while (pre < a.length && pre < b.length && a[pre] === b[pre]) pre++;
  let suf = 0;
  while (suf < a.length - pre && suf < b.length - pre && a[a.length - 1 - suf] === b[b.length - 1 - suf]) suf++;
  return { before: b.slice(0, pre), changed: b.slice(pre, b.length - suf), after: b.slice(b.length - suf) };
}
