/** Which register/generator buttons the launcher handles itself. */
export type LaunchAction = 'generator' | 'om' | 'blank' | null;

export function launchActionFor(label: string): LaunchAction {
  if (label === 'Open O&M Builder') return 'generator';
  if (label === 'O&M') return 'om';
  if (label === 'Blank' || label === 'BLANK' || label === 'Open Blank Doc') return 'blank';
  return null;
}

/** Fields read from the register row for this number. */
export type RegisterRowInfo = { client?: string; description?: string };

export function buildLaunchContext(
  documentNumber: string,
  stored: Record<string, string>,
  _row?: RegisterRowInfo,
): Record<string, string> & { documentNumber: string; projectType: string } {
  const extra = stored;
  const parts = documentNumber.split(/[–-]/).map((p) => p.trim()).filter(Boolean);
  return {
    projectType: extra?.projectType || parts[1] || '',
    projectNumber: extra?.projectNumber || parts[2] || '',
    client: extra?.client || '',
    description: extra?.description || '',
    docType: extra?.docType || '',
    docTypeName: extra?.docTypeName || '',
    revision: extra?.revision || '',
    revisionLabel: extra?.revisionLabel || '',
    ...extra,
    documentNumber: documentNumber,
  };
}
