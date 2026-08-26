export function isBlankOmSession(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (localStorage.getItem('mci_om_blank_mode') === '1') return true;
    const ctx = JSON.parse(localStorage.getItem('mci_om_context') || '{}');
    return ctx.blankDocument === true;
  } catch {
    return false;
  }
}

export function setBlankOmSession(on: boolean) {
  if (typeof window === 'undefined') return;
  try {
    if (on) localStorage.setItem('mci_om_blank_mode', '1');
    else localStorage.removeItem('mci_om_blank_mode');
  } catch {
    /* ignore */
  }
}
