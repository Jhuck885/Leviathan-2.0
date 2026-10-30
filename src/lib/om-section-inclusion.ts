/**
 * One outline / inclusion rule for canvas TOC, nav, print TOC, and print body.
 *
 * VERT standing rule: every section heading shows in the body. An empty fixed
 * section still emits its heading (normal style and spacing); TOC and nav list
 * the same numbers. Hidden overrides still suppress a section everywhere.
 *
 * If a template ever needs to differ, that is a template setting with this
 * shared default — never a projectType check in the inclusion path.
 */
import { type MediaMap, getMedia, sectionTextBoxes } from './om-media';
import { keepFieldText } from './om-rich-text';
import { FTX_STANDARD_VERBIAGE } from './om-presets/ftx-standard-verbiage';
import { WET_STANDARD_VERBIAGE } from './om-presets/wet-standard-verbiage';
import { isWspDocType } from './om-template-wsp';

export type OutlineInclusion = {
  fields: Record<string, string>;
  mediaMap: MediaMap;
  projectType: string;
  documentNumber?: string;
  docType?: string;
};

const LEGACY_PACK_NOTE_MARKER =
  'Manufacturer and component documentation for this section is provided as an attached PDF pack';

function isPackBodyField(id: string): boolean {
  return /^s(6|7|8|9|10|11)$/.test(id);
}

function stripLegacyPackNote(text: string): string {
  const t = (text || '').trim();
  if (!t) return '';
  if (t.includes(LEGACY_PACK_NOTE_MARKER)) return '';
  return t;
}

function sessionIsWsp(inclusion: OutlineInclusion): boolean {
  if (isWspDocType(inclusion.docType || '')) return true;
  return /(?:-|\u2013|\u2014)WSP(?:-|\u2013|\u2014)/i.test(String(inclusion.documentNumber || ''));
}

function sessionIsCp(inclusion: OutlineInclusion): boolean {
  if (String(inclusion.projectType || '').toUpperCase() === 'CP') return true;
  return /MCI[-\u2013\u2014]CP[-\u2013\u2014]/i.test(String(inclusion.documentNumber || ''));
}

/** Media that would accompany a section in print (figures, tables, plates, text boxes). */
export function sectionHasOutlineMedia(
  mediaMap: MediaMap,
  key: string,
  ignoreLegend = false
): boolean {
  const m = getMedia(mediaMap, key);
  return !!(
    m.images.length ||
    m.tables.length ||
    m.alerts.length ||
    (m.pdfs && m.pdfs.length) ||
    (m.hmiPlates && m.hmiPlates.length) ||
    (!ignoreLegend && m.safetyLegend === true) ||
    sectionTextBoxes(m).some((box) => (box.content || '').trim())
  );
}

/**
 * Printable body text for a fixed field — mirrors getVal in om-document-html
 * (without the hidden short-circuit; callers filter hidden separately).
 */
export function printableFieldText(id: string, inclusion: OutlineInclusion): string {
  const fields = inclusion.fields || {};
  const hasKey = Object.prototype.hasOwnProperty.call(fields, id);
  const raw = keepFieldText(fields[id] || '');
  const wsp = sessionIsWsp(inclusion);
  const isCp = sessionIsCp(inclusion);
  const type = String(inclusion.projectType || '').toUpperCase();
  const isPs = type === 'PS';
  const isTrt = type === 'TRT';

  if (isPackBodyField(id) && !isCp) {
    if (!raw) return '';
    return stripLegacyPackNote(raw);
  }
  if (raw) return raw;
  if (hasKey || wsp || isCp) return '';
  if (isPs) return keepFieldText(FTX_STANDARD_VERBIAGE[id] || '');
  if (isTrt) return keepFieldText(WET_STANDARD_VERBIAGE[id] || '');
  return '';
}

/**
 * Shared default: every fixed section emits its heading in print / TOC / nav.
 * Hidden is handled by callers via isHidden. No projectType empty-gate.
 */
export function fixedSectionEmitsHeading(
  id: string,
  inclusion: OutlineInclusion,
  opts?: { ignoreLegend?: boolean }
): boolean {
  void id;
  void inclusion;
  void opts;
  return true;
}

/** Major body ids (s1, s2, …) are outline rows like any other fixed id. */
export function isMajorBodyFieldId(id: string): boolean {
  return /^s\d+$/.test(id);
}

/**
 * Whether a fixed outline row (TOC/nav) should be listed.
 * Shared default matches print: emit unless the caller already filtered hidden.
 * When inclusion is omitted, keep the row (legacy callers).
 */
export function includeFixedInOutline(
  id: string | undefined,
  inclusion: OutlineInclusion | undefined | null
): boolean {
  if (!id) return true;
  if (id.startsWith('parent:')) return true;
  if (!inclusion) return true;
  return fixedSectionEmitsHeading(id, inclusion);
}
