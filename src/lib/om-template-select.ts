import type { OmTemplateBundle } from './om-template';
import { getOmTemplate, type GetOmTemplateOpts } from './om-template';
import { mntFilterTemplate } from './om-template-mnt-filter';
import { isMntFilterTemplateId } from './om-wet-templates';
import { housingOmBundle } from './om-ps-housing-bundle';
import { isPsHousingUnit } from './om-ps-templates';
import { isWspDocType, wspWrittenSpecsTemplate } from './om-template-wsp';

export type SelectOmTemplateOpts = GetOmTemplateOpts & {
  docType?: string | null;
};

function sessionLooksWsp(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const raw = JSON.parse(localStorage.getItem('mci_om_context') || '{}');
    if (isWspDocType(String(raw.docType || ''))) return true;
    const num = String(raw.documentNumber || raw.num || '');
    return /(?:-|\u2013|\u2014)WSP(?:-|\u2013|\u2014)/i.test(num);
  } catch {
    return false;
  }
}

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
  const docType =
    (opts && typeof opts === 'object' ? String(opts.docType || '') : '') || '';

  if (isWspDocType(docType) || sessionLooksWsp()) return wspWrittenSpecsTemplate();

  const wetFilter =
    type === 'TRT' && (isMntFilterTemplateId(wetId) || docType === 'MNT');
  if (wetFilter) return mntFilterTemplate();
  if (type === 'PS' && isPsHousingUnit(psId)) return housingOmBundle();

  return getOmTemplate(projectType, opts);
}
