/** MCI–PS / MCI–TRT in the document number is the branding source of truth. */

export function projectTypeFromDocumentNumber(documentNumber: string): string | null {
  const raw = String(documentNumber || '');
  const m = raw.match(/MCI\s*[\u2013\u2014\-]\s*([A-Za-z]{2,3})\b/i);
  if (!m) return null;
  return m[1].toUpperCase();
}

export function resolveDivisionProjectType(
  projectType: string | undefined,
  documentNumber: string
): string {
  const fromDoc = projectTypeFromDocumentNumber(documentNumber);
  if (fromDoc) return fromDoc;
  const explicit = (projectType || '').trim().toUpperCase();
  if (explicit) return explicit;
  return 'PS';
}
