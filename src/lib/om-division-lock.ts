
import { projectTypeFromDocumentNumber } from './om-cover-panel-brand';
import { coverDocTypeCode } from './om-cover-project-number';
import { isWspDocType } from './om-template-wsp';
import { isPsTemplateId, isPsHousingUnit, normalizePsTemplateId } from './om-ps-templates';
import { isWetTemplateId, isMntFilterTemplateId, DEFAULT_WET_TEMPLATE_ID } from './om-wet-templates';
import { isCpTemplateId, isCpVmsTemplate, DEFAULT_CP_TEMPLATE_ID } from './om-cp-templates';
import { isUserTemplateId } from './om-user-templates';
import {
  isWspOfficialId,
  defaultWspTemplateId,
  getWspTemplateMeta,
  type WspOfficialId,
} from './om-wsp-templates';

export type DivisionCode = 'PS' | 'TRT' | 'CP' | 'FB' | 'ENG';
export type DocKind = 'OMM' | 'WSP' | 'MNT' | 'SOP' | 'PCN' | 'OTHER';

export type LockedSession = {
  division: DivisionCode;
  kind: DocKind;
  wetTemplateId?: string;
  psTemplateId?: string;
  wspTemplateId?: string;
  blank: boolean;
};

export function lockDivision(
  projectType?: string | null,
  documentNumber?: string | null
): DivisionCode {
  const fromDoc = projectTypeFromDocumentNumber(String(documentNumber || ''));
  if (fromDoc === 'PS' || fromDoc === 'TRT' || fromDoc === 'CP' || fromDoc === 'FB' || fromDoc === 'ENG') {
    return fromDoc;
  }
  const t = String(projectType || '').toUpperCase();
  if (t === 'PS' || t === 'TRT' || t === 'CP' || t === 'FB' || t === 'ENG') return t;
  return 'PS';
}

export function lockDocKind(
  documentNumber?: string | null,
  docType?: string | null
): DocKind {
  const fromNum = coverDocTypeCode(documentNumber, null).toUpperCase();
  if (fromNum === 'WSP' || fromNum === 'WS') return 'WSP';
  if (fromNum === 'MNT') return 'MNT';
  if (fromNum === 'SOP') return 'SOP';
  if (fromNum === 'PCN') return 'PCN';
  if (fromNum === 'OMM') return 'OMM';
  const dt = String(docType || '').toUpperCase();
  if (dt === 'WSP' || dt === 'WS' || isWspDocType(docType)) return 'WSP';
  if (dt === 'MNT') return 'MNT';
  if (dt === 'SOP') return 'SOP';
  if (dt === 'PCN') return 'PCN';
  if (dt === 'OMM') return 'OMM';
  return 'OTHER';
}

function truthyBlank(v: unknown): boolean {
  return v === true || v === 1 || v === '1' || v === 'true';
}

function wspIdForDivision(
  division: DivisionCode,
  raw?: string | null
): WspOfficialId | undefined {
  if (division !== 'PS' && division !== 'TRT') return undefined;
  const fallback = defaultWspTemplateId(division);
  if (!isWspOfficialId(raw)) return fallback;
  const meta = getWspTemplateMeta(raw);
  if (!meta || meta.projectType !== division) return fallback;
  return raw;
}

/**
 * A book with no division in its number and no saved projectType, whose template is a WET outline,
 * is a WET book: without this it fell back to PS and lost its WET template.
 */
function wetByTemplate(projectType: string | null | undefined, documentNumber: string | null | undefined, rawWet: string): boolean {
  if (projectTypeFromDocumentNumber(String(documentNumber || ''))) return false;
  if (String(projectType || '').trim()) return false;
  return rawWet !== 'blank' && isWetTemplateId(rawWet);
}

export function lockSession(opts: {
  projectType?: string | null;
  documentNumber?: string | null;
  docType?: string | null;
  wetTemplateId?: string | null;
  psTemplateId?: string | null;
  wspTemplateId?: string | null;
  blankDocument?: unknown;
}): LockedSession {
  const rawPs = String(opts.psTemplateId || '');
  const rawWet = String(opts.wetTemplateId || '');
  const division = wetByTemplate(opts.projectType, opts.documentNumber, rawWet)
    ? 'TRT'
    : lockDivision(opts.projectType, opts.documentNumber);
  const kind = lockDocKind(opts.documentNumber, opts.docType);
  const explicitBlank = truthyBlank(opts.blankDocument);

  const locked: LockedSession = { division, kind, blank: false };

  if (kind === 'PCN') {
    locked.kind = 'PCN';
    locked.blank = false;
    return locked;
  }

  if (division === 'ENG') {
    locked.psTemplateId = 'blank';
    locked.blank = true;
    return locked;
  }

  if (kind === 'WSP') {
    const rawWsp = String(opts.wspTemplateId || '');
    if (isUserTemplateId(rawWsp)) {
      locked.wspTemplateId = rawWsp;
      locked.blank = false;
      return locked;
    }
    locked.wspTemplateId = wspIdForDivision(division, opts.wspTemplateId);
    locked.blank = locked.wspTemplateId === 'wsp-blank';
    return locked;
  }

  if (division === 'TRT') {
    if (isUserTemplateId(rawWet)) {
      locked.wetTemplateId = rawWet;
      return locked;
    }
    if (kind === 'MNT' || isMntFilterTemplateId(rawWet)) {
      locked.wetTemplateId = 'mmf-filter-maint';
      locked.kind = 'MNT';
      return locked;
    }
    if (rawWet === 'blank' || (explicitBlank && !isWetTemplateId(rawWet))) {
      locked.wetTemplateId = 'blank';
      locked.blank = true;
      return locked;
    }
    locked.wetTemplateId = isWetTemplateId(rawWet) ? rawWet : DEFAULT_WET_TEMPLATE_ID;
    return locked;
  }

  if (division === 'CP') {
    if (isUserTemplateId(rawPs)) {
      locked.psTemplateId = rawPs;
      return locked;
    }
    if (rawPs === 'blank' || (explicitBlank && !isCpVmsTemplate(rawPs))) {
      locked.psTemplateId = 'blank';
      locked.blank = true;
      return locked;
    }
    locked.psTemplateId = isCpTemplateId(rawPs) ? rawPs : DEFAULT_CP_TEMPLATE_ID;
    return locked;
  }

  
  if (isUserTemplateId(rawPs)) {
    locked.psTemplateId = rawPs;
    return locked;
  }
  if (rawPs === 'blank' || (explicitBlank && !(isPsTemplateId(rawPs) && rawPs !== 'blank'))) {
    locked.psTemplateId = 'blank';
    locked.blank = true;
    return locked;
  }
  if (isPsTemplateId(rawPs) && !isCpTemplateId(rawPs)) {
    locked.psTemplateId = normalizePsTemplateId(rawPs);
    return locked;
  }
  locked.psTemplateId = 'ps-go-by';
  return locked;
}

export function sessionIsHousing(locked: LockedSession): boolean {
  return locked.division === 'PS' && isPsHousingUnit(locked.psTemplateId);
}
