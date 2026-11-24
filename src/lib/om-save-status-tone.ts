/**
 * Colour of the save status in the editor strip's upper-right corner (spec rev1 addendum): green
 * (success #1B7A43) for 2 s after a save the server confirmed, manual or AutoSave, then a 300 ms
 * fade back to its normal colour; red (danger #C41230) after a failed save, until the next save that
 * lands. Colour is never the only signal: success texts say saved ("Draft saved…", "AutoSaved"), a
 * failed save starts with "Couldn't save." and stays until the next save. Reduced motion: no fade.
 */
import type { SaveResult } from './om-save-command';

export const SAVE_TONE_OK_MS = 2000;
export const SAVE_FAILED_STATUS = "Couldn't save.";

export type SaveTone = 'ok' | 'error' | null;

/** What a finished save does to the tone: 'ok' on a server save, 'error' on a failed one, null leaves it. */
export function saveToneFor(r: SaveResult): SaveTone {
  switch (r.kind) {
    case 'saved':
    case 'saved-text-only':
      return 'ok';
    case 'browser-only':
      return 'error';
    case 'failed':
      // Another save still running, or no book open yet: nothing was tried.
      return r.reason === 'busy' || r.reason === 'no-context' || r.reason === 'read-only' ? null : 'error';
    default:
      return null;
  }
}

type Timers = {
  set: (fn: () => void, ms: number) => unknown;
  clear: (id: unknown) => void;
};
const realTimers: Timers = {
  set: (fn, ms) => setTimeout(fn, ms),
  clear: (id) => clearTimeout(id as ReturnType<typeof setTimeout>),
};

export function createSaveToneController(opts: { onChange: (tone: SaveTone) => void; timers?: Timers }) {
  const t = opts.timers ?? realTimers;
  let tone: SaveTone = null;
  let fade: unknown = null;
  const emit = (next: SaveTone) => {
    if (next === tone) return;
    tone = next;
    opts.onChange(tone);
  };
  const clearFade = () => {
    if (fade !== null) t.clear(fade);
    fade = null;
  };
  return {
    get tone() {
      return tone;
    },
    /**
     * A save is starting: green belongs to the save the server confirmed, so it ends here (the status
     * text is cleared at the start of a save; green must not sit on an empty or older line). Red stays
     * until a save lands.
     */
    begin() {
      if (tone !== 'ok') return;
      clearFade();
      emit(null);
    },
    /** Report a finished save (manual or AutoSave). */
    report(r: SaveResult) {
      const next = saveToneFor(r);
      if (next === null) return;
      clearFade();
      if (next === 'ok') {
        emit('ok');
        fade = t.set(() => {
          fade = null;
          emit(null);
        }, SAVE_TONE_OK_MS);
      } else emit('error');
    },
    dispose() {
      clearFade();
    },
  };
}
