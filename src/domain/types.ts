

export type ProjectTypeCode = 'PS' | 'CP' | 'TRT' | 'FB' | 'ENG';


export type Division = 'flowtronex' | 'floboy' | 'mci' | 'wet';


export type BrandingKey = 'flowtronex' | 'floboy' | 'mci' | 'wet';

export type DocumentCategory = 'eng' | 'proc' | 'om';

export type RevisionType = 'review' | 'approval';

export type DocumentStatus = 'Current' | 'Superseded';

export type OmDraftStatus = 'draft' | 'final';


export interface DocumentRegisterEntry {
  id: string;
  documentNumber: string;
  baseKey: string; 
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
  createdAt: string; 
  updatedAt: string; 
}


export interface OmManualDraft {
  id: string;
  documentNumber: string;
  templateId: string; 
  sections: Record<string, string>; 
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


export interface ProjectTypeConfig {
  code: ProjectTypeCode;
  name: string;
  division: Division;
  branding: BrandingKey;
  /** Cover job-title line when the field is unset. Template/branding only; print reads this, no per-type ifs. */
  defaultCoverJobTitle: string;
}

export interface OmSectionDefinition {
  id: string;
  major: number;
  level: 1 | 2 | 3 | 4;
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
