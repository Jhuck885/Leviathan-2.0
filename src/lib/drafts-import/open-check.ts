/**
 * After apply: open each imported book the way Lev2 does, read-only. Loads it through the server load
 * path (draft-cabinet loadBook, what GET /api/drafts/[documentNumber] returns) and builds the print
 * HTML the builder's Preview/Generate PDF uses. Never saves. Refuses every guarded row (protected
 * ids and numbers, the WET master, the 0562 book, templates) before loading anything.
 */
import { lev2GuardReason, PROTECTED_562_RE, PROTECTED_DRAFT_IDS, PROTECTED_DRAFT_NUMBERS, type DraftPlan } from './plan';
import { bookKey } from './check';
import { looseNumberKey } from '@/lib/loose-number';

export type LoadedBook = {
  ctx: Record<string, unknown>;
  fields: unknown;
  customSections: unknown;
  mediaMap: unknown;
  cover: unknown;
  revisionRows: unknown;
  sectionOverrides?: unknown;
  createdAt?: unknown;
  documentNumber?: unknown;
} | null;

export interface OpenCheckDeps {
  loadBook(documentNumber: string): Promise<LoadedBook>;
  /** Print HTML for a loaded book (the builder's buildPreviewHTML). */
  render(book: NonNullable<LoadedBook>): string;
}

export interface OpenCheckResult {
  id: string;
  documentNumber: string;
  ok: boolean;
  htmlBytes: number;
  problem: string | null;
}

/** True for anything the open check must never load. */
export function openCheckRefuses(documentNumber: string, id = ''): string | null {
  if (PROTECTED_DRAFT_IDS.includes(id)) return 'protected-id';
  if (PROTECTED_DRAFT_NUMBERS.some((n) => looseNumberKey(n) === looseNumberKey(documentNumber) || bookKey(n) === bookKey(documentNumber))) return 'protected-number';
  if (PROTECTED_562_RE.test(documentNumber)) return 'protected-0562-book';
  if (lev2GuardReason({ id, documentNumber, status: '', updatedAt: '', fingerprint: '' })) return 'guarded';
  return null;
}

export async function openCheck(plan: DraftPlan, deps: OpenCheckDeps): Promise<OpenCheckResult[]> {
  const guardIds = new Set(plan.lev2Guard.map((g) => g.id));
  const out: OpenCheckResult[] = [];
  for (const item of plan.items.filter((i) => i.disposition === 'INSERT')) {
    const base = { id: item.id, documentNumber: item.documentNumber };
    const refused = guardIds.has(item.id) ? 'guarded' : item.template ? 'template' : openCheckRefuses(item.documentNumber, item.id);
    if (refused) {
      out.push({ ...base, ok: false, htmlBytes: 0, problem: `refused (${refused})` });
      continue;
    }
    try {
      const book = await deps.loadBook(item.documentNumber);
      if (!book) {
        out.push({ ...base, ok: false, htmlBytes: 0, problem: 'not found by the Lev2 load path' });
        continue;
      }
      if (book.documentNumber !== item.documentNumber) {
        out.push({ ...base, ok: false, htmlBytes: 0, problem: 'load path returned another book' });
        continue;
      }
      const html = deps.render(book);
      const bytes = Buffer.byteLength(html, 'utf8');
      out.push({ ...base, ok: bytes > 0, htmlBytes: bytes, problem: bytes > 0 ? null : 'print HTML is empty' });
    } catch (e) {
      out.push({ ...base, ok: false, htmlBytes: 0, problem: `error: ${(e as Error).message.split('\n')[0]}` });
    }
  }
  return out;
}
