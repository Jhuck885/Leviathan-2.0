/**
 * Leviathan Domain Types
 * Plain TypeScript interfaces — map cleanly to SQL tables when multi-user storage is added.
 */

export type ProjectTypeCode = 'PS' | 'CP' | 'TRT' | 'FB' | 'ENG';

/** Operating division under MCI */
export type Division = 'flowtronex' | 'floboy' | 'mci' | 'wet';

/** Visual branding package for O&M / headers */
export type BrandingKey = 'flowtronex' | 'floboy' | 'mci' | 'wet';

export type DocumentCategory = 'eng' | 'proc' | 'om';

export type RevisionType = 'review' | 'approval';

export type DocumentStatus = 'Current' | 'Superseded';

export type OmDraftStatus = 'draft' | 'final';

/**
 * Core document register entry.
 * Browser localStorage for prototype; SQL table row later for multi-user.
 */
export interface DocumentRegisterEntry {
  id: string;
  documentNumber: string;
  baseKey: string; // projectType|projectNumber|docType – used for superseding
  projectType: ProjectTypeCode;
  projectTypeName: string;
  projectNumber: string;
  client: string;
  description: string;
  category: DocumentCategory;
  docType: string;
  docTypeName: string;
  revision: string;
  revisionType: RevisionType;
  revisionLabel: string;
  status: DocumentStatus;
  supersededBy: string | null;
  createdBy: string | null;
  createdAt: string; // ISO
  updatedAt: string; // ISO
}

/**
 * O&M Manual draft storage.
 * sections + customSections as JSON (localStorage now; DB later).
 */
export interface OmManualDraft {
  id: string;
  documentNumber: string;
  templateId: string; // e.g. 'flowtronex-ps-standard' | 'wet-ro-standard'
  sections: Record<string, string>; // fieldId → content
  customSections: CustomSection[];
  status: OmDraftStatus;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CustomSection {
  id: string;
  afterMajor: number;
  title: string;
  content: string;
}

/**
 * Configuration items live in data (not hardcoded UI).
 *
 * LOCKED branding:
 *   PS → flowtronex | FB → floboy | CP → mci | TRT → wet
 */
export interface ProjectTypeConfig {
  code: ProjectTypeCode;
  name: string;
  division: Division;
  branding: BrandingKey;
}

export interface OmSectionDefinition {
  id: string;
  major: number;
  level: 1 | 2 | 3;
  number: string;
  title: string;
  placeholder?: string;
}

export interface OmTemplate {
  id: string;
  name: string;
  division: Division;
  branding: BrandingKey;
  description: string;
  majorTitles: Record<number, string>;
  sections: OmSectionDefinition[];
}

/** Context passed from Document Number Generator → O&M Builder. */
export interface OmContext {
  documentNumber: string;
  projectType: ProjectTypeCode;
  projectNumber: string;
  client: string;
  description: string;
  docType: string;
  docTypeName: string;
  revision: string;
  revisionLabel: string;
}
