import type { OmTemplateBundle } from './om-template';
import { getOmTemplate, type GetOmTemplateOpts } from './om-template';
import { mntFilterTemplate } from './om-template-mnt-filter';
import { isMntFilterTemplateId } from './om-wet-templates';

export type SelectOmTemplateOpts = GetOmTemplateOpts & {
  docType?: string | null;
};

export function selectOmTemplate(
  projectType?: string,
  opts?: SelectOmTemplateOpts | string | null
): OmTemplateBundle {
  const type = (projectType || '').toUpperCase();
  const wetId =
    typeof opts === 'string' || opts === null || opts === undefined
      ? opts
      : opts.wetTemplateId;
  const docType =
    opts && typeof opts === 'object' ? String(opts.docType || '').toUpperCase() : '';

  const wetFilter =
    type === 'TRT' && (isMntFilterTemplateId(wetId) || docType === 'MNT');
  if (wetFilter) return mntFilterTemplate();

  return getOmTemplate(projectType, opts);
}
