import { isStaleWetProjectPhrase } from './om-replace-wet-leak';
import { projectTypeFromDocumentNumber } from './om-cover-panel-brand';
import { defaultCoverJobTitleFor } from '@/domain/config/project-types';

const WET_ONLY = /^(WET|WATER EQUIPMENT TECHNOLOGIES|MCI[\s–-]*WET)$/i;
const MANUAL_TYPE =
  /^(PLANT\s+MAINTENANCE\s+PROCEDURE|FILTER\s+MAINTENANCE\s+MANUAL|OPERATION AND MAINTENANCE MANUAL|OPERATIONS?\s*&\s*MAINTENANCE\s+MANUAL|O\s*&\s*M\s+MANUAL)$/i;

/**
 * Cover job-title line under the product image.
 *
 * - `projectTitle === null` → explicitly cleared; print nothing.
 * - `projectTitle` unset / `''` (legacy emptyCover) → try description/client, else the
 *   template/project-type default (byte-identical with the old hardcoded fallbacks).
 * - non-empty string → print that (after the WET/manual filters).
 */
export function coverJobTitle(opts: {
  projectType?: string;
  documentNumber?: string;
  /** `null` = cleared (print nothing). `undefined` / `''` = unset (use default). */
  projectTitle?: string | null;
  description?: string;
  client?: string;
}): string {
  if (opts.projectTitle === null) return '';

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

  return defaultCoverJobTitleFor(type);
}
