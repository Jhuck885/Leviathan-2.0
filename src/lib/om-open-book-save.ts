/**
 * Ask the open O&M Builder (if any) to save its book to the server before a number change.
 *
 * The builder answers 'mci-om-save-draft-now' by calling event.preventDefault() to claim the
 * request, then detail.done(ok) when its Save Draft finishes. When nothing claims the event,
 * as on the dashboard, there is no open book to save and the caller goes straight to the server.
 */
export const OPEN_BOOK_SAVE_EVENT = 'mci-om-save-draft-now';

/** 'saved': the builder saved; 'failed': it could not; 'none': no builder is open. */
export type OpenBookSave = 'saved' | 'failed' | 'none';

export const OPEN_BOOK_SAVE_FAILED_MESSAGE =
  'The open book could not be saved to the server, so nothing was changed. Click Save Draft, then try again.';

const BACKSTOP_MS = 15000;

export function requestOpenBookSave(opts: { target?: EventTarget; timeoutMs?: number } = {}): Promise<OpenBookSave> {
  const target = opts.target ?? (typeof window === 'undefined' ? null : window);
  if (!target) return Promise.resolve('none');
  return new Promise((resolve) => {
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const settle = (r: OpenBookSave) => {
      if (settled) return;
      settled = true;
      if (timer !== undefined) clearTimeout(timer);
      resolve(r);
    };
    const event = new CustomEvent(OPEN_BOOK_SAVE_EVENT, {
      cancelable: true,
      detail: { done: (ok: boolean) => settle(ok ? 'saved' : 'failed') },
    });
    const claimed = !target.dispatchEvent(event);
    if (!claimed) {
      settle('none');
      return;
    }
    // Backstop only for a builder that claimed the request and never reported back.
    if (!settled) timer = setTimeout(() => settle('failed'), opts.timeoutMs ?? BACKSTOP_MS);
  });
}
