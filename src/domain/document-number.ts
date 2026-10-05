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

  if (docType.toUpperCase() === 'PCN') {
    const n = projectNumber.trim().replace(/^PCN[\s\-–—]*/i, '');
    if (!n) return null;
    return `PCN-${n}`;
  }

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

/** Highest PCN-### already used. 0 when none of these strings contain one. */
export function highestPcnSerial(values: Iterable<string>): number {
  let max = 0;
  for (const raw of values) {
    const s = String(raw || '').toUpperCase();
    const re = /PCN-(\d+)\b/g;
    let match: RegExpExecArray | null;
    while ((match = re.exec(s))) {
      const n = parseInt(match[1], 10);
      if (n > max) max = n;
    }
  }
  return max;
}

export function getRevisionLabel(revision: string): string {
  // Labels keyed by bare code (0.1, A, …)
  const bare = revision.replace(/^REV/i, '').trim();
  return REVISION_LABELS[bare] ?? REVISION_LABELS[revision] ?? revision;
}

const PROJECT_TYPE_RE = 'PS|CP|TRT|FB|ENG';

export interface ParsedDocumentNumber {
  projectType: ProjectTypeCode;
  projectNumber: string;
  docType: string;
  revision: string;
  baseKey: string;
}

/** Bare revision code: REV0.1 → 0.1, A → A. */
export function bareRevision(revision: string): string {
  return (revision || '').trim().replace(/^REV/i, '').trim();
}

/**
 * Swap only the trailing REV segment. Keeps the rest of the number,
 * including whatever dash the book already uses.
 */
export function replaceRevisionSegment(documentNumber: string, revision: string): string | null {
  const current = (documentNumber || '').trim();
  const revTag = formatRevisionTag(revision);
  if (!current || !revTag) return null;
  if (!/REV[0-9A-Za-z.]+$/i.test(current)) return null;
  return current.replace(/REV[0-9A-Za-z.]+$/i, revTag);
}

/** Pull type, project, doc type, and revision out of an issued number. */
export function parseDocumentNumber(raw: string): ParsedDocumentNumber | null {
  const s = (raw || '').trim();
  const revMatch = s.match(/REV([0-9A-Za-z.]+)$/i);
  if (!revMatch) return null;
  const revision = revMatch[1];
  const parts = s.split(/[\u2013\u2014]/);

  let projectType = '';
  let projectNumber = '';
  let docType = '';

  if (parts.length >= 4 && parts[0].toUpperCase() === 'MCI') {
    const typeProj = parts[1].match(new RegExp(`^(${PROJECT_TYPE_RE})-(.+)$`, 'i'));
    if (!typeProj) return null;
    projectType = typeProj[1].toUpperCase();
    projectNumber = typeProj[2].trim();
    const last = parts[parts.length - 1].trim();
    docType = (/^REV/i.test(last) ? parts[parts.length - 2] : last).trim().toUpperCase();
  } else {
    const flat = s.match(
      new RegExp(`^MCI-(${PROJECT_TYPE_RE})-([^-]+)-(.+)-([A-Za-z]{2,4})-REV[0-9A-Za-z.]+$`, 'i')
    );
    if (!flat) return null;
    projectType = flat[1].toUpperCase();
    projectNumber = flat[2].trim();
    docType = flat[4].toUpperCase();
  }

  if (!projectType || !projectNumber || !docType) return null;
  const baseKey = buildBaseKey(projectType as ProjectTypeCode, projectNumber, docType);
  if (!baseKey) return null;
  return {
    projectType: projectType as ProjectTypeCode,
    projectNumber,
    docType,
    revision,
    baseKey,
  };
}
