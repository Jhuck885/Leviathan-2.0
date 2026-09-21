import type { OmTemplateBundle } from './om-template';
import { getOmTemplate, type GetOmTemplateOpts } from './om-template';
import { mntFilterTemplate } from './om-template-mnt-filter';
import { isMntFilterTemplateId } from './om-wet-templates';
import { isMntDocType } from './om-cover-banner';
import { housingOmBundle } from './om-ps-housing-bundle';
import { isPsHousingUnit } from './om-ps-templates';
import { brandedWspTemplate } from './om-template-wsp-brand';
import { looksLikeWrittenSpec } from './om-wsp-detect';
import { isBlankOmSession } from './om-blank-flag';
import { coverDocTypeCode } from './om-cover-project-number';
import { isCpVmsTemplate } from './om-cp-templates';
import { cpVmsOmTemplate } from './om-template-cp-vms';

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
  const blankOpt = opts && typeof opts === 'object' ? !!opts.blankDocument : false;
  const kind = coverDocTypeCode(documentNumber, docType);
  const cpOmm = type === 'CP' && kind === 'OMM';

  if (isCpVmsTemplate(psId) || (cpOmm && psId !== 'blank')) {
    return cpVmsOmTemplate();
  }

  if (looksLikeWrittenSpec({ docType: kind || docType, documentNumber })) {
    return brandedWspTemplate(projectType, wspId);
  }

  const blank =
    blankOpt ||
    cpOmm ||
    wetId === 'blank' ||
    psId === 'blank' ||
    isBlankOmSession();

  if (blank) {
    return getOmTemplate(projectType, {
      wetTemplateId: 'blank',
      psTemplateId: type === 'PS' ? 'blank' : psId,
      blankDocument: true,
      docType: kind || docType,
    });
  }

  const wetFilter =
    type === 'TRT' &&
    (isMntFilterTemplateId(wetId) || isMntDocType(docType, documentNumber));
  if (wetFilter) return mntFilterTemplate();
  if (type === 'PS' && isPsHousingUnit(psId)) return housingOmBundle();

  const nextOpts: GetOmTemplateOpts | string | null | undefined =
    opts && typeof opts === 'object'
      ? {
          wetTemplateId: opts.wetTemplateId,
          psTemplateId: opts.psTemplateId,
          blankDocument: opts.blankDocument,
          docType: opts.docType,
        }
      : opts;
  return getOmTemplate(projectType, nextOpts);
}
