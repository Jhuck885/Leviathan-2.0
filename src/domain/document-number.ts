

import type { ProjectTypeCode, DocumentCategory, RevisionType } from './types';
import { DOC_TYPE_NAMES, REVISION_LABELS } from './config/taxonomies';

const EM = '\u2013'; 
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


export function formatRevisionTag(revision: string): string {
  const r = (revision || '').trim().replace(/\s+/g, '');
  if (!r) return '';
  if (/^REV/i.test(r)) return 'REV' + r.slice(3);
  return 'REV' + r;
}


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


export function buildBaseKey(
  projectType: ProjectTypeCode,
  projectNumber: string,
  docType: string
): string | null {
  if (!projectType || !projectNumber.trim() || !docType) return null;
  return `${projectType}|${projectNumber.trim()}|${docType}`;
}

export function getRevisionLabel(revision: string): string {
  
  const bare = revision.replace(/^REV/i, '').trim();
  return REVISION_LABELS[bare] ?? REVISION_LABELS[revision] ?? revision;
}

const PROJECT_TYPE_RE = 'PS|CP|TRT|FB|ENG';

/** Document type codes a number can end in: the codes docTypeNameFor knows (DOC_TYPE_NAMES). */
export const KNOWN_DOC_TYPES: readonly string[] = Object.keys(DOC_TYPE_NAMES).map((code) => code.toUpperCase());
const DOC_TYPE_RE = KNOWN_DOC_TYPES.join('|');
// Hyphen form. The first branch is main's pattern unchanged (CLIENT/DESC middle, any 2-4 letter
// docType): MCI-PS-123-ACME-PLANT-OMM-REV0.1. The second is the short form with no middle,
// MCI-PS-123-OMM-REV0; it takes only a known docType, so the middle cannot be misread as one.
const HYPHEN_NUMBER_RE = new RegExp(
  `^MCI-(${PROJECT_TYPE_RE})-([^-]+)-(?:(.+)-([A-Za-z]{2,4})|(${DOC_TYPE_RE}))-REV[0-9A-Za-z.]+$`,
  'i'
);

export interface ParsedDocumentNumber {
  projectType: ProjectTypeCode;
  projectNumber: string;
  docType: string;
  revision: string;
  baseKey: string;
}


export function bareRevision(revision: string): string {
  return (revision || '').trim().replace(/^REV/i, '').trim();
}


export function replaceRevisionSegment(documentNumber: string, revision: string): string | null {
  const current = (documentNumber || '').trim();
  const revTag = formatRevisionTag(revision);
  if (!current || !revTag) return null;
  if (!/REV[0-9A-Za-z.]+$/i.test(current)) return null;
  return current.replace(/REV[0-9A-Za-z.]+$/i, revTag);
}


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
    const flat = s.match(HYPHEN_NUMBER_RE);
    if (!flat) return null;
    projectType = flat[1].toUpperCase();
    projectNumber = flat[2].trim();
    docType = (flat[4] || flat[5]).toUpperCase();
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
