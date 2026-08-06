/**
 * ConfigRepository interface.
 * All taxonomies, project types, and O&M templates live behind this interface
 * so they can later be managed from SharePoint lists without code changes.
 *
 * // SHAREPOINT ADAPTER POINT
 */

import type { ProjectTypeConfig, OmTemplate } from '@/domain/types';

export interface ConfigRepository {
  getProjectTypes(): Promise<ProjectTypeConfig[]>;
  getOmTemplates(): Promise<OmTemplate[]>;
  getOmTemplateById(id: string): Promise<OmTemplate | null>;
  getOmTemplateForProjectType(projectType: string): Promise<OmTemplate | null>;
}
