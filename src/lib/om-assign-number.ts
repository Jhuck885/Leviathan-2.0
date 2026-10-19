import { parseDocumentNumber } from '@/domain/document-number';
import { BOOK_EXISTS_CODE, BOOK_EXISTS_MESSAGE } from './draft-number-guard';
import { isPlaceholderDocNumber } from './om-unnumbered';

export const ASSIGN_INVALID_MESSAGE = 'Enter a full MCI document number, ending in its REV segment.';
export const ASSIGN_FLUSH_MESSAGE =
  'Save Draft did not reach the server, so no number was assigned. Save Draft, then Assign number again.';

export type AssignResult = { ok: true; ctx: Record<string, unknown> } | { ok: false; error: string };

/**
 * Give an unnumbered manual its document number. The open book is flushed to the server first
 * (Save Draft); if that fails nothing is renamed. Numbering reuses POST /api/drafts/rename, which
 * refuses a number that already has a saved book (409 BOOK_EXISTS) or is not an MCI number (400).
 * No register entry is created.
 */
export async function assignDocumentNumber(opts: {
  from: string;
  to: string;
  patch: Record<string, unknown>;
  flush: () => Promise<boolean>;
  fetchImpl?: typeof fetch;
}): Promise<AssignResult> {
  const to = opts.to.trim();
  if (!isPlaceholderDocNumber(opts.from)) return { ok: false, error: 'This book already has a number.' };
  if (!parseDocumentNumber(to) || isPlaceholderDocNumber(to)) return { ok: false, error: ASSIGN_INVALID_MESSAGE };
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
  if (res.status === 409 && data.code === BOOK_EXISTS_CODE) return { ok: false, error: BOOK_EXISTS_MESSAGE };
  if (!res.ok) return { ok: false, error: data.error || `Could not assign the number (${res.status})` };
  return { ok: true, ctx: data.ctx || {} };
}
