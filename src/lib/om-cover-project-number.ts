import { isPlaceholderDocNumber } from './om-unnumbered';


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

export function coverProjectNumberLine(ctx: {
  projectType: string;
  projectNumber: string;
  documentNumber: string;
  docType?: string;
}): string {
  // An unnumbered manual prints no number line.
  if (isPlaceholderDocNumber(ctx.documentNumber)) return '';
  const doc = (ctx.documentNumber || '').trim();
  if (/^PCN[-–—]/i.test(doc)) return doc;
  const parts = tokens(doc);

  // FloBoy station form: FP-CTX-<doc#>-OMM-REV… → cover line FP-CTX-<doc#>-OMM (no REV).
  if (parts.length >= 3 && /^FP$/i.test(parts[0])) {
    const station = parts[1];
    const num = parts[2];
    const kind = coverDocTypeCode(doc, ctx.docType);
    if (station && num && !/^REV/i.test(num)) {
      return `FP-${station}-${num}-${kind}`;
    }
  }

  let type = '';
  let num = '';
  if (parts.length >= 3 && /^MCI$/i.test(parts[0])) {
    type = parts[1].replace(/^MCI$/i, '').trim() || parts[1];
    num = parts[2];
    if (/^MCI$/i.test(num)) num = '';
  }

  if (!type || !num) {
    type = (ctx.projectType || '').trim().replace(/^MCI[\u2013\u2014-]*/i, '');
    num = (ctx.projectNumber || '')
      .trim()
      .replace(/^MCI[\u2013\u2014-]*/i, '')
      .replace(new RegExp(`^${type}[\\u2013\\u2014-]*`, 'i'), '')
      .trim();
  }

  const kind = coverDocTypeCode(doc, ctx.docType);
  if (type && num && !/^MCI$/i.test(num)) {
    return `MCI-${type}-${num}-${kind}`;
  }
  if (doc) return doc;
  return 'MCI';
}
