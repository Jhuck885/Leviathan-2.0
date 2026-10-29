/**
 * Structural AutoSave gate: compare the full persistable draft snapshot to the
 * loaded baseline. Dirtiness is not a heuristic of a few fields — any persistable
 * change vs the open snapshot may save; identity means no AutoSave POST.
 */
import { rebucketCustomSections } from '@/lib/om-custom-buckets';
import { mediaMapForDraftSave, type MediaMap } from '@/lib/om-media';
import { stableNumberOverridesJson } from '@/lib/om-section-numbering';
import type { SectionOverrides } from '@/lib/om-section-overrides';
import type { CustomSection } from '@/components/OmSectionInsert';

export type PersistableDraftSlice = {
  fields: Record<string, string>;
  customSections: Record<number, CustomSection[]>;
  sectionOverrides: SectionOverrides;
  cover: unknown;
  revisionRows: unknown[];
  mediaMap: MediaMap;
  /** ctx fields that round-trip on save (not ephemeral UI). */
  ctxPersist?: Record<string, unknown>;
};

function stableJson(value: unknown): string {
  return JSON.stringify(value, (_k, v) => {
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      return Object.fromEntries(
        Object.entries(v as Record<string, unknown>).sort(([a], [b]) =>
          a < b ? -1 : a > b ? 1 : 0
        )
      );
    }
    return v;
  });
}

function coverForPersist(cover: unknown): Record<string, unknown> {
  const src = cover && typeof cover === 'object' ? { ...(cover as Record<string, unknown>) } : {};
  // Empty data-url noise must not trip AutoSave on open.
  if (String(src.systemImageDataUrl || '').length < 32) delete src.systemImageDataUrl;
  return src;
}

/** Canonical bytes AutoSave / Save Draft would send for the mutable book body. */
export function persistableDraftFingerprint(slice: PersistableDraftSlice): string {
  const numbers = slice.sectionOverrides?.numbers || {};
  const overrides = {
    ...slice.sectionOverrides,
    numbers: JSON.parse(stableNumberOverridesJson(numbers)) as Record<string, string>,
  };
  return stableJson({
    fields: slice.fields || {},
    customSections: rebucketCustomSections(slice.customSections || {}),
    sectionOverrides: overrides,
    cover: coverForPersist(slice.cover),
    revisionRows: slice.revisionRows || [],
    mediaMap: mediaMapForDraftSave(slice.mediaMap || {}),
    ctxPersist: slice.ctxPersist || {},
  });
}

export function persistableDraftsEqual(a: PersistableDraftSlice, b: PersistableDraftSlice): boolean {
  return persistableDraftFingerprint(a) === persistableDraftFingerprint(b);
}
