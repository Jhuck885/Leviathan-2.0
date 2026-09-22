import { selectOmTemplate } from './om-template-select';
import type { OmTemplateBundle } from './om-template';

export function printOmBundle(
  projectType?: string,
  opts?: {
    wetTemplateId?: string | null;
    psTemplateId?: string | null;
    blankDocument?: boolean | null;
    docType?: string | null;
    documentNumber?: string | null;
    wspTemplateId?: string | null;
  }
): OmTemplateBundle {
  return selectOmTemplate(projectType, opts || {});
}
