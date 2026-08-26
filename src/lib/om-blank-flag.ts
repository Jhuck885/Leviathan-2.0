/** Blank mode is opt-in per click. It must not poison other manuals. */

export function isBlankOmSession(): boolean {
  return false;
}

export function setBlankOmSession(on: boolean) {
  if (typeof window === 'undefined') return;
  try {
    if (on) localStorage.setItem('mci_om_blank_mode', '1');
    else {
      localStorage.removeItem('mci_om_blank_mode');
      const raw = localStorage.getItem('mci_om_context');
      if (raw) {
        const ctx = JSON.parse(raw);
        delete ctx.blankDocument;
        localStorage.setItem('mci_om_context', JSON.stringify(ctx));
      }
    }
  } catch {
    /* ignore */
  }
}
