/**
 * "Reload book" after a refused empty save: open the stored (server) copy of this book.
 *
 * The page showed no book text, so this browser's copy has none either. On a normal reload the
 * newer browser copy wins (and leaving the page writes one), which would put the empty page back
 * over the saved text. Reload book marks this tab; the next open of the same book drops a browser
 * copy with none of the user's text (empty, or only template starter text) and takes the server copy. A browser copy that has content is kept:
 * dropping it could lose real work.
 */
import { hasNoUserText } from './book-starter-content';

type KV = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

const flagKey = (doc: string) => 'mci_om_reload_stored_' + doc;
/** This browser's copy of a book: the draft and the field / added-section sidecars it is rebuilt from. */
const localCopyKeys = (doc: string) => ['mci_om_draft_' + doc, 'mci_om_fields_' + doc, 'mci_om_customs_' + doc];

/** Mark this tab: its next open of `doc` takes the stored copy over an empty browser copy. */
export function requestStoredReload(doc: string, session: KV): void {
  if (doc) session.setItem(flagKey(doc), '1');
}

/**
 * On open: if Reload book asked for the stored copy, an empty browser copy is removed and not used.
 * Returns the browser copy to use (null when it was dropped). The mark is used once.
 */
export function takeStoredReload<T>(doc: string, localDraft: T | null, session: KV, local: KV): T | null {
  if (!doc || session.getItem(flagKey(doc)) !== '1') return localDraft;
  session.removeItem(flagKey(doc));
  if (localDraft && !hasNoUserText(localDraft as never)) return localDraft;
  for (const k of localCopyKeys(doc)) local.removeItem(k);
  return null;
}
