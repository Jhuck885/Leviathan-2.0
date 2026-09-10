/** Blank mode is opt-in per click. It must not poison other manuals. */

export function isBlankOmSession(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (localStorage.getItem('mci_om_blank_mode') === '1') return true;
    const raw = localStorage.getItem('mci_om_context');
    if (!raw) return false;
    const ctx = JSON.parse(raw) as {
      blankDocument?: boolean;
      wetTemplateId?: string;
      psTemplateId?: string;
    };
    return !(
      !ctx.blankDocument &&
      ctx.wetTemplateId !== 'blank' &&
      ctx.psTemplateId !== 'blank'
    ) && !!(ctx.blankDocument || ctx.wetTemplateId === 'blank' || ctx.psTemplateId === 'blank');
  } catch {
    return false;
  }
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
        if (ctx.wetTemplateId === 'blank') delete ctx.wetTemplateId;
        if (ctx.psTemplateId === 'blank') delete ctx.psTemplateId;
        localStorage.setItem('mci_om_context', JSON.stringify(ctx));
      }
    }
  } catch {
    /* ignore */
  }
}
