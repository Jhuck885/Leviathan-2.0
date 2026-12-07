
import type { GetOmTemplateOpts, OmTemplateBundle } from './om-template';
import { ftxOmTemplate, wetOmTemplate } from './om-template';
import { mntFilterTemplate } from './om-template-mnt-filter';
import { housingOmBundle } from './om-ps-housing-bundle';
import { brandedWspTemplate } from './om-template-wsp-brand';
import { pcnTemplate } from './om-template-pcn';
import { cpVmsOmTemplate } from './om-template-cp-vms';
import { introductionOnlyBundle } from './om-blank-skeleton';
import { lockSession, sessionIsHousing } from './om-division-lock';
import { roTemplateBundle } from './om-template-ro';
import { isRoTemplateId } from './om-wet-templates';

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
    sourceOutline: obj ? obj.sourceOutline : undefined,
  };
}

export function selectOmTemplate(
  projectType?: string,
  opts?: SelectOmTemplateOpts | string | null
): OmTemplateBundle {
  const { wetId, psId, blankOpt, docType, documentNumber, wspId, sourceOutline } = readOpts(opts);
  const locked = lockSession({
    projectType,
    documentNumber,
    docType,
    wetTemplateId: wetId,
    psTemplateId: psId,
    wspTemplateId: wspId,
    blankDocument: blankOpt,
    sourceOutline,
  });

  if (locked.kind === 'PCN') {
    return pcnTemplate();
  }

  if (locked.kind === 'WSP') {
    if (locked.division === 'CP' || locked.division === 'FB') {
      return introductionOnlyBundle('flowtronex');
    }
    return brandedWspTemplate(locked.division, locked.wspTemplateId);
  }

  if (locked.blank) {
    return introductionOnlyBundle(locked.division === 'TRT' ? 'wet' : 'flowtronex');
  }

  if (locked.division === 'CP') {
    return cpVmsOmTemplate();
  }

  if (locked.kind === 'MNT' || locked.wetTemplateId === 'mmf-filter-maint') {
    return mntFilterTemplate();
  }

  if (locked.division === 'TRT' && isRoTemplateId(locked.wetTemplateId)) {
    return roTemplateBundle();
  }

  if (locked.division === 'TRT') {
    return wetOmTemplate(locked.wetTemplateId);
  }

  if (sessionIsHousing(locked)) {
    return housingOmBundle();
  }

  return ftxOmTemplate();
}
