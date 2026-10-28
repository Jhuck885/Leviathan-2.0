import { isStaleWetProjectPhrase } from './om-replace-wet-leak';
import { projectTypeFromDocumentNumber } from './om-cover-panel-brand';

const WET_ONLY = /^(WET|WATER EQUIPMENT TECHNOLOGIES|MCI[\s–-]*WET)$/i;
const MANUAL_TYPE =
  /^(PLANT\s+MAINTENANCE\s+PROCEDURE|FILTER\s+MAINTENANCE\s+MANUAL|OPERATION AND MAINTENANCE MANUAL|OPERATIONS?\s*&\s*MAINTENANCE\s+MANUAL|O\s*&\s*M\s+MANUAL)$/i;

export function coverJobTitle(opts: {
  projectType?: string;
  documentNumber?: string;
  projectTitle?: string;
  description?: string;
  client?: string;
}): string {
  const type =
    projectTypeFromDocumentNumber(opts.documentNumber || '') ||
    (opts.projectType || '').toUpperCase();

  const candidates = [opts.projectTitle, opts.description, opts.client]
    .map((s) => String(s || '').trim())
    .filter(Boolean);

  for (const c of candidates) {
    if (WET_ONLY.test(c)) continue;
    if (MANUAL_TYPE.test(c)) continue;
    if (type === 'PS' && isStaleWetProjectPhrase(c)) continue;
    return c;
  }

  if (type === 'PS') return 'FTX Standard Turf MPC System';
  if (type === 'FB') return 'FloBoy Standard Turf System';
  if (type === 'TRT') return 'Project';
  return 'Project';
}
