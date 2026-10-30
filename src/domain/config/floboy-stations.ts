/**
 * FloBoy packaged documents.
 * Cortex is one fixed-name doc: FLOBOY-CORTEX-OMM-REV<XX> (VERT 2026-10-28 20:26 CT all-caps).
 * No FP-CTX / per-project numbers. Only the REV segment changes.
 *
 * Legacy FB-CTX-OMM-REV… (pre-packaged form, same baseKey FB|Cortex|OMM) still parses and
 * revises onto FLOBOY-CORTEX-OMM-REV… so Change Number / Revise can migrate Current books.
 */
export interface FloBoyPackagedDoc {
  /** Stable id for form state / APIs. */
  id: string;
  /** Generator label. */
  label: string;
  /** Stored number without REV (cover line): FLOBOY-CORTEX-OMM */
  documentBase: string;
  /**
   * Older bases that share this packaged doc's baseKey (e.g. FB-CTX-OMM).
   * Still parse / revise; display stays verbatim until the stored number is rewritten.
   */
  legacyDocumentBases?: readonly string[];
  /** Register baseKey; one Current row per baseKey. */
  baseKey: string;
  /** Synthetic projectNumber for parse / isDocumentNumber (letters only). */
  projectNumber: string;
  docType: string;
}

export const FLOBOY_PACKAGED_DOCS: readonly FloBoyPackagedDoc[] = [
  {
    id: 'cortex',
    label: 'Cortex',
    documentBase: 'FLOBOY-CORTEX-OMM',
    legacyDocumentBases: ['FB-CTX-OMM'],
    baseKey: 'FB|Cortex|OMM',
    projectNumber: 'Cortex',
    docType: 'OMM',
  },
] as const;

/** @deprecated Alias — packaged docs replaced stations (no FP/CTX codes). */
export const FLOBOY_STATIONS = FLOBOY_PACKAGED_DOCS;

export function floboyPackagedById(id: string | null | undefined): FloBoyPackagedDoc | undefined {
  const key = String(id || '').trim().toLowerCase();
  if (!key) return undefined;
  return FLOBOY_PACKAGED_DOCS.find((s) => s.id === key);
}

/** @deprecated Use floboyPackagedById. */
export function floboyStationById(id: string | null | undefined): FloBoyPackagedDoc | undefined {
  return floboyPackagedById(id);
}

function baseWithoutRev(raw: string): string {
  return raw.replace(/-REV[0-9A-Za-z.]+$/i, '');
}

export function floboyPackagedByDocumentBase(raw: string | null | undefined): FloBoyPackagedDoc | undefined {
  const s = String(raw || '').trim();
  if (!s) return undefined;
  const upper = baseWithoutRev(s);
  const key = upper.toLowerCase();
  return FLOBOY_PACKAGED_DOCS.find((d) => {
    if (d.documentBase.toLowerCase() === key || d.documentBase.toLowerCase() === s.toLowerCase()) return true;
    return (d.legacyDocumentBases || []).some((b) => b.toLowerCase() === key);
  });
}

/** True when raw uses a legacyDocumentBases spelling (not the current documentBase). */
export function isLegacyFloboyDocumentNumber(raw: string | null | undefined): boolean {
  const s = String(raw || '').trim();
  if (!s) return false;
  const pkg = floboyPackagedByDocumentBase(s);
  if (!pkg) return false;
  const key = baseWithoutRev(s).toLowerCase();
  if (pkg.documentBase.toLowerCase() === key) return false;
  return (pkg.legacyDocumentBases || []).some((b) => b.toLowerCase() === key);
}

/** Canonical stored/display number for a FloBoy packaged doc (ALL CAPS base + REV). Legacy mixed-case and FB-CTX still match. */
export function canonicalFloboyDocumentNumber(raw: string | null | undefined): string | null {
  const s = String(raw || '').trim();
  if (!s) return null;
  const pkg = floboyPackagedByDocumentBase(s);
  if (!pkg) return null;
  const rev = s.match(/-REV([0-9A-Za-z.]+)$/i);
  return rev ? `${pkg.documentBase}-REV${rev[1]}` : pkg.documentBase;
}

/** True when a Master / number is the FloBoy Cortex packaged doc (Create-from-Master opens Current / first REV). */
export function isFloboyPackagedDocumentNumber(raw: string | null | undefined): boolean {
  return !!floboyPackagedByDocumentBase(raw);
}
