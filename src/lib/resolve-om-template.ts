import { getOmTemplate, type GetOmTemplateOpts, type OmTemplateBundle } from './om-template';
import { blankOmTemplate } from './om-template-blank';
import { isBlankOmSession } from './om-blank-flag';

export type ResolveOmTemplateOpts = GetOmTemplateOpts & {
  blankDocument?: boolean | null;
};

export function resolveOmTemplate(
  projectType?: string,
  opts?: ResolveOmTemplateOpts | string | null
): OmTemplateBundle {
  const blankOpt = opts && typeof opts === 'object' ? !!opts.blankDocument : false;
  if (blankOpt || isBlankOmSession()) return blankOmTemplate(projectType);
  return getOmTemplate(projectType, opts);
}
