/** Boot key for O&M Builder. URL is the only source of truth. */

export function bootDocumentNumberFromWindow(): string {
  if (typeof window === 'undefined') return '';
  try {
    const urlDoc = new URLSearchParams(window.location.search).get('doc');
    if (urlDoc && urlDoc.trim()) return urlDoc.trim();
  } catch {
    /* ignore */
  }
  return '';
}

export function omBuilderHref(documentNumber: string): string {
  return '/om-builder?doc=' + encodeURIComponent(documentNumber);
}
