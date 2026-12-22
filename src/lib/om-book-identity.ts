/**
 * A book's template identity: its division, document kind and template ids. It decides which
 * template bundle the builder opens the book with (titles, stock text, which fields exist), so a
 * wrong identity turns one division's book into another's.
 *
 * The identity of a book the server has is the server copy's, always. This browser's shared
 * last-opened context ('mci_om_context') and its local copy of the book only supply it for a book
 * the server does not have yet. Opening a book never changes it; a save that changes it is refused
 * (409) unless it carries IDENTITY_CHANGE_KEY from an explicit action that changes it (Blank Doc).
 */
import { divisionFromDocumentNumber, lockDocKind, lockSession, resolveBookOutline } from './om-division-lock';
import { coverDocTypeCode } from './om-cover-project-number';
import { brandDivision } from './om-brand-resolve';
import { isCpTemplateId } from './om-cp-templates';
import { isPsTemplateId } from './om-ps-templates';
import { isUserTemplateId } from './om-user-templates';

type Ctx = Record<string, unknown>;

/** The ctx keys an identity is read from (aliases included), and the only ones identity copies move. */
export const IDENTITY_KEYS = [
  'projectType',
  'proj',
  'docType',
  'type',
  'psTemplateId',
  'wetTemplateId',
  'wspTemplateId',
  'blankDocument',
  'sourceOutline',
] as const;

export type BookIdentity = {
  projectType: string;
  docType: string;
  wetTemplateId?: string;
  psTemplateId?: string;
  wspTemplateId?: string;
  blankDocument: boolean;
};

function docOf(ctx: Ctx | null | undefined): string {
  if (!ctx || typeof ctx !== 'object') return '';
  return String(ctx.documentNumber || ctx.num || '').trim();
}

/**
 * The identity `raw` opens as for `documentNumber` (default: the ctx's own number). The same
 * reading normalizeContext uses, so a saved context and the one the builder makes from it agree.
 */
export function bookIdentityDetail(raw: Ctx | null | undefined, documentNumber?: string) {
  const ctx = raw && typeof raw === 'object' ? raw : {};
  const doc = documentNumber ?? String(ctx.documentNumber || ctx.num || '');
  const rawDocType = String(ctx.docType || ctx.type || '');
  const locked = resolveBookOutline(ctx, doc);
  const kind = locked.kind === 'OTHER' ? coverDocTypeCode(doc, rawDocType) : locked.kind;
  const isWsp = locked.kind === 'WSP';
  const identity: BookIdentity = {
    projectType: locked.division,
    docType: kind || rawDocType,
    wetTemplateId: isWsp ? undefined : locked.wetTemplateId,
    psTemplateId: isWsp ? undefined : locked.psTemplateId,
    wspTemplateId: isWsp ? locked.wspTemplateId : undefined,
    blankDocument: locked.blank,
  };
  return { identity, kind, isWsp };
}

export function bookIdentity(raw: Ctx | null | undefined, documentNumber?: string): BookIdentity {
  return bookIdentityDetail(raw, documentNumber).identity;
}

/** A stable text form of an identity: what IDENTITY_CHANGE_KEY names as the identity being changed. */
export function identitySignature(id: BookIdentity): string {
  return [
    id.projectType,
    id.docType,
    id.psTemplateId || '',
    id.wetTemplateId || '',
    id.wspTemplateId || '',
    id.blankDocument ? 'blank' : '',
  ].join('|');
}

/** Whether two contexts open `documentNumber` with the same template identity. */
export function sameBookIdentity(a: Ctx | null | undefined, b: Ctx | null | undefined, documentNumber: string): boolean {
  return identitySignature(bookIdentity(a, documentNumber)) === identitySignature(bookIdentity(b, documentNumber));
}

/** `ctx` with its identity keys taken from `source` (a key `source` lacks is dropped, not kept). */
export function withIdentityOf<T extends Ctx>(ctx: T, source: Ctx): T {
  const out: Ctx = { ...ctx };
  for (const k of IDENTITY_KEYS) {
    delete out[k];
    if (source[k] !== undefined) out[k] = source[k];
  }
  return out as T;
}

/** `ctx` without any identity key. */
export function withoutIdentity<T extends Ctx>(ctx: T): T {
  const out: Ctx = { ...ctx };
  for (const k of IDENTITY_KEYS) delete out[k];
  return out as T;
}

export function hasIdentity(ctx: Ctx | null | undefined): boolean {
  return !!ctx && typeof ctx === 'object' && IDENTITY_KEYS.some((k) => ctx[k] !== undefined && ctx[k] !== '');
}

/**
 * Raw division and template ids as they sit on the context, before lockSession. A numbered book
 * locks its division from the number, so a local copy whose raw ctx is another division can still
 * collapse to the same locked identity; the fields in that copy are the other division's.
 */
export function rawIdentityDiffers(serverCtx: Ctx, localCtx: Ctx): boolean {
  const rawDiv = (ctx: Ctx) => String(ctx.projectType || ctx.proj || '').trim().toUpperCase();
  const sd = rawDiv(serverCtx);
  const ld = rawDiv(localCtx);
  if (sd && ld && sd !== ld) return true;
  // Only a value both copies actually name can conflict. A local copy often has the template id
  // the builder filled in after open, while a stored server ctx may only have the division: that
  // is the same book, and the held fields must still win when they are newer.
  const named = (ctx: Ctx, key: string) => {
    const v = ctx[key];
    return v != null && String(v) !== '' ? String(v) : '';
  };
  for (const key of ['psTemplateId', 'wetTemplateId', 'wspTemplateId'] as const) {
    const s = named(serverCtx, key);
    const l = named(localCtx, key);
    if (s && l && s !== l) return true;
  }
  return false;
}

/**
 * This browser's copy of a book whose server copy has another identity: it was made under another
 * division's or template's context, so applying or sending it would rewrite the book. False when
 * either copy has no context (nothing to compare).
 *
 * Compared both after lockSession and on the raw ctx: a numbered book can lock a local copy of
 * another division to the same identity, and that copy's fields must still not win.
 */
export function localCopyIdentityDiffers(
  serverCtx: Ctx | null | undefined,
  localCtx: Ctx | null | undefined,
  documentNumber: string
): boolean {
  if (!serverCtx || typeof serverCtx !== 'object' || !localCtx || typeof localCtx !== 'object') return false;
  if (!hasIdentity(localCtx)) return false;
  if (!sameBookIdentity(serverCtx, localCtx, documentNumber)) return true;
  return rawIdentityDiffers(serverCtx, localCtx);
}

/**
 * The context the shared last-opened slot gets for `to` after a rename, copy or new revision.
 * `target` is what the server stored under `to` (its reply). The stored last-opened context is used
 * only when it is the same book (its number is `from` or `to`), and its identity only when the
 * server's reply names none: another book's division, template or job details never move onto `to`.
 */
export function contextForNumber(opts: {
  to: string;
  from?: string;
  stored: Ctx | null | undefined;
  target: Ctx | null | undefined;
}): Ctx {
  const to = opts.to.trim();
  const from = String(opts.from || '').trim();
  const stored = opts.stored && typeof opts.stored === 'object' ? opts.stored : null;
  const target = opts.target && typeof opts.target === 'object' ? opts.target : {};
  const storedDoc = docOf(stored);
  const sameBook = !!stored && !!storedDoc && (storedDoc === to || (!!from && storedDoc === from));
  const base: Ctx = sameBook ? { ...stored } : {};
  const merged: Ctx = { ...base, ...withoutIdentity(target) };
  const identitySource = hasIdentity(target) ? target : sameBook ? (stored as Ctx) : {};
  return { ...withIdentityOf(merged, identitySource), documentNumber: to, num: to };
}

/**
 * A new book's division is its own: the division in its number, else the division the register
 * reads from its number, else its register row's division.
 * Whatever division the browser's context carried (the last book opened, a template picked earlier)
 * is replaced, and a WET template id is dropped from a book that is not WET. A PS template id is
 * dropped from a book that is not PS or FB, so a leaked ps-go-by does not become the new book's
 * skeleton. With neither naming a division (unnumbered books, a revision whose row is written
 * after its book), the context is kept: a revision's context is its parent book's, copied on the server.
 */
function numberDivisionOf(documentNumber: string, registerDivision?: unknown): string {
  return divisionFromDocumentNumber(documentNumber) || brandDivision(registerDivision);
}

/**
 * Template ids lockSession keeps for an exact copy. A copy whose template would not stay on this
 * number is left as it was (the outline already follows the number when it is opened).
 */
function keptSourceOutline(ctx: Ctx, documentNumber: string, registerDivision?: unknown): Ctx | null {
  const numberDivision = numberDivisionOf(documentNumber, registerDivision);
  const locked = lockSession({
    projectType: String(ctx.projectType || ctx.proj || ''),
    documentNumber,
    docType: String(ctx.docType || ctx.type || ''),
    wetTemplateId: ctx.wetTemplateId ? String(ctx.wetTemplateId) : undefined,
    psTemplateId: ctx.psTemplateId ? String(ctx.psTemplateId) : undefined,
    wspTemplateId: ctx.wspTemplateId ? String(ctx.wspTemplateId) : undefined,
    blankDocument: ctx.blankDocument,
    sourceOutline: true,
  });
  if (!numberDivision || locked.division === numberDivision) return null;
  const next: Ctx = { ...ctx, projectType: locked.division, sourceOutline: true };
  if (locked.wetTemplateId) next.wetTemplateId = locked.wetTemplateId;
  else delete next.wetTemplateId;
  if (locked.psTemplateId) next.psTemplateId = locked.psTemplateId;
  else delete next.psTemplateId;
  if (locked.wspTemplateId) next.wspTemplateId = locked.wspTemplateId;
  else delete next.wspTemplateId;
  return next;
}

export function withOwnDivision(
  ctx: Ctx,
  documentNumber: string,
  registerDivision?: unknown,
  keepSourceOutline = false
): Ctx {
  // Only the server sets this, from a book it loaded. A flag on the request body is not one.
  if (keepSourceOutline) {
    const kept = keptSourceOutline(ctx, documentNumber, registerDivision);
    if (kept) return kept;
    return ctx;
  }
  const division = numberDivisionOf(documentNumber, registerDivision);
  if (!division) return ctx;
  const next: Ctx = { ...ctx, projectType: division };
  delete next.sourceOutline;
  if (division !== 'TRT') delete next.wetTemplateId;
  if (division !== 'PS' && division !== 'FB') {
    const ps = String(next.psTemplateId || '');
    if (ps && ps !== 'blank' && isPsTemplateId(ps) && !isCpTemplateId(ps)) delete next.psTemplateId;
  }
  if (division !== 'CP') {
    const ps = String(next.psTemplateId || '');
    if (ps && ps !== 'blank' && isCpTemplateId(ps)) delete next.psTemplateId;
  }
  if (division === 'TRT') {
    const ps = String(next.psTemplateId || '');
    if (ps && ps !== 'blank' && !isUserTemplateId(ps)) delete next.psTemplateId;
  }
  const numDocType = coverDocTypeCode(documentNumber, null);
  const kind = lockDocKind(documentNumber, numDocType || String(next.docType || next.type || ''));
  if (kind !== 'WSP') {
    delete next.wspTemplateId;
  } else {
    delete next.psTemplateId;
    delete next.wetTemplateId;
  }
  return next;
}

/** Sent with a save that changes the book's identity on purpose: the signature of the identity it changes. */
export const IDENTITY_CHANGE_KEY = 'identityChange';
export const BOOK_IDENTITY_CODE = 'BOOK_IDENTITY_CHANGED';

function describe(id: BookIdentity): string {
  const tpl = id.wspTemplateId || id.psTemplateId || id.wetTemplateId || 'default';
  return `${id.projectType} ${tpl}${id.blankDocument && tpl !== 'blank' ? ' (blank)' : ''}`;
}

export function bookIdentityMessage(stored: BookIdentity, incoming: BookIdentity): string {
  return (
    `This save would change the book's template from ${describe(stored)} to ${describe(incoming)}, ` +
    'so nothing was saved. Close this tab and open the book again from Drafts.'
  );
}

/** A save refused because it would change the stored book's identity without an explicit change. */
export class BookIdentityError extends Error {
  readonly code = BOOK_IDENTITY_CODE;
  readonly status = 409;
  readonly stored: BookIdentity;
  readonly incoming: BookIdentity;
  constructor(stored: BookIdentity, incoming: BookIdentity) {
    super(bookIdentityMessage(stored, incoming));
    this.name = 'BookIdentityError';
    this.stored = stored;
    this.incoming = incoming;
  }
}

/**
 * Throws BookIdentityError when `incomingCtx` would store `documentNumber` with another identity than
 * `storedCtx`, unless `change` is the signature of the stored identity (an explicit change made from it).
 */
export function assertSameBookIdentity(
  documentNumber: string,
  storedCtx: Ctx | null | undefined,
  incomingCtx: Ctx | null | undefined,
  change?: unknown
): void {
  const stored = bookIdentity(storedCtx, documentNumber);
  const incoming = bookIdentity(incomingCtx, documentNumber);
  const was = identitySignature(stored);
  if (was === identitySignature(incoming)) return;
  if (typeof change === 'string' && change === was) return;
  throw new BookIdentityError(stored, incoming);
}
