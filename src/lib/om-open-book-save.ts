/**
 * Ask the open O&M Builder (if any) to save its book to the server: the one save command.
 *
 * The builder answers 'mci-om-save-draft-now' by calling event.preventDefault() to claim the
 * request, then detail.done(result) when its save finishes. When nothing claims the event,
 * as on the dashboard, there is no open book to save and the caller goes straight to the server.
 */
import { toSaveResult, type SaveResult } from './om-save-command';

export const OPEN_BOOK_SAVE_EVENT = 'mci-om-save-draft-now';

/** 'saved': the builder saved; 'failed': it could not; 'none': no builder is open. */
export type OpenBookSave = 'saved' | 'failed' | 'none';

export const OPEN_BOOK_SAVE_FAILED_MESSAGE =
  'The open book could not be saved to the server, so nothing was changed. Click Save Draft, then try again.';
/** Held (AutoSave paused for the server): Save Draft is held too, so it cannot be the next step. */
export const OPEN_BOOK_SAVE_HELD_MESSAGE =
  'The server has not answered for the open book, so nothing was changed. Your work is saved in this browser. Try again once AutoSave resumes.';

/** Why Rename, Revise or a number change stopped after the open book's save ('' when it did not stop). */
export function openBookSaveError(r: SaveResult): string {
  if (toOpenBookSave(r) !== 'failed') return '';
  return r.kind === 'held' ? OPEN_BOOK_SAVE_HELD_MESSAGE : OPEN_BOOK_SAVE_FAILED_MESSAGE;
}

const BACKSTOP_MS = 15000;

/**
 * The named result of the open builder's save (see SaveResult); 15 s backstop for every caller.
 * `manual`: the user asked for this save (Save Draft, Ctrl/Cmd+S, Retry), so the builder shows the
 * save overlay; every other caller leaves it off.
 */
export function requestSave(opts: { target?: EventTarget; timeoutMs?: number; manual?: boolean } = {}): Promise<SaveResult> {
  const target = opts.target ?? (typeof window === 'undefined' ? null : window);
  if (!target) return Promise.resolve({ kind: 'none' });
  return new Promise((resolve) => {
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const settle = (r: SaveResult) => {
      if (settled) return;
      settled = true;
      if (timer !== undefined) clearTimeout(timer);
      resolve(r);
    };
    const event = new CustomEvent(OPEN_BOOK_SAVE_EVENT, {
      cancelable: true,
      detail: { done: (r: SaveResult | boolean) => settle(toSaveResult(r)), manual: !!opts.manual },
    });
    const claimed = !target.dispatchEvent(event);
    if (!claimed) {
      settle({ kind: 'none' });
      return;
    }
    // Backstop only for a builder that claimed the request and never reported back.
    if (!settled) timer = setTimeout(() => settle({ kind: 'failed', reason: 'timeout' }), opts.timeoutMs ?? BACKSTOP_MS);
  });
}

/** Rename, Revise and the number dialogs only need saved / not saved / nothing open. */
export function toOpenBookSave(r: SaveResult): OpenBookSave {
  if (r.kind === 'none') return 'none';
  return r.kind === 'saved' || r.kind === 'saved-text-only' ? 'saved' : 'failed';
}

export function requestOpenBookSave(opts: { target?: EventTarget; timeoutMs?: number } = {}): Promise<OpenBookSave> {
  return requestSave(opts).then(toOpenBookSave);
}

/**
 * Run fn once isBusy() is false, checking every intervalMs up to tries times; call giveUp if the
 * other work is still running after that. Used so a save request that arrives while another save
 * is in flight waits for it instead of failing at once.
 */
export function whenIdle(
  isBusy: () => boolean,
  fn: () => void,
  giveUp: () => void,
  opts: { tries?: number; intervalMs?: number } = {}
): () => void {
  const tries = opts.tries ?? 20;
  const intervalMs = opts.intervalMs ?? 500;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let cancelled = false;
  const run = (n: number) => {
    timer = undefined;
    if (cancelled) return;
    if (!isBusy()) {
      fn();
      return;
    }
    if (n >= tries) {
      giveUp();
      return;
    }
    timer = setTimeout(() => run(n + 1), intervalMs);
  };
  run(0);
  // Cancel a wait that has not run yet; neither fn nor giveUp is called afterwards.
  return () => {
    cancelled = true;
    if (timer !== undefined) clearTimeout(timer);
  };
}

/**
 * The builder's answer to OPEN_BOOK_SAVE_EVENT: claim the request, wait for a save already in
 * flight (up to 10 s, inside the caller's 15 s backstop), then save. dispose() on unmount stops
 * waits that have not saved yet and reports them as not saved right away.
 */
export function createSaveNowResponder(
  isBusy: () => boolean,
  save: (req: { manual: boolean }) => Promise<SaveResult | boolean>,
  /** The wait for the other save ran out: keep the work in this browser. */
  onGaveUp?: () => void
) {
  const pending = new Set<() => void>();
  const onSaveNow = (event: Event) => {
    event.preventDefault(); // tells the caller an open book is answering this save request
    const detail = (event as CustomEvent<{ done?: (r: SaveResult | boolean) => void; manual?: boolean }>).detail;
    const done = detail?.done;
    const manual = !!detail?.manual;
    let cancel = () => {};
    const finish = (r: SaveResult) => {
      pending.delete(abort);
      done?.(r);
    };
    const abort = () => {
      cancel();
      finish({ kind: 'failed', reason: 'no-context' });
    };
    pending.add(abort);
    cancel = whenIdle(
      isBusy,
      () => {
        pending.delete(abort);
        void save({ manual }).then(
          (r) => done?.(r),
          () => done?.({ kind: 'failed', reason: 'error' })
        );
      },
      () => {
        onGaveUp?.();
        finish({ kind: 'failed', reason: 'busy' });
      }
    );
  };
  const dispose = () => {
    for (const abort of [...pending]) abort();
  };
  return { onSaveNow, dispose };
}

/**
 * Another tab may have the same book open in the builder. That tab does not hear this tab's save
 * request, so a rename from here would be followed by that tab saving its stale copy back under
 * the old number. Builders answer a probe on this channel when they hold the asked-for number.
 */
export const OPEN_BOOK_CHANNEL = 'mci-om-open-books';
export const OPEN_IN_OTHER_TAB_MESSAGE =
  'This manual may be open in another tab. Save and close it there first, then try again.';
export const MAYBE_OPEN_IN_OTHER_TAB_CONFIRM = 'This manual may be open in another tab. Continue anyway?';
/** Long enough for a busy or just-woken builder tab to answer. */
const PROBE_MS = 1000;

/** Same document number, ignoring case, surrounding whitespace and the kind of dash. Inner spaces count. */
export function sameDocNumber(a: unknown, b: unknown): boolean {
  const norm = (s: unknown) =>
    String(s ?? '')
      .trim()
      .toUpperCase()
      .replace(/[\u2010-\u2015\u2212]/g, '-');
  const x = norm(a);
  return !!x && x === norm(b);
}

type Probe = { type: 'probe'; id: string; doc: string };
type ProbeReply = { type: 'open'; id: string };

function channel(): BroadcastChannel | null {
  try {
    return typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(OPEN_BOOK_CHANNEL);
  } catch {
    return null;
  }
}

/** For the builder: answer probes for the book it has open. Returns a cleanup function. */
export function answerOpenBookProbes(currentDoc: () => string | null | undefined): () => void {
  const ch = channel();
  if (!ch) return () => {};
  ch.onmessage = (e: MessageEvent<Probe>) => {
    const m = e.data;
    if (m && m.type === 'probe' && sameDocNumber(currentDoc(), m.doc)) {
      ch.postMessage({ type: 'open', id: m.id } satisfies ProbeReply);
    }
  };
  return () => ch.close();
}

/**
 * 'open': a builder in another tab answered that it has this book open.
 * 'maybe': no tab answered, but the builder context this browser last stored is this book and
 *   another tab (or an unknown one) opened it. A tab
 *   that is frozen, discarded or busy cannot answer, so the caller should ask before going on.
 * 'no': no answer and the stored context is another book (or none).
 * Without BroadcastChannel there is no probe, so only the stored context decides ('maybe' or 'no').
 */
export type OpenBookProbe = 'open' | 'maybe' | 'no';

// Per-tab id (sessionStorage is per tab) and the tab whose builder last opened a book. Kept in its
// own key because the builder rewrites mci_om_context from its state. Not cleared on unmount, so a
// tab that was discarded with the book open still counts as another tab.
const TAB_ID_KEY = 'mci_om_tab_id';
const OPENED_BY_KEY = 'mci_om_opened_by';

export function thisTabId(): string {
  try {
    let id = sessionStorage.getItem(TAB_ID_KEY);
    if (!id) {
      id = Math.random().toString(36).slice(2) + Date.now().toString(36);
      sessionStorage.setItem(TAB_ID_KEY, id);
    }
    return id;
  } catch {
    return '';
  }
}

/** For the builder: record that this tab opened the book. */
export function markBookOpenedHere(doc: string): void {
  try {
    localStorage.setItem(OPENED_BY_KEY, JSON.stringify({ documentNumber: doc, openedBy: thisTabId() }));
  } catch {
    // storage unavailable: the dashboard falls back to asking
  }
}

function openedByThisTab(doc: string): boolean {
  try {
    const rec = JSON.parse(localStorage.getItem(OPENED_BY_KEY) || '{}') as { documentNumber?: unknown; openedBy?: unknown };
    const tab = thisTabId();
    return !!tab && rec.openedBy === tab && sameDocNumber(rec.documentNumber, doc);
  } catch {
    return false;
  }
}

function storedContextIs(doc: string): boolean {
  try {
    const raw = localStorage.getItem('mci_om_context');
    const ctx = raw ? (JSON.parse(raw) as { documentNumber?: unknown }) : {};
    return sameDocNumber(ctx.documentNumber, doc);
  } catch {
    return false;
  }
}

export function probeOpenBook(doc: string, opts: { timeoutMs?: number } = {}): Promise<OpenBookProbe> {
  // The stored context only suggests another tab when this tab was not the one that opened the book.
  const unanswered = (): OpenBookProbe => (storedContextIs(doc) && !openedByThisTab(doc) ? 'maybe' : 'no');
  const ch = channel();
  if (!ch) return Promise.resolve(unanswered());
  const id = Math.random().toString(36).slice(2) + Date.now().toString(36);
  return new Promise((resolve) => {
    let settled = false;
    const finish = (open: boolean) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      ch.close();
      resolve(open ? 'open' : unanswered());
    };
    ch.onmessage = (e: MessageEvent<ProbeReply>) => {
      if (e.data && e.data.type === 'open' && e.data.id === id) finish(true);
    };
    const timer = setTimeout(() => finish(false), opts.timeoutMs ?? PROBE_MS);
    ch.postMessage({ type: 'probe', id, doc } satisfies Probe);
  });
}
