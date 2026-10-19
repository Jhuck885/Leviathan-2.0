/**
 * While AutoSave is paused because the server has not confirmed the open manual (timeout, 5xx,
 * 401), saves the builder asks for by itself (after a PDF upload, or the save left pending at
 * sign-in) stay in this browser. A slow 404 must not have them bring a deleted book back. A Save
 * Draft click is the user's choice and is not held.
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
