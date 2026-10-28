import { bookRole } from './om-book-role';

type BookLike = {
  documentNumber?: unknown;
  manualStatus?: unknown;
  role?: unknown;
  ctx?: unknown;
} | null | undefined;

/**
 * Same gate OmBuilder.postDraftToServer uses before any /api/drafts POST.
 * Silent autosave must never publish a Master; explicit Save Draft still may.
 */
export function skipSilentMasterServerSave(
  silent: boolean,
  documentNumber: unknown,
  ctx: BookLike
): boolean {
  return !!(silent && bookRole(documentNumber, ctx) === 'master');
}
