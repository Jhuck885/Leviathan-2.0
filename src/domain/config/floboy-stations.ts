/**
 * FloBoy packaged documents.
 * Cortex is one fixed-name doc: FLOBOY-CORTEX-OMM-REV<XX> (VERT 2026-10-28 20:26 CT all-caps).
 * No FP-CTX / per-project numbers. Only the REV segment changes.
 */
export interface FloBoyPackagedDoc {
  /** Stable id for form state / APIs. */
  id: string;
  /** Generator label. */
  label: string;
  /** Stored number without REV (cover line): FLOBOY-CORTEX-OMM */
  documentBase: string;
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

export function floboyPackagedByDocumentBase(raw: string | null | undefined): FloBoyPackagedDoc | undefined {
  const s = String(raw || '').trim();
  if (!s) return undefined;
  // Match documentBase or full number with REV…
  const upper = s.replace(/-REV[0-9A-Za-z.]+$/i, '');
  return FLOBOY_PACKAGED_DOCS.find(
    (d) => d.documentBase.toLowerCase() === upper.toLowerCase() || d.documentBase.toLowerCase() === s.toLowerCase()
  );
}

/** Canonical stored/display number for a FloBoy packaged doc (ALL CAPS base + REV). Legacy mixed-case still matches. */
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
