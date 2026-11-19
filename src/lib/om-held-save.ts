/**
 * While AutoSave is paused because the server has not confirmed the open manual (timeout, 5xx,
 * 401), every save stays in this browser: the ones the builder asks for by itself (after a PDF
 * upload, or the save left pending at sign-in), the 'Save figure' click (same event as a PDF
 * upload) and the save command (Save Draft, Ctrl+S, Leave, Save & Close, Copy). A slow 404 must
 * not have them bring a deleted book back. A held save-command save stays owed to the server and
 * runs once the hold clears (a 200 reload or a release), like the save left pending at sign-in.
 */
export const HELD_SAVE_MESSAGE = 'Saved in this browser; AutoSave paused.';

export type DraftSaveRequestDeps = {
  isHeld: () => boolean;
  isBusy: () => boolean;
  save: () => void;
  /** Keep the change in this browser and tell the user the server save waits. */
  onHeld: () => void;
  onGaveUp: () => void;
  later: (fn: () => void, ms: number) => void;
};

/** Answers the builder's 'mci-om-save-draft' event (sent after a PDF upload). */
export function createDraftSaveRequestHandler(deps: DraftSaveRequestDeps): () => void {
  return () => {
    const run = (tries: number) => {
      if (deps.isHeld()) {
        deps.onHeld();
        return;
      }
      if (deps.isBusy()) {
        if (tries < 20) {
          deps.later(() => run(tries + 1), 500);
          return;
        }
        deps.onGaveUp();
        return;
      }
      deps.save();
    };
    run(0);
  };
}

/** What the builder does with the server's answer while AutoSave is paused (asked every 15 s). */
export type HoldPollOutcome = 'reload' | 'missing' | 'release' | 'keep';

/**
 * 200: load the server copy. 404 for a book this browser knows was on the server (or one opened by
 * link): it was renamed or deleted, so it is shown as missing. Any other 404: a new book not saved
 * yet, so AutoSave resumes. Anything else: stay paused.
 */
export function holdPollOutcome(status: number, knownOnServer: boolean): HoldPollOutcome {
  if (status === 200) return 'reload';
  if (status === 404) return knownOnServer ? 'missing' : 'release';
  return 'keep';
}

/**
 * The hold lifted (200) after this tab kept a save here, but the server copy was saved later
 * (another tab or computer). Reloading would load that copy and silently drop the changes on this
 * screen, so the tab stays as it is and says so.
 */
export const NEWER_ELSEWHERE_MESSAGE = "Your changes here haven't reached the server. They're still on this screen.";

/**
 * What showed the newer-copy notice. 'save-command': a save the person or the opening page ran
 * (Save Draft, Ctrl+S, Leave/rename saves, the sync or owed save on open). 'autosave': the AutoSave
 * timer or the leaving-page save. 'hold-lift': the server came back while this tab held a save.
 */
export type NewerNoticeTrigger = 'save-command' | 'autosave' | 'hold-lift';

/** Only a refused save the person (or the opening page) ran takes focus; the others are announced (role=alert) and leave the caret where it is. */
export function newerNoticeTakesFocus(trigger: NewerNoticeTrigger): boolean {
  return trigger === 'save-command';
}

/** Title of the newer-copy notice (both cases). */
export const NEWER_COPY_TITLE = 'A newer version was saved in another tab or computer.';
/** The status line after a save refused for that reason (one line; the notice says the rest). */
export const STALE_SAVE_STATUS = 'Not saved: newer copy elsewhere';

/** A save the server refused because another tab or computer saved the book after this page loaded it. */
export const STALE_SAVE_MESSAGE = "Your changes weren't saved over it. They're still on this screen.";

/**
 * One server reply's clock: its Date header (server time, whole seconds) and when this browser sent
 * the request and got the reply (this browser's clock). The server's updatedAt is server time and
 * this browser's own times are not, so a browser clock that is minutes off is corrected with it.
 */
export type ServerClock = { serverDate: string | null | undefined; sentAt: number; receivedAt: number };

/**
 * The smallest the server-minus-browser clock difference can be (ms), or null without a usable Date
 * header. The header is cut to the second and the reply was made between sending and receiving, so
 * the true difference is at or above this.
 */
export function serverClockOffsetLow(clock: ServerClock | null | undefined): number | null {
  if (!clock) return null;
  const d = Date.parse(String(clock.serverDate || ''));
  return Number.isFinite(d) ? d - clock.receivedAt : null;
}

/**
 * Server-minus-browser difference to apply when the load compares this browser's copy with the
 * server copy: 0 unless the browser clock is clearly off (more than the header's second plus the
 * round trip), so clocks that agree pick the newer copy exactly as before.
 */
export function loadClockShift(clock: ServerClock | null | undefined): number {
  const low = serverClockOffsetLow(clock);
  if (low === null || !clock) return 0;
  const rtt = Math.max(0, clock.receivedAt - clock.sentAt);
  const mid = low + 500 + rtt / 2;
  return Math.abs(mid) > 2000 + rtt ? Math.round(mid) : 0;
}

/** Near the boundary the hold lift warns rather than reloads: a reload can drop work, a warning cannot. */
export const HOLD_LIFT_LEAN_MS = 1000;

/**
 * What a 200 from the hold poll does. `heldSince`: when this tab first kept a save in this browser
 * during the hold (0: none, this browser's clock). `serverSavedAt`: the server copy's
 * updatedAt/savedAt (server time). `clock`: the poll reply's clock, which moves `heldSince` into
 * server time (at its earliest possible value, so the check leans to warning). Without a Date header
 * the two are compared as they are, still leaning to warning by HOLD_LIFT_LEAN_MS.
 */
export function holdLiftAction(
  heldSince: number,
  serverSavedAt: unknown,
  clock?: ServerClock | null
): 'reload' | 'warn' {
  if (!heldSince) return 'reload';
  const at = Date.parse(String(serverSavedAt || ''));
  if (!Number.isFinite(at)) return 'reload';
  const heldSinceServer = heldSince + (serverClockOffsetLow(clock) ?? 0);
  return at > heldSinceServer - HOLD_LIFT_LEAN_MS ? 'warn' : 'reload';
}

/**
 * Once the open book is known to be missing, no server save runs for it. The save command (Save
 * Draft, Ctrl+S, Leave, Save & Close, Copy, the save before Rename or Revise, the owed save after
 * sign-in or a hold) checks it in runSaveCommand before the hold; AutoSave, the save after a PDF
 * upload and the AutoSave toggle post directly, and postDraft checks it first.
 */
export function serverSaveBlocked(missingDoc: string): boolean {
  return !!missingDoc;
}

/**
 * The open book was found missing on the server mid-session (hold poll): keep the work in this
 * browser first, even with AutoSave off, then show "Manual not found", which says it is kept here.
 */
export function markMissingOnServer(
  documentNumber: string,
  deps: { persistLocal: (force: boolean) => void; markMissing: (documentNumber: string) => void }
): void {
  deps.persistLocal(true);
  deps.markMissing(documentNumber);
}

/** The save left pending at sign-in: nothing to do, wait while paused, or save now. */
export function pendingSignInSave(opts: {
  pending: string;
  documentNumber: string;
  held: boolean;
}): 'none' | 'hold' | 'save' {
  if (!opts.pending || opts.pending !== opts.documentNumber) return 'none';
  return opts.held ? 'hold' : 'save';
}
