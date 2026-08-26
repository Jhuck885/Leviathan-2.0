import { getOmTemplate, type GetOmTemplateOpts, type OmTemplateBundle } from './om-template';
import { blankOmTemplate } from './om-template-blank';

export type ResolveOmTemplateOpts = GetOmTemplateOpts & {
  blankDocument?: boolean | null;
};

export function resolveOmTemplate(
  projectType?: string,
  opts?: ResolveOmTemplateOpts | string | null
): OmTemplateBundle {
  const blank =
    opts && typeof opts === 'object' ? !!opts.blankDocument : false;
  if (blank) return blankOmTemplate(projectType);
  return getOmTemplate(projectType, opts);
}
