import { getOmTemplate, type GetOmTemplateOpts, type OmTemplateBundle } from './om-template';
import { blankOmTemplate } from './om-template-blank';
import { isBlankTemplateId, isMntFilterTemplateId } from './om-wet-templates';
import { mntFilterTemplate } from './om-template-mnt-filter';
import { isMntDocType } from './om-cover-banner';
import { housingOmBundle } from './om-ps-housing-bundle';
import { isPsHousingUnit } from './om-ps-templates';
import { isWspDocType } from './om-template-wsp';
import { brandedWspTemplate } from './om-template-wsp-brand';
import { isCpVmsTemplate } from './om-cp-templates';
import { cpVmsOmTemplate } from './om-template-cp-vms';

export type ResolveOmTemplateOpts = GetOmTemplateOpts & {
  blankDocument?: boolean | null;
  psTemplateId?: string | null;
  docType?: string | null;
  documentNumber?: string | null;
  wspTemplateId?: string | null;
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
  const docType = opts && typeof opts === 'object' ? opts.docType : undefined;
  const documentNumber = opts && typeof opts === 'object' ? String(opts.documentNumber || '') : '';
  const wspId = opts && typeof opts === 'object' ? opts.wspTemplateId : undefined;
  const type = (projectType || '').toUpperCase();
  const kind = String(docType || '').toUpperCase();

  if (isCpVmsTemplate(psId) || (type === 'CP' && kind === 'OMM' && psId !== 'blank')) {
    return cpVmsOmTemplate();
  }

  if (isWspDocType(docType)) {
    return brandedWspTemplate(projectType, wspId);
  }

  if (!explicitGoBy(wetId, psId) && (blankOpt || isBlankTemplateId(wetId) || psId === 'blank')) {
    return blankOmTemplate(projectType);
  }
  if (isMntFilterTemplateId(wetId) || isMntDocType(docType, documentNumber)) {
    return mntFilterTemplate();
  }
  if (type === 'PS' && isPsHousingUnit(psId)) {
    return housingOmBundle();
  }
  return getOmTemplate(projectType, opts);
}
