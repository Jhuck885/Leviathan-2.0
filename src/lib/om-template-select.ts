import type { OmTemplateBundle } from './om-template';
import { getOmTemplate, type GetOmTemplateOpts } from './om-template';
import { mntFilterTemplate } from './om-template-mnt-filter';
import { isMntFilterTemplateId } from './om-wet-templates';
import { isMntDocType } from './om-cover-banner';
import { housingOmBundle } from './om-ps-housing-bundle';
import { isPsHousingUnit } from './om-ps-templates';
import { brandedWspTemplate } from './om-template-wsp-brand';
import { looksLikeWrittenSpec, sessionLooksLikeWrittenSpec } from './om-wsp-detect';

export type SelectOmTemplateOpts = GetOmTemplateOpts & {
  docType?: string | null;
  documentNumber?: string | null;
  wspTemplateId?: string | null;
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
  const psId = opts && typeof opts === 'object' ? opts.psTemplateId : undefined;
  const docType = opts && typeof opts === 'object' ? String(opts.docType || '') : '';
  const documentNumber = opts && typeof opts === 'object' ? String(opts.documentNumber || '') : '';
  const wspId = opts && typeof opts === 'object' ? opts.wspTemplateId : undefined;

  if (looksLikeWrittenSpec({ docType, documentNumber }) || sessionLooksLikeWrittenSpec()) {
    return brandedWspTemplate(projectType, wspId);
  }

  const wetFilter =
    type === 'TRT' &&
    (isMntFilterTemplateId(wetId) || isMntDocType(docType, documentNumber));
  if (wetFilter) return mntFilterTemplate();
  if (type === 'PS' && isPsHousingUnit(psId)) return housingOmBundle();

  return getOmTemplate(projectType, opts);
}
