

function contextDocumentNumber(): string {
  if (typeof window === 'undefined') return '';
  try {
    const raw = localStorage.getItem('mci_om_context');
    if (!raw) return '';
    const ctx = JSON.parse(raw);
    return String(ctx.documentNumber || ctx.num || '').trim();
  } catch {
    return '';
  }
}

export function bootDocumentNumberFromWindow(): string {
  if (typeof window === 'undefined') return '';
  try {
    const urlDoc = new URLSearchParams(window.location.search).get('doc');
    if (urlDoc && urlDoc.trim()) return urlDoc.trim();
  } catch {
    
  }
  const fromCtx = contextDocumentNumber();
  if (fromCtx) {
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('doc', fromCtx);
      window.history.replaceState({}, '', url.toString());
    } catch {
      
    }
    return fromCtx;
  }
  return '';
}

export function omBuilderHref(documentNumber: string): string {
  return '/om-builder?doc=' + encodeURIComponent(documentNumber);
}
