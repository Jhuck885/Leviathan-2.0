import { BOOK_EXISTS_CODE, BOOK_EXISTS_MESSAGE } from './draft-number-guard';
import { isPlaceholderDocNumber } from './om-unnumbered';
import { ASSIGN_INVALID_MESSAGE, checkNumberTarget } from './om-number-target';

export { ASSIGN_INVALID_MESSAGE };
export const ASSIGN_FLUSH_MESSAGE =
  'Save Draft did not reach the server, so no number was assigned. Save Draft, then Assign number again.';

/** numberField: the typed number itself is the problem (shown on the Document number field). */
export type AssignResult =
  | { ok: true; ctx: Record<string, unknown> }
  | { ok: false; error: string; suggestion?: string; numberField?: true };

/**
 * Give an unnumbered manual its document number. The open book is flushed to the server first
 * (Save Draft); if that fails nothing is renamed. Numbering reuses POST /api/drafts/rename, which
 * refuses a number that already has a saved book (409 BOOK_EXISTS) or is not an MCI number (400).
 * A number not on the register yet gets its Current register row with the move (409 when the
 * document already has a Current number).
 */
export async function assignDocumentNumber(opts: {
  from: string;
  to: string;
  patch: Record<string, unknown>;
  flush: () => Promise<boolean>;
  fetchImpl?: typeof fetch;
  /** The manual's division code (manualDivision); the number must be for this division. */
  division?: string | null;
  /** The manual's doc type; picks the code a missing-type suggestion inserts (OMM otherwise). */
  docType?: string | null;
}): Promise<AssignResult> {
  const to = opts.to.trim();
  if (!isPlaceholderDocNumber(opts.from)) return { ok: false, error: 'This book already has a number.' };
  // Same key is not an assignment; otherwise the shared rename-route check decides.
  if (to === opts.from.trim()) return { ok: false, error: ASSIGN_INVALID_MESSAGE, numberField: true };
  const check = checkNumberTarget(opts.from, to, { division: opts.division, docType: opts.docType });
  if (!check.ok) return { ...check, numberField: true };
  let flushed = false;
  try {
    flushed = await opts.flush();
  } catch {
    flushed = false;
  }
  if (!flushed) return { ok: false, error: ASSIGN_FLUSH_MESSAGE };
  const doFetch = opts.fetchImpl || fetch;
  let res: Response;
  try {
    res = await doFetch('/api/drafts/rename', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: opts.from, to, ctx: opts.patch }),
    });
  } catch {
    return { ok: false, error: 'Could not reach the server.' };
  }
  const data = (await res.json().catch(() => ({}))) as { error?: string; code?: string; ctx?: Record<string, unknown> };
  if (res.status === 409 && data.code === BOOK_EXISTS_CODE) return { ok: false, error: BOOK_EXISTS_MESSAGE, numberField: true };
  if (!res.ok) return { ok: false, error: data.error || `Could not assign the number (${res.status})` };
  return { ok: true, ctx: data.ctx || {} };
}
