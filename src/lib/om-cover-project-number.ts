
const SEP = /[\u2013\u2014-]/;

function tokens(documentNumber: string): string[] {
  return String(documentNumber || '')
    .split(SEP)
    .map((p) => p.trim())
    .filter(Boolean);
}

function asDocType(raw: string | undefined): string {
  const t = String(raw || '')
    .toUpperCase()
    .trim();
  if (/^[A-Z]{2,8}$/.test(t) && t !== 'MCI' && !/^REV/i.test(t)) return t;
  return '';
}


export function coverDocTypeCode(
  documentNumber?: string | null,
  explicitDocType?: string | null
): string {
  const parts = tokens(documentNumber || '');
  for (let i = parts.length - 1; i >= 1; i--) {
    if (/^REV/i.test(parts[i])) {
      const prev = asDocType(parts[i - 1]);
      if (prev) return prev;
    }
  }
  const fromCtx = asDocType(explicitDocType || '');
  if (fromCtx) return fromCtx;
  const hit = String(documentNumber || '')
    .toUpperCase()
    .match(/(?:-|\u2013|\u2014)(OMM|MNT|WSP|SOP)(?:-|\u2013|\u2014|$)/);
  if (hit) return hit[1];
  return 'OMM';
}
