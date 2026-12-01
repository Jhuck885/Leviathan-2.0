/**
 * Keep my version: this browser's own unsaved work on the same book (same template identity) that
 * opened aside from the saved book. It goes back into the editor as unsaved edits; nothing here
 * saves it. A copy made under another template identity is never offered this way.
 */
import { localCopyIdentityDiffers } from '@/lib/om-book-identity';
import { applyLocalDraftSidecars } from '@/lib/om-builder-autosave';
import { applyLocalMediaMirror } from '@/lib/om-local-media';
import { localCopyNewerThanServer, type DraftLike } from '@/lib/om-draft-merge';
import { applyDraftToState, type LoadedDraft, type OmBuilderContext } from '@/lib/om-builder-model';
import type { MediaMap } from '@/lib/om-media';

type KeepSetters = Parameters<typeof applyDraftToState>[2];

/**
 * Puts the held copy into the editor over the page's own context: the same paint an open does.
 * The open fills stock tables with fresh ids; where the held copy has no media of its own for a
 * section, the section the page opened with stays, so the next save writes only what the person
 * had changed and not a second set of stock tables.
 */
export function applyHeldCopyToEditor(
  ctx: OmBuilderContext,
  draft: LoadedDraft,
  openedMedia: MediaMap | undefined,
  setters: KeepSetters
): void {
  const own = (draft.mediaMap || {}) as MediaMap;
  applyDraftToState(ctx, draft, {
    ...setters,
    setMediaMap: (v) => {
      const next: MediaMap = { ...v };
      for (const key of Object.keys(next)) {
        if (!(key in own) && openedMedia && key in openedMedia) next[key] = openedMedia[key];
      }
      setters.setMediaMap(next);
    },
  });
}

/** The copy as the builder would have read it from this browser, rebuilt from a held record's bytes. */
export function draftFromHeldCopy(heldBytes: string, documentNumber: string): LoadedDraft | null {
  try {
    const held = JSON.parse(heldBytes) as { keys?: Record<string, string> };
    const keys = held && typeof held === 'object' ? held.keys : null;
    if (!keys || typeof keys !== 'object') return null;
    const doc = documentNumber.trim();
    const read = (key: string): string | null => {
      for (const prefix of Object.keys(keys)) {
        if (key === prefix + doc) return keys[prefix];
      }
      return null;
    };
    const raw = read('mci_om_draft_' + doc);
    let draft: LoadedDraft | null = raw ? (JSON.parse(raw) as LoadedDraft) : null;
    draft = applyLocalDraftSidecars(doc, draft, read);
    if (!draft) return null;
    return { ...draft, mediaMap: applyLocalMediaMirror(doc, draft.mediaMap, read) } as LoadedDraft;
  } catch {
    return null;
  }
}

/**
 * Whether a held copy can be offered as Keep my version: every context in it names this book's own
 * template identity, and it is newer than the saved book. One that names another identity (the
 * Cortex case), or is no newer than the saved book, is download-only.
 */
export function heldCopyOffersKeep(server: DraftLike | null, heldBytes: string | null, documentNumber: string, localShiftMs = 0): boolean {
  if (!server || !heldBytes) return false;
  try {
    const held = JSON.parse(heldBytes) as { keys?: Record<string, string> };
    const keys = held?.keys;
    if (!keys || typeof keys !== 'object') return false;
    const doc = documentNumber.trim();
    const ctxs: unknown[] = [];
    for (const prefix of ['mci_om_draft_', 'mci_om_fields_']) {
      const raw = keys[prefix];
      if (typeof raw !== 'string') continue;
      const parsed = JSON.parse(raw) as { ctx?: unknown };
      if (parsed && typeof parsed === 'object' && parsed.ctx) ctxs.push(parsed.ctx);
    }
    const draft = draftFromHeldCopy(heldBytes, doc);
    if (!draft || !localCopyNewerThanServer(server, draft as DraftLike, localShiftMs)) return false;
    return ctxs.every((c) => !localCopyIdentityDiffers(server.ctx, c as Record<string, unknown>, doc));
  } catch {
    return false;
  }
}
