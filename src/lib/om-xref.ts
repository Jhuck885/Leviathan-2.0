// Cross-references between sections: a {xref:<id>} token in rich text points at a
// section by its stable id. No number is stored; the visible text is computed.

import type { FixedSection } from './om-template';
import { isXrefId } from './om-rich-text';
import { type SectionOverrides, isHidden, resolveSectionTitle } from './om-section-overrides';
import {
  compareSectionNums,
  displaySectionNum,
  isParentBodyDuplicate,
  shownParentByTemplate,
  parentHasKids,
  parentSlotId,
  displaySectionNumbers,
} from './om-section-numbering';
import { isSoloPage } from './om-custom-buckets';
import { fieldIdFromSectionNum } from './om-parent-body';
import { pageAnchorNum } from './om-page-anchors';
import type { CustomSection } from '@/components/OmSectionInsert';

export const XREF_MISSING_TEXT = '[missing section reference]';

export type XrefTarget = { id: string; num: string; title: string; level: number };
export type XrefState = 'ok' | 'hidden' | 'missing';
export type XrefResolved = { state: XrefState; num: string; title: string; label: string };

export type XrefModel = {
  fixed: FixedSection[];
  customSections: Record<number, CustomSection[]>;
  overrides: SectionOverrides;
  parentHeadings: Record<string, string>;
  /** Custom sections print leaves out (notPrintedCustoms): they take no number here either. */
  notPrinted?: ReadonlySet<string>;
};

/** Link text for a target number, as the heading prints it ("Section 3.1", "Section 11.0"). */
export function xrefLabel(num: string): string {
  return 'Section ' + displaySectionNum(num);
}

/** Element id for a target; '_' is doubled and other characters outside [A-Za-z0-9-] become _hex. */
export function xrefAnchorId(id: string): string {
  return (
    'om-x-' +
    String(id).replace(/[^A-Za-z0-9-]/g, (c) => (c === '_' ? '__' : '_' + c.charCodeAt(0).toString(16)))
  );
}

function majorOf(num: string): number {
  return parseInt(String(num || '').split('.')[0], 10) || 0;
}

type Row = XrefTarget & { hidden: boolean; source: 'fixed' | 'parent' | 'custom' };

function collectRows(model: XrefModel): Row[] {
  const overrides = model.overrides;
  const hiddenIds = overrides.hidden || [];
  const customs = Object.values(model.customSections || {}).flat() as CustomSection[];
  const healed = displaySectionNumbers(model.fixed, customs, overrides.numbers || {}, hiddenIds, model.parentHeadings, model.notPrinted);
  const numbers = healed.numberOverrides;
  const shown = (id: string, fallback: string) => (numbers[id] || '').trim() || fallback;
  const rows: Row[] = [];
  const fixedNums = new Set(model.fixed.map(([, , n]) => n));
  const unlockedFrom = new Map(customs.filter((c) => c.unlockedFrom).map((c) => [c.id, c.unlockedFrom as string]));

  model.fixed.forEach(([id, level, templateNum, title]) => {
    const major = majorOf(templateNum);
    const num = level === 1 ? shown(id, String(major)) : shown(id, templateNum);
    rows.push({
      id,
      num,
      level,
      title: resolveSectionTitle(id, title, overrides),
      hidden: isHidden(id, overrides) || isHidden('s' + major, overrides),
      source: 'fixed',
    });
  });

  Object.entries(model.parentHeadings || {}).forEach(([templateNum, title]) => {
    if (fixedNums.has(templateNum)) return;
    const kids = model.fixed.filter(([, , n]) => n.startsWith(templateNum + '.'));
    if (!kids.length) return;
    const visible = kids.filter(([kid]) => !isHidden(kid, overrides));
    const held = parentHasKids(templateNum, model.fixed, new Set(hiddenIds), customs, numbers);
    const first = visible[0];
    const num = first
      ? shown(first[0], first[2]).split('.').slice(0, 2).join('.')
      : shown(parentSlotId(templateNum), templateNum);
    rows.push({
      id: parentSlotId(templateNum),
      num,
      level: 2,
      title: resolveSectionTitle(fieldIdFromSectionNum(templateNum), title, overrides),
      hidden: !held || isHidden('s' + majorOf(templateNum), overrides),
      source: 'parent',
    });
  });

  healed.customs.forEach((s) => {
    if (s.box || isSoloPage(s) || isParentBodyDuplicate(s, model.parentHeadings, shownParentByTemplate(model.parentHeadings, model.overrides?.numbers))) return;
    // Print leaves this section out and the numbering gives it no number: it is not a target, and a
    // reference already pointing at it reads as a missing section, as print writes it.
    const notPrinted = healed.unnumbered.has(s.id);
    rows.push({
      id: s.id,
      num: notPrinted ? '' : String(s.sectionNum),
      level: s.level,
      title: String(s.title || '').replace(/^\d+(?:\.\d+)*\s+/, '') || 'Untitled',
      hidden: notPrinted,
      source: 'custom',
    });
  });
  // A template section made movable answers to its own id through its added copy.
  rows.forEach((r, i) => {
    if (r.source !== 'fixed' || !isHidden(r.id, overrides)) return;
    const copy = rows.find((c) => c.source === 'custom' && unlockedFrom.get(c.id) === r.id);
    if (copy) rows[i] = { ...copy, id: r.id, source: 'fixed' };
  });
  return rows;
}

/**
 * The template parent heading (key of parentHeadings) that prints as displayNum, given
 * overrides with corrected numbers; null when no visible template parent prints there.
 */
export function templateParentForDisplay(
  displayNum: string,
  fixed: FixedSection[],
  overrides: SectionOverrides,
  parentHeadings: Record<string, string>,
  customs: { unlockedFrom?: string; sectionNum: string }[] = []
): string | null {
  const fixedNums = new Set(fixed.map(([, , n]) => n));
  for (const templateNum of Object.keys(parentHeadings || {})) {
    if (fixedNums.has(templateNum) || isHidden('s' + majorOf(templateNum), overrides)) continue;
    const first = fixed.find(([kid, , n]) => n.startsWith(templateNum + '.') && !isHidden(kid, overrides));
    const shown = first
      ? ((overrides.numbers?.[first[0]] || '').trim() || first[2]).split('.').slice(0, 2).join('.')
      : parentHasKids(templateNum, fixed, new Set(overrides.hidden || []), customs, overrides.numbers)
        ? (overrides.numbers?.[parentSlotId(templateNum)] || '').trim() || templateNum
        : null;
    if (shown === displayNum) return templateNum;
  }
  return null;
}

/**
 * Where a target sits on the builder canvas: the om-sec-<key> elements to try, in order, and the
 * canvas major that holds them (template major for built-in sections, bucket for custom ones).
 */
export function xrefCanvasSpot(id: string, model: XrefModel): { keys: string[]; major: number } | null {
  if (!isXrefId(id)) return null;
  const fixed = model.fixed.find(([fid]) => fid === id);
  const copy = fixed && isHidden(id, model.overrides)
    ? (Object.values(model.customSections || {}).flat() as CustomSection[]).find((c) => c.unlockedFrom === id)
    : undefined;
  if (copy) return xrefCanvasSpot(copy.id, model);
  if (fixed) return { keys: [id], major: majorOf(fixed[2]) };
  if (id.startsWith('parent:')) {
    const templateNum = id.slice('parent:'.length);
    const kids = model.fixed.filter(([, , n]) => n.startsWith(templateNum + '.')).map(([kid]) => kid);
    return { keys: [fieldIdFromSectionNum(templateNum), ...kids], major: majorOf(templateNum) };
  }
  for (const [bucket, list] of Object.entries(model.customSections || {})) {
    const s = (list || []).find((c) => c.id === id);
    // A full page shows next to the section it is placed at, not in its bucket.
    if (s && isSoloPage(s)) return { keys: [id], major: majorOf(pageAnchorNum(String(s.insertAfter || s.insertBefore || ''), Object.values(model.customSections || {}).flat() as CustomSection[])) };
    if (s) return { keys: [id], major: parseInt(bucket, 10) || 0 };
  }
  return null;
}

/** The full page a reference points at: its section was turned into a full page, so it prints no heading. */
export function xrefFullPage(id: string, model: XrefModel): { title: string } | null {
  if (!isXrefId(id)) return null;
  const s = (Object.values(model.customSections || {}).flat() as CustomSection[]).find((c) => c.id === id);
  return s && isSoloPage(s) ? { title: String(s.title || '').trim() } : null;
}

/** Visible sections a reference can point at, in section order (one per number; a custom section wins). */
export function listXrefTargets(model: XrefModel): XrefTarget[] {
  const rows = collectRows(model).filter((r) => !r.hidden);
  const byNum = new Map<string, Row>();
  rows.forEach((r) => {
    const prev = byNum.get(r.num);
    if (!prev || (r.source === 'custom' && prev.source !== 'custom')) byNum.set(r.num, r);
  });
  return [...byNum.values()]
    .sort((a, b) => compareSectionNums(a.num, b.num) || a.level - b.level)
    .map(({ id, num, title, level }) => ({ id, num, title, level }));
}

export function resolveXref(id: string, model: XrefModel): XrefResolved {
  const row = isXrefId(id) ? collectRows(model).find((r) => r.id === id) : undefined;
  if (!row) return { state: 'missing', num: '', title: '', label: 'Section ?' };
  return { state: row.hidden ? 'hidden' : 'ok', num: row.num, title: row.title, label: row.num ? xrefLabel(row.num) : 'Section ?' };
}

// ---- Export (print path) ----
// Body text emits <!--om-xref:ID--> and each heading emits <!--om-xh:N--> for the ids
// it stands for. User text is HTML-escaped, so it cannot produce either comment.

const XREF_PLACEHOLDER = /<!--om-xref:([A-Za-z0-9_.:-]{1,64})-->/g;
const HEADING_MARK = /<!--om-xh:(\d+)-->/g;

export function xrefPlaceholder(id: string): string {
  return `<!--om-xref:${id}-->`;
}

export function headingMark(index: number): string {
  return `<!--om-xh:${index}-->`;
}

/**
 * Resolves the export placeholders. A reference to a heading that was printed becomes an
 * internal link with that heading's number; any other reference (hidden, deleted, or not
 * in the PDF) prints as plain text with no anchor, so Chrome never writes a dead link.
 * With no references the markers are removed and the HTML is unchanged.
 */
export function resolveXrefPlaceholders(
  html: string,
  headings: { ids: string[]; num: string }[],
  linkColor: string
): string {
  const wanted = new Set<string>();
  for (const m of html.matchAll(XREF_PLACEHOLDER)) wanted.add(m[1]);
  const printed = new Map<string, string>();
  let out = html.replace(HEADING_MARK, (_m, n: string) => {
    const h = headings[Number(n)];
    if (!h) return '';
    let spans = '';
    h.ids.forEach((id) => {
      if (!wanted.has(id) || printed.has(id)) return;
      printed.set(id, h.num);
      spans += `<span id="${xrefAnchorId(id)}"></span>`;
    });
    return spans;
  });
  if (!wanted.size) return out;
  out = out.replace(XREF_PLACEHOLDER, (_m, id: string) => {
    const num = printed.get(id);
    if (num === undefined) return `<span class="om-xref-missing">${XREF_MISSING_TEXT}</span>`;
    return (
      `<a class="om-xref" href="#${xrefAnchorId(id)}" style="color:${linkColor};text-decoration:underline;">` +
      `${xrefLabel(num)}</a>`
    );
  });
  return out;
}

/** References in the export HTML that print as "[missing section reference]". */
export function countMissingXrefs(html: string): number {
  return (String(html || '').match(/class="om-xref-missing"/g) || []).length;
}

export function missingXrefNotice(count: number): string {
  if (!count) return '';
  return count === 1
    ? '1 cross-reference points to a section that is hidden, deleted or not printed. It prints as "[missing section reference]".'
    : `${count} cross-references point to sections that are hidden, deleted or not printed. They print as "[missing section reference]".`;
}
