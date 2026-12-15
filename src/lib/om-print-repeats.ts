// Custom sections print leaves out because their text repeats a template section's text. They never print, so they
// take no number on any surface (displaySectionNumbers); the editor still paints them, unnumbered, to edit.
import { type MediaMap, getMedia, sectionTextBoxes } from './om-media';
import { isSoloPage } from './om-custom-buckets';
import type { FixedSection } from './om-template';

export function normBody(text: string): string {
  return String(text || '')
    .replace(/\{[^}]*\}/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function sectionHasMedia(mediaMap: MediaMap, key: string, ignoreLegend = false): boolean {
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

type RepeatCandidate = { id: string; content?: string; box?: boolean; page?: boolean; level?: number; sectionNum?: string; unlockedFrom?: string };

/**
 * Ids of the custom sections whose text repeats a shown template section's text (40+ characters, no media of their
 * own). `fixed` is the shown template list. A template section made movable still counts, by its saved text, so a
 * copy it repeated stays out of print; its added copy (unlockedFrom) is that section and always prints.
 */
export function printRepeatedCustomIds(
  customs: RepeatCandidate[],
  fields: Record<string, string>,
  fixed: FixedSection[],
  mediaMap: MediaMap
): Set<string> {
  const ids = [...fixed.map(([id]) => id), ...customs.flatMap((s) => (s.unlockedFrom ? [s.unlockedFrom] : []))];
  const fixedText = new Set(ids.map((id) => normBody(fields[id] || '')).filter((t) => t.length >= 40));
  const out = new Set<string>();
  if (!fixedText.size) return out;
  customs.forEach((s) => {
    if (isSoloPage(s as never) || s.unlockedFrom) return;
    if (sectionHasMedia(mediaMap, s.id)) return;
    const mine = normBody(s.content || '');
    if (mine.length >= 40 && fixedText.has(mine)) out.add(s.id);
  });
  return out;
}

/**
 * Custom sections below level 1 that print leaves out because their text repeats a shown template section's. No book
 * text means none (edits plan on today's numbering).
 */
export function notPrintedCustoms(opts: {
  fixed: FixedSection[];
  hiddenIds?: string[];
  customs: RepeatCandidate[];
  fields?: Record<string, string>;
  mediaMap?: MediaMap;
}): Set<string> {
  if (!opts.fields) return new Set();
  const hidden = new Set(opts.hiddenIds || []);
  opts.customs.forEach((s) => s.unlockedFrom && hidden.delete(s.unlockedFrom));
  return printRepeatedCustomIds(
    opts.customs.filter((s) => s.level !== 1 && !s.box),
    opts.fields,
    opts.fixed.filter(([id]) => !hidden.has(id)),
    opts.mediaMap || {}
  );
}
