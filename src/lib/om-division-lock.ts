
import { projectTypeFromDocumentNumber } from './om-cover-panel-brand';
import { registerDivisionOf } from './om-brand-resolve';
import { coverDocTypeCode } from './om-cover-project-number';
import { isWspDocType } from './om-template-wsp';
import { isPsTemplateId, isPsHousingUnit, normalizePsTemplateId } from './om-ps-templates';
import { isWetTemplateId, isMntFilterTemplateId, DEFAULT_WET_TEMPLATE_ID } from './om-wet-templates';
import { isCpTemplateId, isCpVmsTemplate, DEFAULT_CP_TEMPLATE_ID } from './om-cp-templates';
import { isUserTemplateId } from './om-user-templates';
import {
  isWspOfficialId,
  defaultWspTemplateId,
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

function asDivisionCode(value: unknown): DivisionCode | '' {
  const t = String(value || '').trim().toUpperCase();
  if (t === 'PS' || t === 'TRT' || t === 'CP' || t === 'FB' || t === 'ENG') return t;
  return '';
}

/** Unified division parser for a document number (MCI-XX and register formats like FLOBOY-...). */
export function divisionFromDocumentNumber(documentNumber?: string | null): DivisionCode | '' {
  const fromMci = asDivisionCode(projectTypeFromDocumentNumber(String(documentNumber || '')));
  if (fromMci) return fromMci;
  return asDivisionCode(registerDivisionOf(documentNumber));
}

export function lockDivision(
  projectType?: string | null,
  documentNumber?: string | null
): DivisionCode {
  const fromDoc = divisionFromDocumentNumber(documentNumber);
  if (fromDoc) return fromDoc;
  const saved = asDivisionCode(projectType);
  if (saved) return saved;
  return 'PS';
}

export function lockDocKind(
  documentNumber?: string | null,
  docType?: string | null
): DocKind {
  const dt = String(docType || '').trim().toUpperCase();
  if (dt === 'WSP' || dt === 'WS' || isWspDocType(docType)) return 'WSP';
  if (dt === 'MNT') return 'MNT';
  if (dt === 'SOP') return 'SOP';
  if (dt === 'PCN') return 'PCN';
  if (dt === 'OMM') return 'OMM';
  const fromNum = coverDocTypeCode(documentNumber, null).toUpperCase();
  if (fromNum === 'WSP' || fromNum === 'WS') return 'WSP';
  if (fromNum === 'MNT') return 'MNT';
  if (fromNum === 'SOP') return 'SOP';
  if (fromNum === 'PCN') return 'PCN';
  if (fromNum === 'OMM') return 'OMM';
  return 'OTHER';
}

function truthyBlank(v: unknown): boolean {
  return v === true || v === 1 || v === '1' || v === 'true';
}

function defaultWspForDivision(division: DivisionCode): WspOfficialId | undefined {
  if (division !== 'PS' && division !== 'TRT') return undefined;
  return defaultWspTemplateId(division);
}

/**
 * A book with no division in its number and no saved projectType, whose template is a WET outline,
 * is a WET book: without this it fell back to PS and lost its WET template.
 */
function wetByTemplate(projectType: string | null | undefined, documentNumber: string | null | undefined, rawWet: string): boolean {
  if (divisionFromDocumentNumber(documentNumber)) return false;
  if (String(projectType || '').trim()) return false;
  return rawWet !== 'blank' && isWetTemplateId(rawWet);
}

/** A stored WET template id, including an explicit blank. Absent is not blank. */
function explicitWetOutline(rawWet: string): boolean {
  if (!rawWet) return false;
  if (rawWet === 'blank' || isUserTemplateId(rawWet) || isMntFilterTemplateId(rawWet)) return true;
  return isWetTemplateId(rawWet);
}

/** A stored PS go-by / housing / WTP id. A CP id and a user template are not this. */
function explicitPsOutline(rawPs: string): boolean {
  if (!rawPs || rawPs === 'blank' || isUserTemplateId(rawPs) || isCpTemplateId(rawPs)) return false;
  return isPsTemplateId(rawPs);
}

/**
 * Which division's built-in sections this book uses.
 *
 * Once a book has an explicit stored outline (saved projectType + matching templateId, or explicit
 * blankDocument), that stored outline is unconditionally authoritative — never re-derived from
 * documentNumber and never gated on sourceOutline. Falling back to the document number only happens
 * when no explicit stored outline exists (brand-new books or legacy rows without template ids).
 */
function outlineDivision(
  opts: {
    projectType?: string | null;
    wetTemplateId?: string | null;
    psTemplateId?: string | null;
    wspTemplateId?: string | null;
    blankDocument?: unknown;
    sourceOutline?: unknown;
  },
  numberDivision: DivisionCode,
  kind: DocKind
): DivisionCode {
  const saved = asDivisionCode(opts.projectType);
  const rawWet = String(opts.wetTemplateId || '');
  const rawPs = String(opts.psTemplateId || '');
  const rawWsp = String(opts.wspTemplateId || '');
  const wet = explicitWetOutline(rawWet);
  const ps = explicitPsOutline(rawPs);
  const cp = !!rawPs && rawPs !== 'blank' && isCpTemplateId(rawPs);
  const userPs = isUserTemplateId(rawPs);
  const userWet = isUserTemplateId(rawWet);
  const wsp = isWspOfficialId(rawWsp) || isUserTemplateId(rawWsp);
  const blank = rawPs === 'blank' || rawWet === 'blank' || rawWsp === 'wsp-blank' || truthyBlank(opts.blankDocument);

  if (saved && saved !== numberDivision) {
    if (kind === 'WSP' && (wsp || blank)) return saved;
    if (saved === 'TRT' && (wet || blank || kind === 'MNT')) return 'TRT';
    if (saved === 'CP' && (cp || userPs || blank)) return 'CP';
    if (saved === 'ENG' && (blank || userPs || userWet)) return 'ENG';
    if ((saved === 'PS' || saved === 'FB') && (ps || userPs || blank)) return saved;
  }

  return numberDivision;
}

export function lockSession(opts: {
  projectType?: string | null;
  documentNumber?: string | null;
  docType?: string | null;
  wetTemplateId?: string | null;
  psTemplateId?: string | null;
  wspTemplateId?: string | null;
  blankDocument?: unknown;
  sourceOutline?: unknown;
}): LockedSession {
  const rawPs = String(opts.psTemplateId || '');
  const rawWet = String(opts.wetTemplateId || '');
  const rawWsp = String(opts.wspTemplateId || '');
  const kind = lockDocKind(opts.documentNumber, opts.docType);
  const numberDivision = wetByTemplate(opts.projectType, opts.documentNumber, rawWet)
    ? 'TRT'
    : lockDivision(opts.projectType, opts.documentNumber);
  const division = outlineDivision(opts, numberDivision, kind);
  const explicitBlank = truthyBlank(opts.blankDocument);

  const locked: LockedSession = { division, kind, blank: false };

  if (kind === 'PCN') {
    locked.kind = 'PCN';
    locked.blank = false;
    return locked;
  }

  if (kind === 'WSP') {
    if (isUserTemplateId(rawWsp)) {
      locked.wspTemplateId = rawWsp;
      locked.blank = false;
      return locked;
    }
    if (isWspOfficialId(rawWsp)) {
      locked.wspTemplateId = rawWsp;
      locked.blank = rawWsp === 'wsp-blank';
      return locked;
    }
    if (explicitBlank) {
      locked.wspTemplateId = 'wsp-blank';
      locked.blank = true;
      return locked;
    }
    locked.wspTemplateId = defaultWspForDivision(division);
    locked.blank = locked.wspTemplateId === 'wsp-blank';
    return locked;
  }

  if (division === 'ENG') {
    if (isUserTemplateId(rawPs)) {
      locked.psTemplateId = rawPs;
      locked.blank = false;
      return locked;
    }
    if (isUserTemplateId(rawWet)) {
      locked.wetTemplateId = rawWet;
      locked.blank = false;
      return locked;
    }
    locked.psTemplateId = 'blank';
    locked.blank = true;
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

/** Canonical outline resolver for any raw or normalized book context. */
export function resolveBookOutline(
  raw?: Record<string, unknown> | null,
  documentNumber?: string
): LockedSession {
  const ctx = raw && typeof raw === 'object' ? raw : {};
  const doc = documentNumber ?? String(ctx.documentNumber || ctx.num || '');
  return lockSession({
    projectType: String(ctx.projectType || ctx.proj || ''),
    documentNumber: doc,
    docType: String(ctx.docType || ctx.type || ''),
    wetTemplateId: ctx.wetTemplateId ? String(ctx.wetTemplateId) : undefined,
    psTemplateId: ctx.psTemplateId ? String(ctx.psTemplateId) : undefined,
    wspTemplateId: ctx.wspTemplateId ? String(ctx.wspTemplateId) : undefined,
    blankDocument: ctx.blankDocument,
    sourceOutline: ctx.sourceOutline,
  });
}

/** The active templateId stored on OmManualDraft.templateId for a resolved outline. */
export function activeTemplateId(locked: LockedSession): string {
  if (locked.kind === 'PCN') return 'pcn';
  if (locked.kind === 'WSP') return locked.wspTemplateId || 'issued';
  if (locked.division === 'TRT') return locked.wetTemplateId || 'issued';
  if (locked.division === 'ENG') return locked.psTemplateId || locked.wetTemplateId || 'blank';
  return locked.psTemplateId || 'issued';
}

export function sessionIsHousing(locked: LockedSession): boolean {
  return (locked.division === 'PS' || locked.division === 'FB') && isPsHousingUnit(locked.psTemplateId);
}
