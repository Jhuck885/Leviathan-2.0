import { getOmTemplate, type GetOmTemplateOpts, type OmTemplateBundle } from './om-template';
import { blankOmTemplate } from './om-template-blank';
import { isBlankTemplateId, isMntFilterTemplateId } from './om-wet-templates';
import { mntFilterTemplate } from './om-template-mnt-filter';

export type ResolveOmTemplateOpts = GetOmTemplateOpts & {
  blankDocument?: boolean | null;
  psTemplateId?: string | null;
};

function explicitGoBy(wetId?: string | null, psId?: string | null): boolean {
  if (wetId && wetId !== 'blank') return true;
  if (psId && psId !== 'blank') return true;
  return false;
}

export function resolveOmTemplate(
  projectType?: string,
  opts?: ResolveOmTemplateOpts | string | null
): OmTemplateBundle {
  const wetId =
    typeof opts === 'string' || opts === null || opts === undefined
      ? opts
      : opts.wetTemplateId;
  const psId = opts && typeof opts === 'object' ? opts.psTemplateId : undefined;
  const blankOpt = opts && typeof opts === 'object' ? !!opts.blankDocument : false;

  if (!explicitGoBy(wetId, psId) && (blankOpt || isBlankTemplateId(wetId) || psId === 'blank')) {
    return blankOmTemplate(projectType);
  }
  if (isMntFilterTemplateId(wetId)) return mntFilterTemplate();
  return getOmTemplate(projectType, opts);
}
