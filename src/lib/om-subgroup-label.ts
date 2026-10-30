/**
 * Builder subgroup header labels (the gray bars under each major).
 *
 * Template SECTION_GROUPS keep baked-in numbers in `label` ("1.7 Warranty…",
 * "2.1 – 2.6 Installation") for stable title extraction. Those numbers are never
 * rendered: every UI surface builds the shown text from the same densified
 * numbering as TOC/print (displayOverrides / resolveSectionNum) plus a title
 * with the template number stripped.
 */
import { displaySectionNum } from './om-section-numbering';

/** En/em/minus/hyphen dashes used in template range labels. */
const RANGE_RE = /^(\d+(?:\.\d+)*)\s*[–—−-]\s*(\d+(?:\.\d+)*)\s+(.+)$/u;
const NUM_TITLE_RE = /^(\d+(?:\.\d+)*)\s+(.+)$/;

export type SubGroupLike = {
  key: string;
  label: string;
  fields: readonly (readonly [string, string] | [string, string])[];
};

/** True when the template label is a first–last range ("2.1 – 2.6 Installation"). */
export function isRangeSubGroupLabel(label: string): boolean {
  return RANGE_RE.test(String(label || '').trim());
}

/**
 * Title only — never the baked-in template number(s). Prefers parentHeadings[key],
 * then strips a range or leading section number from the template label.
 */
export function subgroupTitleOnly(
  label: string,
  key: string,
  parentHeadings?: Record<string, string> | null
): string {
  const k = String(key || '').trim();
  const fromParent = (parentHeadings?.[k] || '').trim();
  if (fromParent) return fromParent;
  const raw = String(label || '').trim();
  if (!raw) return raw;
  const range = raw.match(RANGE_RE);
  if (range) return range[3].trim();
  if (k) {
    const byKey = raw.replace(new RegExp('^' + k.replace(/\./g, '\\.') + '\\s+'), '').trim();
    if (byKey && byKey !== raw) return byKey;
  }
  const m = raw.match(NUM_TITLE_RE);
  if (m) return m[2].trim();
  return raw;
}

/**
 * Strip a leading section number from a field/group template label so it can be
 * used as a title without double-numbering ("1.7.1 Limitation…" → "Limitation…").
 */
export function titleFromTemplateLabel(label: string, templateNum?: string): string {
  const raw = String(label || '').trim();
  if (!raw) return raw;
  if (templateNum) {
    const byNum = raw
      .replace(new RegExp('^' + String(templateNum).replace(/\./g, '\\.') + '\\s+'), '')
      .trim();
    if (byNum && byNum !== raw) return byNum;
  }
  const m = raw.match(NUM_TITLE_RE);
  return m ? m[2].trim() : raw;
}

export type DisplaySubGroupLabelInput = {
  key: string;
  label: string;
  /** Visible (non-hidden) fields in document order, with their template numbers. */
  visibleFields: readonly { id: string; templateNum: string }[];
  /**
   * Densified display number for a subgroup key (leaf '1.6' → '1.5', parent '1.7' → '1.5').
   * Must be resolveParentNum (or equivalent over the densified map) — never raw template /
   * parentSlotId-only fallback, which leaves leaf bars stale after mid-section delete.
   */
  displayForTemplateKey: (templateNum: string) => string;
  /** Densified display number for a fixed field id. */
  displayForField: (id: string, templateNum: string) => string;
  parentHeadings?: Record<string, string> | null;
};

/**
 * Gray-bar header text for a subgroup. Matches TOC/print densified numbers.
 * Range groups use first–last of the visible fields' densified numbers.
 */
export function displaySubGroupLabel(input: DisplaySubGroupLabelInput): string {
  const title = subgroupTitleOnly(input.label, input.key, input.parentHeadings);
  if (isRangeSubGroupLabel(input.label) && input.visibleFields.length > 0) {
    const nums = input.visibleFields.map((f) => input.displayForField(f.id, f.templateNum));
    const first = nums[0];
    const last = nums[nums.length - 1];
    if (first === last) return `${displaySectionNum(first)} ${title}`.trim();
    return `${displaySectionNum(first)} – ${displaySectionNum(last)} ${title}`.trim();
  }
  const num = input.displayForTemplateKey(input.key);
  return `${displaySectionNum(num)} ${title}`.trim();
}
