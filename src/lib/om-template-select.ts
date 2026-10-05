/**
 * THE template router. Every builder/print/preview path must call this.
 * getOmTemplate and resolveOmTemplate are aliases — do not add a third copy.
 *
 * Division (from MCI–PS / MCI–TRT / MCI–CP in the number) wins.
 * A leftover template id from another division cannot steal the book.
 */
import type { GetOmTemplateOpts, OmTemplateBundle } from './om-template';
import { ftxOmTemplate, wetOmTemplate } from './om-template';
import { mntFilterTemplate } from './om-template-mnt-filter';
import { housingOmBundle } from './om-ps-housing-bundle';
import { brandedWspTemplate } from './om-template-wsp-brand';
import { pcnTemplate } from './om-template-pcn';
import { cpVmsOmTemplate } from './om-template-cp-vms';
import { introductionOnlyBundle } from './om-blank-skeleton';
import { lockSession, sessionIsHousing } from './om-division-lock';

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

export function selectOmTemplate(
  projectType?: string,
  opts?: SelectOmTemplateOpts | string | null
): OmTemplateBundle {
  const { wetId, psId, blankOpt, docType, documentNumber, wspId } = readOpts(opts);
  const locked = lockSession({
    projectType,
    documentNumber,
    docType,
    wetTemplateId: wetId,
    psTemplateId: psId,
    wspTemplateId: wspId,
    blankDocument: blankOpt,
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

  if (locked.division === 'TRT') {
    return wetOmTemplate(locked.wetTemplateId);
  }

  if (sessionIsHousing(locked)) {
    return housingOmBundle();
  }

  return ftxOmTemplate();
}
