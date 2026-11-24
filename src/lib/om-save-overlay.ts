/**
 * The save overlay's timing (Designer spec rev1, save-overlay/spec-rev1.md). Only a save the user
 * asked for (Save Draft, Ctrl/Cmd+S, Retry) runs it; AutoSave and the other saves never do.
 *
 * - Nothing shows for the first 300 ms. A save that succeeds by then shows nothing at all.
 * - Once shown, "Saving…" stays up at least 600 ms.
 * - After 10 s still saving, the subline says "Still saving. Keep this page open."
 * - Saved holds 800 ms, then the overlay fades out (150 ms; none with reduced motion).
 * - Error stays until Retry or Close.
 */
import type { SaveResult } from './om-save-command';
import { EMPTY_SAVE_MESSAGE } from './book-body-content';

export const SAVE_OVERLAY_SHOW_DELAY_MS = 300;
export const SAVE_OVERLAY_MIN_SHOWN_MS = 600;
export const SAVE_OVERLAY_STILL_SAVING_MS = 10_000;
export const SAVE_OVERLAY_SAVED_HOLD_MS = 800;
export const SAVE_OVERLAY_FADE_MS = 150;

export const SAVING_LABEL = 'Saving\u2026';
export const STILL_SAVING_SUBLINE = 'Still saving. Keep this page open.';
export const SAVED_LABEL = 'Saved';
export const SAVE_ERROR_LABEL = "Couldn't save.";
export const SAVE_ERROR_SUBLINE = 'Check your connection, then select Retry. Your changes are still here.';

export type SaveOverlayPhase = 'hidden' | 'saving' | 'saved' | 'closing' | 'error';
/** subline: the error card's own words when the general one would be wrong (a refused empty save). */
export type SaveOverlayView = { phase: SaveOverlayPhase; stillSaving: boolean; subline?: string };
export const HIDDEN_VIEW: SaveOverlayView = { phase: 'hidden', stillSaving: false };

/** What the overlay does with the save command's result. */
export type SaveOverlayOutcome = 'saved' | 'error' | 'quiet';

/**
 * Saved only when the server confirmed the save. Anything kept only in this browser, held, refused,
 * timed out or failed (a 409 or a network error included) is an error. A save that ended in sign-in
 * is already leaving the page, and no open builder means nothing was saved here: the overlay closes.
 */
export function saveOverlayOutcome(r: SaveResult): SaveOverlayOutcome {
  switch (r.kind) {
    case 'saved':
    case 'saved-text-only':
      return 'saved';
    case 'needs-sign-in':
    case 'none':
      return 'quiet';
    default:
      return 'error';
  }
}

/** The error card's subline for a save the server or editor refused on purpose; undefined keeps the general one. */
export function saveOverlaySubline(r: SaveResult): string | undefined {
  return r.kind === 'failed' && r.reason === 'empty-over-content' ? EMPTY_SAVE_MESSAGE : undefined;
}

type Timers = {
  set: (fn: () => void, ms: number) => unknown;
  clear: (t: unknown) => void;
  now: () => number;
};

const realTimers: Timers = {
  set: (fn, ms) => setTimeout(fn, ms),
  clear: (t) => clearTimeout(t as ReturnType<typeof setTimeout>),
  now: () => Date.now(),
};

export function createSaveOverlayController(opts: {
  onChange: (view: SaveOverlayView) => void;
  reducedMotion?: () => boolean;
  timers?: Timers;
}) {
  const t = opts.timers ?? realTimers;
  let view: SaveOverlayView = HIDDEN_VIEW;
  let shownAt = 0;
  let attempt = 0;
  let pending = new Set<unknown>();

  const emit = (next: SaveOverlayView) => {
    view = next;
    opts.onChange(view);
  };
  const later = (fn: () => void, ms: number) => {
    const h = t.set(() => {
      pending.delete(h);
      fn();
    }, ms);
    pending.add(h);
  };
  const clearTimers = () => {
    for (const h of pending) t.clear(h);
    pending = new Set();
  };

  return {
    get view() {
      return view;
    },
    /** A manual save started. From the error card (Retry) "Saving…" shows at once. */
    start() {
      clearTimers();
      const id = ++attempt;
      if (view.phase === 'error' || view.phase === 'saving') {
        shownAt = t.now();
        emit({ phase: 'saving', stillSaving: false });
      } else {
        emit(HIDDEN_VIEW);
        later(() => {
          if (id !== attempt) return;
          shownAt = t.now();
          emit({ phase: 'saving', stillSaving: false });
        }, SAVE_OVERLAY_SHOW_DELAY_MS);
      }
      later(() => {
        if (id === attempt && view.phase === 'saving') emit({ phase: 'saving', stillSaving: true });
      }, SAVE_OVERLAY_STILL_SAVING_MS);
      return id;
    },
    /** The save started by start() ended. */
    finish(outcome: SaveOverlayOutcome, id: number = attempt, subline?: string) {
      if (id !== attempt) return;
      clearTimers();
      if (outcome === 'quiet') {
        emit(HIDDEN_VIEW);
        return;
      }
      const errorView: SaveOverlayView = subline ? { phase: 'error', stillSaving: false, subline } : { phase: 'error', stillSaving: false };
      const shown = view.phase === 'saving';
      if (!shown) {
        // Under 300 ms: success shows nothing at all; a failure still needs the user.
        emit(outcome === 'error' ? errorView : HIDDEN_VIEW);
        return;
      }
      const wait = Math.max(0, shownAt + SAVE_OVERLAY_MIN_SHOWN_MS - t.now());
      const settle = () => {
        if (id !== attempt) return;
        if (outcome === 'error') {
          emit(errorView);
          return;
        }
        emit({ phase: 'saved', stillSaving: false });
        later(() => {
          if (id !== attempt) return;
          const fade = opts.reducedMotion?.() ? 0 : SAVE_OVERLAY_FADE_MS;
          if (!fade) {
            emit(HIDDEN_VIEW);
            return;
          }
          emit({ phase: 'closing', stillSaving: false });
          later(() => {
            if (id === attempt) emit(HIDDEN_VIEW);
          }, fade);
        }, SAVE_OVERLAY_SAVED_HOLD_MS);
      };
      if (wait) later(settle, wait);
      else settle();
    },
    /** Close on the error card: back to the editor, changes kept. */
    close() {
      attempt += 1;
      clearTimers();
      emit(HIDDEN_VIEW);
    },
    dispose() {
      attempt += 1;
      clearTimers();
    },
  };
}

/**
 * The controller as a small external store, so only the overlay re-renders when its view changes
 * (not the whole builder) and each change is drawn at once, keeping the 300/600/800 ms timings true
 * on screen.
 */
export function createSaveOverlayStore(opts: Omit<Parameters<typeof createSaveOverlayController>[0], 'onChange'> = {}) {
  const listeners = new Set<() => void>();
  const controller = createSaveOverlayController({ ...opts, onChange: () => listeners.forEach((l) => l()) });
  return {
    controller,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    getView: () => controller.view,
  };
}
export type SaveOverlayStore = ReturnType<typeof createSaveOverlayStore>;
