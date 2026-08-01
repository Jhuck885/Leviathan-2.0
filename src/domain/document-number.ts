/**
 * Pure document number construction & base-key logic.
 * Extracted from the original index.html – domain rules unchanged.
 *
 * Format (non-negotiable):
 * MCI–[TYPE]-[PROJ NO.]–[CLIENT]–[DESCRIPTION]–[DOC TYPE]–[REVISION]
 *
 * Revision segment is always REV + code with NO spaces:
 *   0.1 → REV0.1
 *   A   → REVA
 *
 * Uses en-dash (–) between major segments and hyphen (-) between TYPE and PROJ NO.
 */

import type { ProjectTypeCode, DocumentCategory, RevisionType } from './types';
import { REVISION_LABELS } from './config/taxonomies';

const EM = '\u2013'; // en-dash
const HY = '-';

export interface DocumentNumberParts {
  projectType: ProjectTypeCode;
  projectNumber: string;
  client: string;
  description: string;
  category: DocumentCategory;
  docType: string;
  revision: string;
  revisionType: RevisionType;
}

/**
 * Format revision for document titles / numbers: REV + code, no spaces.
 *   formatRevisionTag('0.1') → 'REV0.1'
 *   formatRevisionTag('A')   → 'REVA'
 *   formatRevisionTag('REV0.1') → 'REV0.1' (idempotent)
 */
export function formatRevisionTag(revision: string): string {
  const r = (revision || '').trim().replace(/\s+/g, '');
  if (!r) return '';
  if (/^REV/i.test(r)) return 'REV' + r.slice(3);
  return 'REV' + r;
}

/**
 * Build the full MCI document number.
 * Returns null if required parts are missing.
 */
export function buildDocumentNumber(parts: DocumentNumberParts): string | null {
  const { projectType, projectNumber, client, description, docType, revision } = parts;
  if (!projectType || !projectNumber.trim() || !docType || !revision) return null;

  const revTag = formatRevisionTag(revision);

  return [
    'MCI',
    EM,
    projectType,
    HY,
    projectNumber.trim(),
    EM,
    client.trim() || '[CLIENT]',
    EM,
    description.trim() || '[DESCRIPTION]',
    EM,
    docType,
    EM,
    revTag,
  ].join('');
}

/**
 * Base key used for superseding logic.
 * Two documents share a base key when they have the same
 * Project Type + Project Number + Doc Type.
 */
export function buildBaseKey(
  projectType: ProjectTypeCode,
  projectNumber: string,
  docType: string
): string | null {
  if (!projectType || !projectNumber.trim() || !docType) return null;
  return `${projectType}|${projectNumber.trim()}|${docType}`;
}

export function getRevisionLabel(revision: string): string {
  // Labels keyed by bare code (0.1, A, …)
  const bare = revision.replace(/^REV/i, '').trim();
  return REVISION_LABELS[bare] ?? REVISION_LABELS[revision] ?? revision;
}
