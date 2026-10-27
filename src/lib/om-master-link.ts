/**
 * Working ↔ Master link, stored only in ctx on both OmManualDraft rows. No schema, no table.
 *
 * Working.ctx.workingOf = master key (canonical).
 * Master.ctx.masterOf / masterName / masterDivision / publishedAt (back-pointer + picker meta).
 *
 * Link-touching writes take pg_advisory_xact_lock(hashtext('lev2-master:'||masterKey)) then
 * FOR UPDATE on the rows they touch. One Working per Master.
 */
import { isPlaceholderDocNumber } from './om-unnumbered';

export const WORKING_OF_KEY = 'workingOf';
export const MASTER_OF_KEY = 'masterOf';
export const MASTER_NAME_KEY = 'masterName';
export const MASTER_DIVISION_KEY = 'masterDivision';
export const PUBLISHED_AT_KEY = 'publishedAt';

/** Ctx keys that form the link (and picker identity). Never set by a plain Save Draft. */
export const LINK_CTX_KEYS = [
  WORKING_OF_KEY,
  MASTER_OF_KEY,
  MASTER_NAME_KEY,
  MASTER_DIVISION_KEY,
  PUBLISHED_AT_KEY,
] as const;

export type MasterDivision = 'PS' | 'TRT' | 'CP' | 'FB' | 'ENG';
export const MASTER_DIVISIONS: readonly MasterDivision[] = ['PS', 'TRT', 'CP', 'FB', 'ENG'];

export type LinkState =
  | { kind: 'linked'; masterKey: string; workingKey: string }
  | { kind: 'unlinked'; reason: 'master-missing' | 'no-link' }
  | { kind: 'duplicate'; masterKey: string; canonicalWorkingKey: string }
  | { kind: 'master-no-working'; masterKey: string }
  | { kind: 'legacy-master'; masterKey: string };

export type BookRowLike = {
  documentNumber: string;
  updatedAt?: string | Date;
  createdAt?: string | Date;
  ctx?: unknown;
};

function asCtx(raw: unknown): Record<string, unknown> {
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
}

export function ctxOfBook(book: BookRowLike | null | undefined): Record<string, unknown> {
  return asCtx(book?.ctx);
}

export function workingOf(ctx: Record<string, unknown> | null | undefined): string {
  const v = String(ctx?.[WORKING_OF_KEY] ?? '').trim();
  return isPlaceholderDocNumber(v) ? v : '';
}

export function masterOf(ctx: Record<string, unknown> | null | undefined): string {
  const v = String(ctx?.[MASTER_OF_KEY] ?? '').trim();
  return isPlaceholderDocNumber(v) ? v : '';
}

export function masterNameOf(ctx: Record<string, unknown> | null | undefined): string {
  return String(ctx?.[MASTER_NAME_KEY] ?? '').trim();
}

export function masterDivisionOf(ctx: Record<string, unknown> | null | undefined): MasterDivision | '' {
  const v = String(ctx?.[MASTER_DIVISION_KEY] ?? '').trim().toUpperCase();
  return (MASTER_DIVISIONS as readonly string[]).includes(v) ? (v as MasterDivision) : '';
}

export function publishedAtOf(ctx: Record<string, unknown> | null | undefined): string {
  const v = String(ctx?.[PUBLISHED_AT_KEY] ?? '').trim();
  return Number.isFinite(Date.parse(v)) ? v : '';
}

export function isMasterStatus(ctx: Record<string, unknown> | null | undefined): boolean {
  return ctx?.manualStatus === 'Master';
}

/** Drop every link key (and the label) from a ctx copied into a new book. */
export function withoutLinkCtx<T extends Record<string, unknown>>(ctx: T): T {
  const out = { ...ctx };
  for (const k of LINK_CTX_KEYS) delete out[k];
  delete out.manualStatus;
  delete out.masterNumber;
  return out;
}

/** Keep stored link keys; ignore whatever the client sent for them. */
export function preserveLinkCtx(
  incoming: Record<string, unknown>,
  stored: Record<string, unknown> | null | undefined
): Record<string, unknown> {
  const out = { ...incoming };
  for (const k of LINK_CTX_KEYS) {
    if (stored && k in stored) out[k] = stored[k];
    else delete out[k];
  }
  return out;
}

/**
 * Link valid ⇔ Working.workingOf = M, M exists with manualStatus Master, and M.masterOf is
 * absent or equals this Working.
 */
export function linkValid(working: BookRowLike, master: BookRowLike | null | undefined): boolean {
  if (!master) return false;
  const wCtx = ctxOfBook(working);
  const mCtx = ctxOfBook(master);
  if (!isMasterStatus(mCtx)) return false;
  if (workingOf(wCtx) !== master.documentNumber) return false;
  const back = masterOf(mCtx);
  return !back || back === working.documentNumber;
}

/**
 * Resolve how a Working relates to its Master. `mastersByKey` / `workingsClaiming` are looked up
 * by documentNumber; pass every candidate the caller has under the lock.
 */
export function resolveWorkingLink(
  working: BookRowLike,
  master: BookRowLike | null | undefined,
  siblingsClaimingMaster: BookRowLike[] = []
): LinkState {
  const masterKey = workingOf(ctxOfBook(working));
  if (!masterKey) return { kind: 'unlinked', reason: 'no-link' };
  if (!master || master.documentNumber !== masterKey || !isMasterStatus(ctxOfBook(master))) {
    return { kind: 'unlinked', reason: 'master-missing' };
  }
  const back = masterOf(ctxOfBook(master));
  const claimants = siblingsClaimingMaster.filter((w) => workingOf(ctxOfBook(w)) === masterKey);
  const all = claimants.some((w) => w.documentNumber === working.documentNumber)
    ? claimants
    : [...claimants, working];
  if (all.length > 1) {
    let winner: BookRowLike | undefined;
    if (back) winner = all.find((w) => w.documentNumber === back);
    if (!winner) {
      winner = [...all].sort(
        (a, b) => Date.parse(String(a.createdAt || 0)) - Date.parse(String(b.createdAt || 0))
      )[0];
    }
    if (winner && winner.documentNumber !== working.documentNumber) {
      return { kind: 'duplicate', masterKey, canonicalWorkingKey: winner.documentNumber };
    }
  }
  if (back && back !== working.documentNumber) {
    return { kind: 'duplicate', masterKey, canonicalWorkingKey: back };
  }
  return { kind: 'linked', masterKey, workingKey: working.documentNumber };
}

/** Resolve a Master's Working side (or legacy / no Working). */
export function resolveMasterLink(
  master: BookRowLike,
  working: BookRowLike | null | undefined
): LinkState {
  const masterKey = master.documentNumber;
  if (!isMasterStatus(ctxOfBook(master))) {
    return { kind: 'unlinked', reason: 'no-link' };
  }
  const back = masterOf(ctxOfBook(master));
  if (working && workingOf(ctxOfBook(working)) === masterKey) {
    const state = resolveWorkingLink(working, master, [working]);
    if (state.kind === 'linked' || state.kind === 'duplicate') return state;
  }
  if (!back && !working) {
    // No masterOf and no Working pointing here: legacy Master (or Working deleted).
    return publishedAtOf(ctxOfBook(master))
      ? { kind: 'master-no-working', masterKey }
      : { kind: 'legacy-master', masterKey };
  }
  if (back && (!working || working.documentNumber !== back || workingOf(ctxOfBook(working)) !== masterKey)) {
    return { kind: 'master-no-working', masterKey };
  }
  return { kind: 'master-no-working', masterKey };
}

/** True when a republish would overwrite direct Master edits (or a legacy Master with none dated). */
export function masterHasDirectEdits(master: BookRowLike): boolean {
  const published = publishedAtOf(ctxOfBook(master));
  if (!published) return true;
  const updated = Date.parse(String(master.updatedAt || ''));
  const pub = Date.parse(published);
  if (!Number.isFinite(updated) || !Number.isFinite(pub)) return true;
  return updated > pub + 1; // 1 ms slack for equal write
}

export const PUBLISH_SAVE_FIRST_MESSAGE = 'Save Draft first';
export const PUBLISH_SAVE_FIRST_CODE = 'PUBLISH_SAVE_FIRST';
export const MASTER_HAS_WORKING_MESSAGE = 'This Master already has a Working copy';
export const MASTER_HAS_WORKING_CODE = 'MASTER_HAS_WORKING';
export const MASTER_STALE_MESSAGE =
  'The Master changed since you opened it. Reload the page, then make your edits again.';
export const MASTER_STALE_CODE = 'MASTER_STALE';
export const WORKING_DUPLICATE_MESSAGE = 'Another Working is linked to this Master.';
export const WORKING_DUPLICATE_CODE = 'WORKING_DUPLICATE';
export const PUBLISH_NAME_REQUIRED_MESSAGE = 'Name and division are required for the first publish.';
export const PUBLISH_NAME_REQUIRED_CODE = 'PUBLISH_NAME_REQUIRED';

export class MasterLinkError extends Error {
  constructor(
    public readonly status: 400 | 403 | 404 | 409 | 503,
    public readonly code: string,
    message: string,
    public readonly extra: Record<string, unknown> = {}
  ) {
    super(message);
    this.name = 'MasterLinkError';
  }
}

/** Advisory lock key prefix; hashtext is applied in SQL. */
export function masterLockLabel(masterKey: string): string {
  return `lev2-master:${masterKey}`;
}
