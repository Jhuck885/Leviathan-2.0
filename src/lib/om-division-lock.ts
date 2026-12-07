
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

function savedDivision(projectType: string | null | undefined): DivisionCode | '' {
  const t = String(projectType || '').trim().toUpperCase();
  if (t === 'PS' || t === 'TRT' || t === 'CP' || t === 'FB' || t === 'ENG') return t;
  return '';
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
 * The document number's division is the register row and the print brand. The section skeleton
 * comes from the stored template ids, never from that number. A stored PS id and no WET id is the
 * PS skeleton on any number. FB already reads that skeleton and keeps the FB label, so filling in
 * its default ps-go-by id does not rewrite the book's identity. A real WET book carries a wet
 * template id, so it stays WET.
 * A copied book (sourceOutline) keeps its saved division when that division's template is what
 * was stored. A leftover wet id on a real PS book is unchanged: the PS id is what the skeleton uses
 * only when no wet id is stored.
 */
function outlineDivision(
  opts: {
    projectType?: string | null;
    wetTemplateId?: string | null;
    psTemplateId?: string | null;
    blankDocument?: unknown;
    /** Set on an exact copy. A leaked last-opened context does not carry it, so the number still locks that context. */
    sourceOutline?: unknown;
  },
  numberDivision: DivisionCode
): DivisionCode {
  const saved = savedDivision(opts.projectType);
  const rawWet = String(opts.wetTemplateId || '');
  const rawPs = String(opts.psTemplateId || '');
  const wet = explicitWetOutline(rawWet);
  const ps = explicitPsOutline(rawPs);
  const cp = !!rawPs && rawPs !== 'blank' && isCpTemplateId(rawPs);
  const userPs = isUserTemplateId(rawPs);
  const copied = opts.sourceOutline === true || opts.sourceOutline === 'true' || opts.sourceOutline === 1;

  const blank = rawPs === 'blank' || rawWet === 'blank' || truthyBlank(opts.blankDocument);
  if (copied && saved && saved !== numberDivision) {
    if (saved === 'TRT' && (wet || blank)) return 'TRT';
    if (saved === 'CP' && (cp || userPs || blank)) return 'CP';
    if (saved === 'ENG' && (blank || userPs)) return 'ENG';
    if ((saved === 'PS' || saved === 'FB') && (ps || userPs || blank) && numberDivision !== 'PS' && numberDivision !== 'FB') {
      return saved;
    }
  }

  // Stored template ids, not the number. No wet id and a PS id is the PS skeleton.
  // FB already reads that same skeleton, and its stored division stays FB so opening an FB
  // book does not rewrite its identity to PS after the default ps-go-by id is filled in.
  if (!wet && ps) return saved === 'FB' ? 'FB' : 'PS';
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
  const numberDivision = wetByTemplate(opts.projectType, opts.documentNumber, rawWet)
    ? 'TRT'
    : lockDivision(opts.projectType, opts.documentNumber);
  const division = outlineDivision({ ...opts, sourceOutline: opts.sourceOutline }, numberDivision);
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
