/**
 * What the builder tells the user about saving, from one place for every builder and book type:
 *
 * - The save-state chip in the document strip (Designer D-P0-1): one fixed-width spot right of the
 *   document number, no layout shift, four everyday states plus syncing and read-only.
 * - The save error card's words per cause (D-P0-2 / audit P1-5): a refused save says why, and Retry
 *   shows only when trying again can work.
 *
 * Editor only. Nothing here prints.
 */
import type { SaveResult } from './om-save-command';
import { FAILED_MESSAGES, MISSING_ON_SERVER_MESSAGE } from './om-save-command';
import { BOOK_DELETED_CODE, BOOK_STALE_CODE, MASTER_READ_ONLY_CODE, MASTER_STALE_CODE } from './book-access';
import { NOT_REGISTERED_CODE, SUPERSEDED_CODE } from './draft-number-guard';
import { HELD_SAVE_MESSAGE } from './om-held-save';

// ---------------------------------------------------------------------------------------------
// Save error card, per cause

export type SaveErrorCause =
  | 'network'
  | 'server'
  | 'timeout'
  | 'busy'
  | 'superseded'
  | 'stale'
  | 'deleted'
  | 'refused'
  | 'held'
  | 'missing'
  | 'not-ready';

export type SaveErrorCopy = {
  cause: SaveErrorCause;
  title: string;
  body: string;
  /** Retry shows only when a second try can work (network, server error, timeout, busy). */
  retry: boolean;
  /** Offer Export working copy: the changes cannot reach the server from this page. */
  exportCopy: boolean;
};

export const SAVE_ERROR_NETWORK_BODY = 'Check your connection, then select Retry. Your changes are still here.';
export const SAVE_ERROR_SERVER_BODY = 'The server had a problem. Your changes are still here and in this browser. Select Retry.';
export const SAVE_ERROR_SUPERSEDED_TITLE = 'This revision was superseded.';
export const SAVE_ERROR_STALE_TITLE = 'This book changed elsewhere.';
export const SAVE_ERROR_KEPT_BODY = "Your changes weren't saved. They're still on this screen and in this browser.";
/** A refusal whose reason already says it was not stored: no second "weren't saved" (N3). */
export const SAVE_ERROR_REFUSED_KEPT_BODY = 'Your changes are still on this screen and in this browser. Export a copy to keep them.';

/** Why a save that did not reach the server failed, and what the error card offers for it. */
export function saveErrorCopy(r: SaveResult): SaveErrorCopy | null {
  switch (r.kind) {
    case 'saved':
    case 'saved-text-only':
    case 'needs-sign-in':
      return null;
    case 'none':
      return { cause: 'not-ready', title: "Couldn't save.", body: "The manual isn't ready yet. Try again.", retry: true, exportCopy: false };
    case 'held':
      return { cause: 'held', title: 'Saved in this browser only.', body: HELD_SAVE_MESSAGE + ' It saves to the server once the server answers.', retry: false, exportCopy: false };
    case 'failed':
      switch (r.reason) {
        case 'missing-on-server':
          return { cause: 'missing', title: 'This manual is no longer on the server.', body: MISSING_ON_SERVER_MESSAGE, retry: false, exportCopy: true };
        case 'timeout':
          return { cause: 'timeout', title: "Couldn't save.", body: FAILED_MESSAGES.timeout, retry: true, exportCopy: false };
        case 'busy':
          return { cause: 'busy', title: "Couldn't save yet.", body: FAILED_MESSAGES.busy, retry: true, exportCopy: false };
        case 'read-only':
          return { cause: 'refused', title: 'This revision is read-only.', body: FAILED_MESSAGES['read-only'], retry: false, exportCopy: false };
        case 'no-context':
          return { cause: 'not-ready', title: "Couldn't save.", body: FAILED_MESSAGES['no-context'], retry: false, exportCopy: false };
        default:
          return { cause: 'server', title: "Couldn't save.", body: FAILED_MESSAGES.error, retry: true, exportCopy: false };
      }
    case 'browser-only': {
      const code = r.code || '';
      if (code === SUPERSEDED_CODE)
        return { cause: 'superseded', title: SAVE_ERROR_SUPERSEDED_TITLE, body: (r.reason ? r.reason + ' ' : '') + SAVE_ERROR_KEPT_BODY, retry: false, exportCopy: true };
      if (code === BOOK_STALE_CODE || code === MASTER_STALE_CODE)
        return { cause: 'stale', title: SAVE_ERROR_STALE_TITLE, body: SAVE_ERROR_KEPT_BODY, retry: false, exportCopy: true };
      if (code === BOOK_DELETED_CODE)
        return { cause: 'deleted', title: 'This book was deleted.', body: SAVE_ERROR_KEPT_BODY, retry: false, exportCopy: true };
      if (code === MASTER_READ_ONLY_CODE || code === NOT_REGISTERED_CODE || r.status === 403 || r.status === 409 || r.status === 400 || r.status === 404)
        return {
          cause: 'refused',
          title: "The server didn't accept this save.",
          body: r.reason ? r.reason + ' ' + SAVE_ERROR_REFUSED_KEPT_BODY : SAVE_ERROR_KEPT_BODY,
          retry: false,
          exportCopy: true,
        };
      if (!r.status) return { cause: 'network', title: "Couldn't save.", body: SAVE_ERROR_NETWORK_BODY, retry: true, exportCopy: false };
      return { cause: 'server', title: "Couldn't save.", body: SAVE_ERROR_SERVER_BODY, retry: true, exportCopy: false };
    }
  }
}

// ---------------------------------------------------------------------------------------------
// Save-state chip

export type SaveChipState = 'saved' | 'saved-text-only' | 'unsaved' | 'saving' | 'syncing' | 'not-saved' | 'read-only' | 'new';

export type SaveChipInput = {
  /** The page has changes the server copy does not (the page's unsaved flag). */
  dirty: boolean;
  /** A server save (Save Draft, AutoSave, the save on open) is running now. */
  saving: boolean;
  /** Changes kept in this browser are being sent on open. */
  syncing?: boolean;
  /** The book opened read-only (a superseded revision). */
  readOnly?: boolean;
  /** The last server save's result, or null when none ran on this page. */
  last: SaveResult | null;
  /** The stored copy's time (ISO), from open or the last save; '' when the server has none. */
  savedAt: string;
  /** A save request waited for another save and gave up (nothing was sent). */
  gaveUp?: boolean;
  /** The last save was one the person asked for (Save draft, Ctrl+S, Check), not AutoSave. */
  lastManual?: boolean;
  /** The last landed save left some pictures in this browser (too large to send). */
  picturesHere?: boolean;
};

export type SaveChipView = {
  state: SaveChipState;
  label: string;
  /** Danger colour: not saved to the server. */
  danger: boolean;
  /** Show the Retry link (the last save failed for a reason a retry can fix). */
  retry: boolean;
  /** Offer Export in Retry's place: a retry cannot work and the changes cannot reach the server. */
  exportCopy?: boolean;
  /** Longer words for the tooltip / screen readers. */
  title: string;
  /**
   * Worth announcing to a screen reader (N5): entering Not saved or Read-only, and Saved after a
   * save the person asked for. Saving… and AutoSave's Saved stay quiet.
   */
  announce: boolean;
};

export const CHIP_UNSAVED = 'Unsaved changes';
export const CHIP_SAVING = 'Saving\u2026';
export const CHIP_SYNCING = 'Syncing changes kept in this browser\u2026';
export const CHIP_NOT_SAVED = 'Not saved: kept in this browser';
export const CHIP_NEWER_ELSEWHERE = 'Not saved: newer copy elsewhere';
export const CHIP_REFUSED = 'Not saved: server refused';
export const CHIP_SUPERSEDED = 'Not saved: revision superseded';
export const CHIP_DELETED = 'Not saved: book deleted';
export const CHIP_MISSING = 'Not saved: not on the server';
export const CHIP_GAVE_UP = 'Not saved: another save was running';
export const CHIP_TEXT_ONLY = 'Saved \u00b7 text only';
export const CHIP_READ_ONLY = 'Read-only';
export const CHIP_NOT_SAVED_YET = 'Not saved yet';

/** "9:41 PM" in the user's own clock and locale ('' for no or a bad stamp). */
export function formatSavedTime(iso: string, locale?: string, timeZone?: string): string {
  const t = Date.parse(iso || '');
  if (!Number.isFinite(t)) return '';
  try {
    return new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: '2-digit', ...(timeZone ? { timeZone } : {}) }).format(new Date(t));
  } catch {
    return '';
  }
}

const clearsDirtyKind = (r: SaveResult) => r.kind === 'saved' || r.kind === 'saved-text-only';

const failedLast = (r: SaveResult | null) =>
  !!r && r.kind !== 'saved' && r.kind !== 'saved-text-only' && r.kind !== 'needs-sign-in' && r.kind !== 'none' && !(r.kind === 'failed' && (r.reason === 'busy' || r.reason === 'no-context'));

/** The chip's words for a save that did not land, by cause: Retry's slot names what can be done. */
function notSavedLabel(cause: SaveErrorCause | undefined, retry: boolean): string {
  if (cause === 'stale') return CHIP_NEWER_ELSEWHERE;
  if (retry) return CHIP_NOT_SAVED;
  switch (cause) {
    case 'superseded':
      return CHIP_SUPERSEDED;
    case 'deleted':
      return CHIP_DELETED;
    case 'missing':
      return CHIP_MISSING;
    case 'refused':
      return CHIP_REFUSED;
    default:
      return CHIP_NOT_SAVED;
  }
}

/** The chip for this moment. Truthful first: a failed save stays red until a save lands. */
export function saveChipView(input: SaveChipInput, fmt: (iso: string) => string = (iso) => formatSavedTime(iso)): SaveChipView {
  const time = fmt(input.savedAt);
  const savedLabel = time ? `Saved \u00b7 ${time}` : 'Saved';
  const quiet = { announce: false } as const;
  if (input.readOnly) {
    return { state: 'read-only', label: CHIP_READ_ONLY, danger: false, retry: false, title: 'This revision is read-only. Nothing on this page saves.', announce: true };
  }
  if (input.syncing) return { state: 'syncing', label: CHIP_SYNCING, danger: false, retry: false, title: CHIP_SYNCING, ...quiet };
  if (input.saving) return { state: 'saving', label: CHIP_SAVING, danger: false, retry: false, title: CHIP_SAVING, ...quiet };
  if (input.gaveUp) {
    return {
      state: 'not-saved',
      label: CHIP_GAVE_UP,
      danger: true,
      retry: true,
      title: 'Saved in this browser only. Another save was still running, so this one was not sent. Select Retry.',
      announce: true,
    };
  }
  const last = input.last;
  // A failed save stays red until a save lands, whatever the page's unsaved flag says (the server
  // doesn't have what this page last tried to send).
  if (failedLast(last)) {
    const copy = saveErrorCopy(last as SaveResult);
    const retry = !!copy?.retry;
    return {
      state: 'not-saved',
      label: notSavedLabel(copy?.cause, retry),
      danger: true,
      retry,
      exportCopy: !retry && !!copy?.exportCopy,
      title: copy ? `${copy.title} ${copy.body}` : CHIP_NOT_SAVED,
      announce: true,
    };
  }
  if (input.dirty) return { state: 'unsaved', label: CHIP_UNSAVED, danger: false, retry: false, title: 'Changes not saved to the server yet. Ctrl+S or Save draft saves them.', ...quiet };
  const announceSaved = !!last && !!input.lastManual;
  if (last?.kind === 'saved-text-only' || (input.picturesHere && last && clearsDirtyKind(last))) {
    return {
      state: 'saved-text-only',
      label: CHIP_TEXT_ONLY,
      danger: false,
      retry: false,
      title: `Text saved${time ? ' at ' + time : ''}. Pictures were too large for one upload and stayed in this browser.`,
      announce: announceSaved,
    };
  }
  if (!input.savedAt && !last) return { state: 'new', label: CHIP_NOT_SAVED_YET, danger: false, retry: false, title: 'This book has no saved copy on the server yet.', ...quiet };
  return { state: 'saved', label: savedLabel, danger: false, retry: false, title: time ? `Saved to the server at ${time}.` : 'Saved to the server.', announce: announceSaved };
}

// ---------------------------------------------------------------------------------------------
// Superseded revision, known at open

/** What GET /api/drafts/[number] says about a superseded revision (absent when it is not one). */
export type SupersededInfo = {
  /** The revision that is Current now ('' when unknown). */
  currentRevision: string;
  /** Its document number, to open it ('' when unknown). */
  currentNumber: string;
};

export function readSupersededInfo(raw: unknown): SupersededInfo | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const currentRevision = typeof o.currentRevision === 'string' ? o.currentRevision.trim() : '';
  const currentNumber = typeof o.currentNumber === 'string' ? o.currentNumber.trim() : '';
  return { currentRevision, currentNumber };
}

/** "REV 0.1 is superseded by REV 0.2." (either revision may be unknown). */
export function supersededBarText(thisRevision: string, info: SupersededInfo): string {
  const me = thisRevision ? `REV ${thisRevision}` : 'This revision';
  return info.currentRevision ? `${me} is superseded by REV ${info.currentRevision}.` : `${me} is superseded.`;
}
