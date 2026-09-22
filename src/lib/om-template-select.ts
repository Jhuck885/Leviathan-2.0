/**
 * THE template router. Every builder/print/preview path must call this.
 * getOmTemplate and resolveOmTemplate are aliases — do not add a third copy.
 *
 * Order:
 *  1. Control Panel → VMS go-by, or blank if the writer picked Blank
 *  2. Written Specs (WSP token on the number)
 *  3. Explicit blank
 *  4. MNT filter-tank procedure
 *  5. PS housing unit
 *  6. TRT → WET
 *  7. PS / default → Flowtronex 11-pack
 */
import type { GetOmTemplateOpts, OmTemplateBundle } from './om-template';
import { ftxOmTemplate, wetOmTemplate } from './om-template';
import { mntFilterTemplate } from './om-template-mnt-filter';
import { isMntFilterTemplateId } from './om-wet-templates';
import { isMntDocType } from './om-cover-banner';
import { housingOmBundle } from './om-ps-housing-bundle';
import { isPsHousingUnit } from './om-ps-templates';
import { brandedWspTemplate } from './om-template-wsp-brand';
import { looksLikeWrittenSpec } from './om-wsp-detect';
import { coverDocTypeCode } from './om-cover-project-number';
import { isCpVmsTemplate } from './om-cp-templates';
import { cpVmsOmTemplate } from './om-template-cp-vms';
import { introductionOnlyBundle } from './om-blank-skeleton';
import { sessionIsCp } from './om-cp-print';

export type SelectOmTemplateOpts = GetOmTemplateOpts & {
  docType?: string | null;
  documentNumber?: string | null;
  wspTemplateId?: string | null;
};

function readOpts(opts?: SelectOmTemplateOpts | string | null) {
  const wetId =
    typeof opts === 'string' || opts === null || opts === undefined ? opts : opts.wetTemplateId;
  const obj = opts && typeof opts === 'object' ? opts : null;
  return {
    wetId: wetId || undefined,
    psId: obj?.psTemplateId || undefined,
    blankOpt: !!(obj && obj.blankDocument),
    docType: obj ? String(obj.docType || '') : '',
    documentNumber: obj ? String(obj.documentNumber || '') : '',
    wspId: obj?.wspTemplateId || undefined,
  };
}

function pickedBlank(wetId?: string, psId?: string, blankOpt?: boolean): boolean {
  return !!blankOpt || wetId === 'blank' || psId === 'blank';
}

export function selectOmTemplate(
  projectType?: string,
  opts?: SelectOmTemplateOpts | string | null
): OmTemplateBundle {
  const type = (projectType || '').toUpperCase();
  const { wetId, psId, blankOpt, docType, documentNumber, wspId } = readOpts(opts);
  const kind = coverDocTypeCode(documentNumber, docType);
  const cp = sessionIsCp({ projectType: type, documentNumber });

  if (cp) {
    if (pickedBlank(wetId, psId, blankOpt) && !isCpVmsTemplate(psId)) {
      return introductionOnlyBundle('flowtronex');
    }
    return cpVmsOmTemplate();
  }

  if (
    looksLikeWrittenSpec({
      docType: kind || docType,
      documentNumber,
      blankDocument: blankOpt,
    })
  ) {
    return brandedWspTemplate(projectType, wspId);
  }

  if (pickedBlank(wetId, psId, blankOpt)) {
    return introductionOnlyBundle(type === 'TRT' ? 'wet' : 'flowtronex');
  }

  if (isMntFilterTemplateId(wetId) || isMntDocType(docType, documentNumber) || kind === 'MNT') {
    return mntFilterTemplate();
  }

  if (type === 'PS' && isPsHousingUnit(psId)) {
    return housingOmBundle();
  }

  if (type === 'TRT') {
    return wetOmTemplate(wetId);
  }

  return ftxOmTemplate();
}
