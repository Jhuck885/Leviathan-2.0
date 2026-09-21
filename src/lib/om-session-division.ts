/** Division for the open Carta book. Do not trust a single field. */

export function sessionProjectType(): string {
  if (typeof window === 'undefined') return '';
  const fromNum = (n: string) => {
    const m = String(n || '')
      .toUpperCase()
      .match(/MCI[-\u2013\u2014]([A-Z]+)/);
    return m ? m[1] : '';
  };
  try {
    const ctx = JSON.parse(localStorage.getItem('mci_om_context') || '{}') as {
      projectType?: string;
      documentNumber?: string;
      num?: string;
      psTemplateId?: string;
    };
    const t = String(ctx.projectType || '').toUpperCase();
    if (t === 'PS' || t === 'TRT' || t === 'CP' || t === 'FB') return t;
    const fromDoc = fromNum(String(ctx.documentNumber || ctx.num || ''));
    if (fromDoc) return fromDoc;
    if (String(ctx.psTemplateId || '') === 'cp-vms-omm') return 'CP';
  } catch {
    /* ignore */
  }
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k || !k.startsWith('mci_om_draft_')) continue;
      const d = JSON.parse(localStorage.getItem(k) || '{}') as {
        ctx?: { projectType?: string; documentNumber?: string };
        documentNumber?: string;
      };
      const t = String(d.ctx?.projectType || '').toUpperCase();
      if (t === 'PS' || t === 'TRT' || t === 'CP' || t === 'FB') return t;
      const fromDoc = fromNum(String(d.documentNumber || d.ctx?.documentNumber || k.slice(13)));
      if (fromDoc) return fromDoc;
    }
  } catch {
    /* ignore */
  }
  return '';
}

export function sessionSkipsPsPacks(): boolean {
  const t = sessionProjectType();
  return t === 'CP' || t === 'FB';
}
