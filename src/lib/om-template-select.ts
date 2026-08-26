import type { OmTemplateBundle } from './om-template';
import { getOmTemplate, type GetOmTemplateOpts } from './om-template';
import { mntFilterTemplate } from './om-template-mnt-filter';
import { isMntFilterTemplateId } from './om-wet-templates';

export function selectOmTemplate(
  projectType?: string,
  opts?: GetOmTemplateOpts | string | null
): OmTemplateBundle {
  const wetId =
    typeof opts === 'string' || opts === null || opts === undefined
      ? opts
      : opts.wetTemplateId;
  if (isMntFilterTemplateId(wetId)) return mntFilterTemplate();
  return getOmTemplate(projectType, opts);
}
