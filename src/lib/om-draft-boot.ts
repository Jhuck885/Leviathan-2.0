/** Boot key for O&M Builder. URL wins so iPhone Safari can open drafts without localStorage. */

export function bootDocumentNumberFromWindow(): string {
  if (typeof window === 'undefined') return '';
  try {
    const urlDoc = new URLSearchParams(window.location.search).get('doc');
    if (urlDoc && urlDoc.trim()) return urlDoc.trim();
  } catch {
    /* ignore */
  }
  try {
    const flag = localStorage.getItem('mci_om_load_from_server');
    if (flag && flag.trim()) return flag.trim();
    const raw = localStorage.getItem('mci_om_context');
    if (!raw) return '';
    const parsed = JSON.parse(raw) as { documentNumber?: string; num?: string };
    return String(parsed.documentNumber || parsed.num || '').trim();
  } catch {
    return '';
  }
}

export function omBuilderHref(documentNumber: string): string {
  return '/om-builder?doc=' + encodeURIComponent(documentNumber);
}
