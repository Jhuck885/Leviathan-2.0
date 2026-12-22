
import type { GetOmTemplateOpts, OmTemplateBundle } from './om-template';
import { ftxOmTemplate, wetOmTemplate } from './om-template';
import { mntFilterTemplate } from './om-template-mnt-filter';
import { housingOmBundle } from './om-ps-housing-bundle';
import { brandedWspTemplate } from './om-template-wsp-brand';
import { pcnTemplate } from './om-template-pcn';
import { cpVmsOmTemplate } from './om-template-cp-vms';
import { introductionOnlyBundle } from './om-blank-skeleton';
import { lockSession, resolveBookOutline, sessionIsHousing, type LockedSession } from './om-division-lock';
import { roTemplateBundle } from './om-template-ro';
import { isRoTemplateId } from './om-wet-templates';
import { isWspOfficialId, getWspTemplateMeta } from './om-wsp-templates';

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

export function selectOmTemplateFromLocked(locked: LockedSession): OmTemplateBundle {
  if (locked.kind === 'PCN') {
    return pcnTemplate();
  }

  if (locked.kind === 'WSP') {
    if (locked.wspTemplateId) {
      const wspBrandDiv = isWspOfficialId(locked.wspTemplateId)
        ? getWspTemplateMeta(locked.wspTemplateId)?.projectType || locked.division
        : locked.division;
      return brandedWspTemplate(wspBrandDiv, locked.wspTemplateId);
    }
    if (locked.division === 'CP' || locked.division === 'FB' || locked.division === 'ENG') {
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

/** Single canonical template resolver for any raw or normalized book context. */
export function selectOmTemplateFromCtx(
  ctx?: Record<string, unknown> | null,
  documentNumber?: string
): OmTemplateBundle {
  return selectOmTemplateFromLocked(resolveBookOutline(ctx, documentNumber));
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
  return selectOmTemplateFromLocked(locked);
}
