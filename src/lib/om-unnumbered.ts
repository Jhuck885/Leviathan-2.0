import {
  canonicalFloboyDocumentNumber,
  isLegacyFloboyDocumentNumber,
} from '@/domain/config/floboy-stations';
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
  if (isPlaceholderDocNumber(n)) return '';
  // Legacy FB-CTX-… stays verbatim until Change Number / Revise rewrites the stored value.
  // Current FLOBOY-… forms still get ALL-CAPS case normalize.
  if (isLegacyFloboyDocumentNumber(n)) return n;
  return canonicalFloboyDocumentNumber(n) || n;
}

/**
 * Running header / cover document-number line: one expression for both so they can never differ.
 * Placeholder / empty → "O&M Manual" (same fallback the header has always used).
 */
export function printedDocNumber(documentNumber: string | null | undefined): string {
  return displayDocNumber(documentNumber) || 'O&M Manual';
}

const HEADER_DOC_HYPHEN = /[\u002d\u2013\u2014\u2212]/;

function escHeaderDocNumber(s: string): string {
  return String(s || '')
    .replace(/&/g, '&' + 'amp;')
    .replace(/</g, '&' + 'lt;')
    .replace(/>/g, '&' + 'gt;')
    .replace(/"/g, '&' + 'quot;');
}

/**
 * Running-header document number as HTML: the printed number, escaped, with a
 * `<wbr>` after each hyphen so a long number wraps at a hyphen only. The stored
 * number is unchanged; `textContent` has no extra characters.
 */
export function headerDocNumberInnerHtml(documentNumber: string | null | undefined): string {
  const title = printedDocNumber(documentNumber);
  let out = '';
  for (let i = 0; i < title.length; i++) {
    const ch = title[i];
    out += escHeaderDocNumber(ch);
    if (HEADER_DOC_HYPHEN.test(ch) && i < title.length - 1) out += '<wbr>';
  }
  return out;
}

/** Replace an `.om-doc-number` element's children with hyphen-break HTML from its text. */
export function applyHeaderDocNumberBreaks(el: Element): void {
  el.innerHTML = headerDocNumberInnerHtml(el.textContent || '');
}

/**
 * On-screen names for specific unnumbered books, keyed by their placeholder key. Display only:
 * the stored number, ctx and content are untouched, and print output still uses the stored fields.
 * Keyed by number because the saved data has no marker that picks out the book on its own.
 */
export const UNNUMBERED_DISPLAY_NAMES: Readonly<Record<string, string>> = {
  'UNNUMBERED-cnztfb3wvftg6ete7ccg': 'WET RO - Master',
};

/** The on-screen name of a listed unnumbered book, or null. */
export function unnumberedDisplayName(documentNumber: unknown): string | null {
  const n = String(documentNumber || '').trim();
  return Object.prototype.hasOwnProperty.call(UNNUMBERED_DISPLAY_NAMES, n) ? UNNUMBERED_DISPLAY_NAMES[n] : null;
}

/** The number to show on screen (header, prompts): a listed name, "UNNUMBERED" for a placeholder, otherwise the number. */
export function uiDocNumber(documentNumber: string | null | undefined): string {
  const n = String(documentNumber || '').trim();
  return unnumberedDisplayName(n) ?? (isPlaceholderDocNumber(n) ? 'UNNUMBERED' : (canonicalFloboyDocumentNumber(n) || n));
}

/** Label only. Unnumbered manuals default to Working; numbered books have no label. */
export function manualStatusOf(ctx: { documentNumber?: string; manualStatus?: unknown } | null | undefined): ManualStatus | null {
  const raw = ctx?.manualStatus;
  if (raw === 'Master' || raw === 'Working') return raw;
  return isPlaceholderDocNumber(ctx?.documentNumber) ? 'Working' : null;
}

/**
 * A numbered Master carries the number it was given in ctx.masterNumber. The label holds only on
 * that number, so a context copied or seeded from a Master onto another number is not a Master.
 */
export const MASTER_NUMBER_KEY = 'masterNumber';

/** The label a context keeps on documentNumber: Master/Working unnumbered; numbered, only its own Master. */
export function keptManualStatus(
  ctx: { manualStatus?: unknown; masterNumber?: unknown } | null | undefined,
  documentNumber: unknown
): ManualStatus | undefined {
  const raw = ctx?.manualStatus;
  if (isPlaceholderDocNumber(documentNumber)) return raw === 'Master' || raw === 'Working' ? raw : undefined;
  const num = String(documentNumber || '').trim();
  return raw === 'Master' && !!num && String(ctx?.masterNumber || '').trim() === num ? 'Master' : undefined;
}

/** The label fields a context keeps on documentNumber (a numbered Master is marked with that number). */
export function manualStatusFields(
  ctx: { manualStatus?: unknown; masterNumber?: unknown } | null | undefined,
  documentNumber: string
): { manualStatus?: ManualStatus; masterNumber?: string } {
  const status = keptManualStatus(ctx, documentNumber);
  if (!status) return {};
  return isPlaceholderDocNumber(documentNumber) ? { manualStatus: status } : { manualStatus: status, masterNumber: documentNumber.trim() };
}

/** Link ctx keys on Master/Working rows. Stripped when a book is copied or given a number. */
export const LINK_CTX_KEYS_COPY = [
  'workingOf',
  'masterOf',
  'masterName',
  'masterDivision',
  'publishedAt',
] as const;

/** A new book (copy, revision, seed) never starts as a Master: the label, its number and link keys go. */
export function withoutManualStatus<T extends Record<string, unknown>>(ctx: T): T {
  const out = { ...ctx };
  delete out.manualStatus;
  delete out[MASTER_NUMBER_KEY];
  for (const k of LINK_CTX_KEYS_COPY) delete out[k];
  return out;
}

/** Renumber only (Assign number, number correction): the same book keeps its Master label on its new number. */
export function renumberManualStatus(ctx: Record<string, unknown>, from: string, to: string): void {
  const status = keptManualStatus(ctx, from);
  delete ctx.manualStatus;
  delete ctx[MASTER_NUMBER_KEY];
  Object.assign(ctx, manualStatusFields({ manualStatus: status, masterNumber: to }, to));
}

export function unnumberedLabel(ctx: { documentNumber?: string; manualStatus?: unknown }): string {
  const name = unnumberedDisplayName(ctx.documentNumber);
  if (name) return name;
  return `Unnumbered (${manualStatusOf(ctx) || 'Working'})`;
}

/** Divisions offered for a manual without a number (dashboard card and delete prompt). */
export const UNNUMBERED_DIVISIONS = [
  ['PS', 'PS – FlowTronex pump stations'],
  ['TRT', 'TRT – WET water treatment'],
  ['CP', 'CP – Control panels'],
  ['FB', 'FB – FloBoy'],
  ['ENG', 'ENG – Engineering'],
] as const;

function divisionName(code: unknown): string {
  const c = String(code || '').trim().toUpperCase();
  if (!c) return 'Unknown division';
  const hit = UNNUMBERED_DIVISIONS.find(([k]) => k === c);
  return hit ? hit[1] : c;
}

/** Master title for the top bar and Saved Drafts (name, fixed display name, or "<Div> Master (unnamed)"). */
export function masterDisplayTitle(ctx: {
  documentNumber?: string;
  masterName?: unknown;
  projectType?: unknown;
} | null | undefined): string {
  const named = String(ctx?.masterName || '').trim();
  if (named) return named;
  const fixed = unnumberedDisplayName(ctx?.documentNumber);
  if (fixed) return fixed;
  const div = String(ctx?.projectType || 'PS').toUpperCase() || 'PS';
  return `${div} Master (unnamed)`;
}

/** Published date only in America/Chicago, e.g. "Oct 27" (spec: never a time for this label). */
export function publishedDateCentral(iso: unknown): string {
  const t = Date.parse(String(iso || ''));
  if (!Number.isFinite(t)) return '';
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Chicago',
    month: 'short',
    day: 'numeric',
  }).format(new Date(t));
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

/** The Dashboard's bulk delete: the books and their register entries go, not only the Drive copy. */
export function draftsBulkDeletePrompt(count: number): string {
  return (
    `Delete ${count} draft(s)?\n\n` +
    'The books are deleted from Leviathan, with any Google Drive copy, and so are their register entries. ' +
    'Their document numbers can be used again. Cannot be undone.'
  );
}

/** Confirm text for deleting a saved book from the Drafts list. */
export function draftDeletePrompt(d: {
  documentNumber: string;
  projectType?: string;
  manualStatus?: unknown;
  updatedAt?: string;
  masterName?: string;
}): string {
  if (!isPlaceholderDocNumber(d.documentNumber)) {
    return `Delete this draft?\n\n${d.documentNumber}\n\nThe book and its register entry are deleted. The document number can be used again.`;
  }
  const name =
    String(d.masterName || '').trim() ||
    unnumberedDisplayName(d.documentNumber) ||
    '';
  if (manualStatusOf(d) === 'Master') {
    return (
      'Delete this Master?\n\n' +
      (name ? `Everyone loses ${name} as a template. ` : '') +
      "Documents made from it aren't changed. Its Working copy stays, marked unlinked.\n\n" +
      'The Master is deleted.'
    );
  }
  return (
    'Delete this unnumbered manual?\n\n' +
    (name ? `Name: ${name}\n` : '') +
    `Division: ${divisionName(d.projectType)}\n` +
    `Label: ${manualStatusOf(d) || 'Working'}\n` +
    `Saved: ${savedTimeCentral(d.updatedAt)}\n\n` +
    'The book is deleted.'
  );
}
