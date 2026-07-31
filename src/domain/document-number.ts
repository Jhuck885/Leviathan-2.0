/**
 * Pure document number construction & base-key logic.
 * Extracted from the original index.html – domain rules unchanged.
 *
 * Format (non-negotiable):
 * MCI–[TYPE]-[PROJ NO.]–[CLIENT]–[DESCRIPTION]–[DOC TYPE]–[REVISION]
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
 * Build the full MCI document number.
 * Returns null if required parts are missing.
 */
export function buildDocumentNumber(parts: DocumentNumberParts): string | null {
  const { projectType, projectNumber, client, description, docType, revision } = parts;
  if (!projectType || !projectNumber.trim() || !docType || !revision) return null;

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
    revision,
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
  return REVISION_LABELS[revision] ?? revision;
}
