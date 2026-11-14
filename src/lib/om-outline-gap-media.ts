/**
 * Outline-gap media absorb (display-only).
 *
 * Some templates (WSP) omit a template major from sectionGroups (gap at 7).
 * Densify then shows the next real major (Hardware s8) as that number (7.0).
 * Stock attachment indexes historically keyed media as s7 on the gap. Print and
 * canvas must show that media under the densified owner — never emit a phantom
 * gap heading, and never write the remap back to stored mediaMap on open.
 */
import { majorOfSectionNum } from '@/lib/om-custom-buckets';
import {
  getMedia,
  type MediaMap,
  type SectionMedia,
} from '@/lib/om-media';
import { majorBodyFieldId, type OmTemplateBundle } from '@/lib/om-template';
import type { NumberOverrides } from '@/lib/om-section-numbering';

export type GapTpl = Pick<OmTemplateBundle, 'sectionGroups' | 'majorSectionCount'>;

/** Template majors in 1..majorSectionCount that are not in sectionGroups. */
export function outlineGapMajors(tpl: GapTpl): number[] {
  const real = new Set(tpl.sectionGroups.map((g) => g.major));
  const gaps: number[] = [];
  for (let n = 1; n <= tpl.majorSectionCount; n++) {
    if (!real.has(n)) gaps.push(n);
  }
  return gaps;
}

/**
 * Field id of the real (sectionGroups) L1 whose densified shown number equals `shown`.
 * WSP: gap 7 → Hardware s8 when densify shows s8 as 7.
 */
export function densifiedOwnerFieldId(
  tpl: GapTpl,
  shown: number,
  numbers: NumberOverrides
): string | null {
  // Prefer explicit densified overrides when any L1 number is set.
  const hasOverrides = tpl.sectionGroups.some(
    (g) => !!(numbers[majorBodyFieldId(g.major)] || '').trim()
  );
  if (hasOverrides) {
    for (const g of tpl.sectionGroups) {
      const id = majorBodyFieldId(g.major);
      const raw = (numbers[id] || '').trim() || String(g.major);
      if (majorOfSectionNum(raw, g.major) === shown) return id;
    }
    return null;
  }
  // Pristine densify: shown = templateMajor − count(gaps < templateMajor).
  // WSP gap 7 → Hardware (template 8) shows as 7.
  const gaps = outlineGapMajors(tpl);
  for (const g of tpl.sectionGroups) {
    const gapsBefore = gaps.filter((x) => x < g.major).length;
    if (g.major - gapsBefore === shown) return majorBodyFieldId(g.major);
  }
  return null;
}

function mediaHasPayload(m: SectionMedia): boolean {
  return !!(
    (m.images && m.images.length) ||
    (m.tables && m.tables.length) ||
    (m.alerts && m.alerts.length) ||
    (m.pdfs && m.pdfs.length) ||
    (m.hmiPlates && m.hmiPlates.length) ||
    (m.textBoxes && m.textBoxes.length)
  );
}

function concatMedia(a: SectionMedia, b: SectionMedia): SectionMedia {
  const byId = <T extends { id: string }>(xs: T[] | undefined, ys: T[] | undefined): T[] => {
    const out = [...(xs || [])];
    for (const y of ys || []) {
      if (!out.some((x) => x.id === y.id)) out.push(y);
    }
    return out;
  };
  const textBoxes = byId(a.textBoxes, b.textBoxes);
  const blockOrder = [...(a.blockOrder || []), ...(b.blockOrder || [])].filter(
    (ref, i, arr) => arr.findIndex((r) => r.kind === ref.kind && r.id === ref.id) === i
  );
  // #154 imagesJoined: owner (a) wins when defined; else gap (b).
  const imagesJoined =
    a.imagesJoined !== undefined ? a.imagesJoined : b.imagesJoined !== undefined ? b.imagesJoined : undefined;
  return {
    images: byId(a.images, b.images),
    tables: byId(a.tables, b.tables),
    alerts: byId(a.alerts, b.alerts),
    pdfs: byId(a.pdfs, b.pdfs),
    hmiPlates: byId(a.hmiPlates, b.hmiPlates),
    ...(textBoxes.length ? { textBoxes } : {}),
    ...(blockOrder.length ? { blockOrder } : {}),
    ...(a.bodyAlign && a.bodyAlign !== 'left'
      ? { bodyAlign: a.bodyAlign }
      : b.bodyAlign && b.bodyAlign !== 'left'
        ? { bodyAlign: b.bodyAlign }
        : {}),
    ...(a.pageFlow || b.pageFlow ? { pageFlow: a.pageFlow || b.pageFlow } : {}),
    ...(imagesJoined === true ? { imagesJoined: true } : imagesJoined === false ? { imagesJoined: false } : {}),
    ...(a.startOnNewPage === true || b.startOnNewPage === true ? { startOnNewPage: true } : {}),
  };
}

/**
 * Pure display remap: media on outline-gap keys (sN) merges into the densified
 * owner of shown number N; gap keys are cleared in the returned map.
 * Does not mutate `mediaMap`. Callers must not persist the result on open.
 */
export function absorbOutlineGapMedia(
  mediaMap: MediaMap,
  tpl: GapTpl,
  numbers: NumberOverrides
): MediaMap {
  const gaps = outlineGapMajors(tpl);
  if (!gaps.length) return mediaMap;

  let changed = false;
  const out: MediaMap = { ...mediaMap };

  for (const gap of gaps) {
    const gapId = majorBodyFieldId(gap);
    const gapMedia = getMedia(mediaMap, gapId);
    if (!mediaHasPayload(gapMedia)) continue;
    const ownerId = densifiedOwnerFieldId(tpl, gap, numbers);
    if (!ownerId || ownerId === gapId) continue;
    const ownerMedia = getMedia(out, ownerId);
    out[ownerId] = concatMedia(ownerMedia, gapMedia);
    delete out[gapId];
    changed = true;
  }

  return changed ? out : mediaMap;
}

/**
 * For new-book seeding: move index tables keyed on outline gaps onto densified
 * owners (pristine densify = reflow identity for missing majors via numbers map).
 */
export function remapSeedIndexesOffGaps(
  mediaMap: MediaMap,
  tpl: GapTpl,
  numbers: NumberOverrides
): MediaMap {
  return absorbOutlineGapMedia(mediaMap, tpl, numbers);
}

/**
 * Shared media-change write path (not open).
 *
 * When the edited key is the densified owner of an outline gap that still holds
 * media in storage, persist `media` (the view/edited list) under the owner and
 * clear the gap key in the same map update. Chosen over routing ops back to the
 * gap key so new books and edits converge on the owner key (Hardware s8) and
 * print absorb of an empty gap stays the identity.
 *
 * Open must never call this — absorb remains display-only until the first edit.
 */
export function applyMediaChangeMaterializingGaps(
  prev: MediaMap,
  key: string,
  media: SectionMedia,
  tpl: GapTpl,
  numbers: NumberOverrides
): MediaMap {
  const out: MediaMap = { ...prev, [key]: media };
  for (const gap of outlineGapMajors(tpl)) {
    const gapId = majorBodyFieldId(gap);
    if (gapId === key) continue;
    const ownerId = densifiedOwnerFieldId(tpl, gap, numbers);
    if (ownerId !== key) continue;
    if (!mediaHasPayload(getMedia(prev, gapId))) continue;
    delete out[gapId];
  }
  return out;
}
