/**
 * Which buttons the launcher handles itself. "Open O&M Builder" and the
 * register "O&M" button are left to DocumentNumberGenerator, which has the
 * typed inputs and the full register entry.
 */
export type LaunchAction = 'blank' | null;

export function launchActionFor(label: string): LaunchAction {
  if (label === 'Blank' || label === 'BLANK' || label === 'Open Blank Doc') return 'blank';
  return null;
}

/** Fields read from the register row for this number. */
export type RegisterRowInfo = { client?: string; description?: string };

const STORED_KEYS = ['projectNumber', 'docType', 'docTypeName', 'revision', 'revisionLabel'] as const;

export function buildLaunchContext(
  documentNumber: string,
  stored: Record<string, string>,
  row?: RegisterRowInfo,
): Record<string, string> & { documentNumber: string; projectType: string } {
  const parts = documentNumber.split(/[–-]/).map((p) => p.trim()).filter(Boolean);
  const same = !!stored && stored.documentNumber === documentNumber ? stored : {};
  const ctx: Record<string, string> & { documentNumber: string; projectType: string } = {
    documentNumber,
    projectType: same.projectType || parts[1] || '',
    projectNumber: parts[2] || '',
    client: row?.client || same.client || '',
    description: row?.description || same.description || '',
    docType: '',
    docTypeName: '',
    revision: '',
    revisionLabel: '',
  };
  for (const k of STORED_KEYS) if (same[k]) ctx[k] = same[k];
  return ctx;
}
