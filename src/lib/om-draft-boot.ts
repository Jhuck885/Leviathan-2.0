/** Boot key for O&M Builder. Only an explicit open (?doc= or load flag) counts. */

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
  } catch {
    /* ignore */
  }
  return '';
}

export function omBuilderHref(documentNumber: string): string {
  return '/om-builder?doc=' + encodeURIComponent(documentNumber);
}
