/** Cross-component leave-save bridge (OmBuilder ↔ page shell). */

export function registerOmSave(fn: () => Promise<boolean>) {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent('om-builder-register-save', { detail: fn }));
}

export function markOmDirty() {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new Event('om-builder-dirty'));
}

export function markOmClean() {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new Event('om-builder-clean'));
}

export function requestOmNavigate(href: string) {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent('om-builder-request-nav', { detail: href }));
}
