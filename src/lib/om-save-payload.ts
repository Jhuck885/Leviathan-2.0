/**
 * What a save writes for a book the server already has. The stored book is the authority:
 * a browser copy is never applied on its own, and open-time filling (stock fields, default
 * overrides, a rewritten context) is not written back. An explicit edit on this page still
 * wins, overlaid on the stored payload.
 */
import { applyDraftToState, normalizeContext, type LoadedDraft } from '@/lib/om-builder-model';
import { localCopyIdentityDiffers, withIdentityOf, IDENTITY_KEYS } from '@/lib/om-book-identity';
import {
  persistableDraftsEqual,
  type PersistableDraftSlice,
} from '@/lib/om-persist-baseline';
import { OPENED_FROM_MANUAL, LAUNCHED_HERE } from '@/lib/om-open-context';
import { localCopyNewerThanServer, type DraftLike } from '@/lib/om-draft-merge';

export type SavedBookPayload = {
  ctx: Record<string, unknown>;
  fields: Record<string, string>;
  customSections: Record<string, unknown> | Record<number, unknown>;
  sectionOverrides: Record<string, unknown>;
  mediaMap: Record<string, unknown>;
  cover?: unknown;
  revisionRows?: unknown;
};

export type OpenedSaveSlice = PersistableDraftSlice & { ctx?: Record<string, unknown> };

function stableJson(value: unknown): string {
  return JSON.stringify(value, (_k, v) => {
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      return Object.fromEntries(
        Object.entries(v as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      );
    }
    return v;
  });
}

function clone<T>(value: T): T {
  return value == null ? value : (JSON.parse(JSON.stringify(value)) as T);
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

const EPHEMERAL_CTX = new Set([OPENED_FROM_MANUAL, LAUNCHED_HERE]);

function stripEphemeral(ctx: Record<string, unknown>): Record<string, unknown> {
  const next = { ...ctx };
  for (const k of EPHEMERAL_CTX) delete next[k];
  return next;
}

/** Overlay only keys the user actually changed between the opened (display) snapshot and now. */
export function overlayChanged(
  stored: Record<string, unknown>,
  opened: Record<string, unknown>,
  current: Record<string, unknown>
): Record<string, unknown> {
  const out = { ...clone(asRecord(stored)) };
  const keys = new Set([...Object.keys(asRecord(stored)), ...Object.keys(asRecord(opened)), ...Object.keys(asRecord(current))]);
  for (const k of keys) {
    const hasCurrent = Object.prototype.hasOwnProperty.call(asRecord(current), k);
    const hasOpened = Object.prototype.hasOwnProperty.call(asRecord(opened), k);
    const currV = hasCurrent ? current[k] : undefined;
    const openV = hasOpened ? opened[k] : undefined;
    if (hasCurrent === hasOpened && stableJson(currV) === stableJson(openV)) continue;
    if (hasCurrent) out[k] = clone(currV);
    else delete out[k];
  }
  return out;
}

function slicesEqual(a: OpenedSaveSlice, b: OpenedSaveSlice): boolean {
  if (!persistableDraftsEqual(a, b)) return false;
  if (a.ctx || b.ctx) return stableJson(stripEphemeral(asRecord(a.ctx))) === stableJson(stripEphemeral(asRecord(b.ctx)));
  return true;
}

export function payloadEquals(a: SavedBookPayload, b: SavedBookPayload): boolean {
  return (
    stableJson(stripEphemeral(asRecord(a.ctx))) === stableJson(stripEphemeral(asRecord(b.ctx))) &&
    stableJson(a.fields || {}) === stableJson(b.fields || {}) &&
    stableJson(a.customSections || {}) === stableJson(b.customSections || {}) &&
    stableJson(a.sectionOverrides || {}) === stableJson(b.sectionOverrides || {}) &&
    stableJson(a.mediaMap || {}) === stableJson(b.mediaMap || {})
  );
}

/**
 * The body a save should send. No user edits: the stored payload, unchanged. Edits: those
 * keys overlaid on the stored book. Identity stays the stored identity unless this page's
 * context identity itself changed (an explicit Blank Doc / change the user made).
 */
export function reconcileSavePayload(opts: {
  stored: SavedBookPayload;
  opened: OpenedSaveSlice;
  current: OpenedSaveSlice;
  identityChange?: boolean;
}): SavedBookPayload {
  if (!opts.identityChange && slicesEqual(opts.opened, opts.current)) {
    return {
      ctx: stripEphemeral(clone(asRecord(opts.stored.ctx))),
      fields: clone(opts.stored.fields || {}),
      customSections: clone(asRecord(opts.stored.customSections)),
      sectionOverrides: clone(asRecord(opts.stored.sectionOverrides)),
      mediaMap: clone(asRecord(opts.stored.mediaMap)),
      cover: clone(opts.stored.cover),
      revisionRows: clone(opts.stored.revisionRows),
    };
  }
  const fields = overlayChanged(opts.stored.fields || {}, asRecord(opts.opened.fields), asRecord(opts.current.fields)) as Record<
    string,
    string
  >;
  const customSections = overlayChanged(
    asRecord(opts.stored.customSections),
    asRecord(opts.opened.customSections),
    asRecord(opts.current.customSections)
  );
  const sectionOverrides = overlayChanged(
    asRecord(opts.stored.sectionOverrides),
    asRecord(opts.opened.sectionOverrides),
    asRecord(opts.current.sectionOverrides)
  );
  const mediaMap = overlayChanged(asRecord(opts.stored.mediaMap), asRecord(opts.opened.mediaMap), asRecord(opts.current.mediaMap));
  const cover =
    stableJson(opts.opened.cover) === stableJson(opts.current.cover) ? clone(opts.stored.cover) : clone(opts.current.cover);
  const revisionRows =
    stableJson(opts.opened.revisionRows || []) === stableJson(opts.current.revisionRows || [])
      ? clone(opts.stored.revisionRows)
      : clone(opts.current.revisionRows);
  let ctx = overlayChanged(stripEphemeral(asRecord(opts.stored.ctx)), stripEphemeral(asRecord(opts.opened.ctx)), stripEphemeral(asRecord(opts.current.ctx)));
  if (!opts.identityChange) {
    const openedId = opts.opened.ctxPersist || {};
    const currentId = opts.current.ctxPersist || {};
    const idChanged = IDENTITY_KEYS.some((k) => String(openedId[k] ?? '') !== String(currentId[k] ?? ''));
    if (!idChanged) ctx = withIdentityOf(ctx, opts.stored.ctx);
  }
  ctx = { ...ctx, sectionOverrides };
  return { ctx, fields, customSections, sectionOverrides, mediaMap, cover, revisionRows };
}

export function storedPayloadFromDraft(draft: {
  ctx?: unknown;
  fields?: Record<string, string>;
  customSections?: unknown;
  sectionOverrides?: unknown;
  mediaMap?: unknown;
  cover?: unknown;
  revisionRows?: unknown;
}): SavedBookPayload {
  const ctx = asRecord(draft.ctx);
  const overrides = draft.sectionOverrides != null ? asRecord(draft.sectionOverrides) : asRecord(ctx.sectionOverrides);
  return {
    ctx: stripEphemeral(clone(ctx)),
    fields: clone(draft.fields || {}),
    customSections: clone(asRecord(draft.customSections)),
    sectionOverrides: clone(overrides),
    mediaMap: clone(asRecord(draft.mediaMap)),
    cover: clone(draft.cover),
    revisionRows: clone(draft.revisionRows),
  };
}

const noopSetters = {
  setFields: () => undefined,
  setMediaMap: () => undefined,
  setCustomSections: () => undefined,
  setCover: () => undefined,
  setRevisionRows: () => undefined,
  setCtx: () => undefined,
  setSectionOverrides: () => undefined,
};

export function persistableSliceOf(ctx: Record<string, unknown>, draft: LoadedDraft | null): OpenedSaveSlice {
  const parsed = (normalizeContext(ctx) || ctx) as Parameters<typeof applyDraftToState>[0];
  const slice = applyDraftToState(parsed, draft, noopSetters);
  return { ...slice, ctx: parsed as unknown as Record<string, unknown> };
}

/**
 * True when applying this browser's copy would change the stored book (another identity, or
 * body fields that are not just open-time filling). Those copies are set aside, never applied.
 */
export function localCopyWouldChangeBook(server: DraftLike, local: DraftLike, documentNumber: string): boolean {
  if (localCopyIdentityDiffers(server.ctx, local.ctx, documentNumber)) return true;
  const stored = storedPayloadFromDraft(server);
  const serverCtx = (server.ctx && typeof server.ctx === 'object' ? server.ctx : {}) as Record<string, unknown>;
  const opened = persistableSliceOf(serverCtx, server as LoadedDraft);
  const current = persistableSliceOf(serverCtx, local as LoadedDraft);
  const next = reconcileSavePayload({ stored, opened, current });
  return !payloadEquals(stored, next);
}

/**
 * What opening does with this browser's copy of a book the server has. In every case the saved
 * book is what opens, and nothing is applied or saved.
 * - 'open-saved': nothing to put aside (no copy, or applying it would change nothing).
 * - 'other-template': another template identity. Set aside, download only.
 * - 'newer-same-template': newer unsaved work on this book. Set aside and offered back as Keep my version.
 * - 'older-same-template': a copy no newer than the saved book that still differs from it. Set aside,
 *   download only (the saved book already has later work, so putting this back could overwrite it).
 */
export type LocalCopyDecision = 'open-saved' | 'other-template' | 'newer-same-template' | 'older-same-template';

export function decideLocalCopy(server: DraftLike, local: DraftLike, documentNumber: string, localShiftMs = 0): LocalCopyDecision {
  if (!localCopyWouldChangeBook(server, local, documentNumber)) return 'open-saved';
  if (localCopyIdentityDiffers(server.ctx, local.ctx, documentNumber)) return 'other-template';
  return localCopyNewerThanServer(server, local, localShiftMs) ? 'newer-same-template' : 'older-same-template';
}
