/**
 * One numbering path for major section headings (body/canvas/print and TOC).
 * Display densifies via reflowSectionNumbers so gapped stored maps (RO-preset,
 * WSP) paint as contiguous majors — same as historical print heal — while load
 * and persistence stay pure (stored maps are never written on open).
 */
import {
  builderExtraMajors,
  canvasMajors,
  customsForCustomOnlyStep,
  majorOfSectionNum,
} from '@/lib/om-custom-buckets';
import {
  displaySectionNum,
  reflowSectionNumbers,
  type NumberOverrides,
} from '@/lib/om-section-numbering';
import { majorBodyFieldId, type OmTemplateBundle } from '@/lib/om-template';
import {
  buildEffectiveToc,
  isHidden,
  resolveSectionTitle,
  type SectionOverrides,
} from '@/lib/om-section-overrides';
import type { CustomSection } from '@/components/OmSectionInsert';
import { compareSectionNums } from '@/lib/om-section-numbering';
import { isSoloPage } from '@/lib/om-custom-buckets';

export type MajorHeading = {
  /** Display number with .0 for majors (e.g. "4.0"). */
  num: string;
  title: string;
  /** Template major index, or custom bucket for customOnly steps. */
  major: number;
  customOnly: boolean;
  /** Shown major digit after densify (canvasMajors `shown`). */
  shown: number;
};

export type MajorHeadingInput = {
  tpl: Pick<
    OmTemplateBundle,
    'fixed' | 'sectionGroups' | 'majorTitles' | 'parentHeadings' | 'officialToc' | 'majorSectionCount'
  >;
  customSections: Record<number, CustomSection[]>;
  sectionOverrides: SectionOverrides;
};

export type DisplayDensified = {
  numbers: NumberOverrides;
  customs: CustomSection[];
  /** Customs re-bucketed under their home major (pre-refile). */
  customSections: Record<number, CustomSection[]>;
};

/**
 * Display-time densify of stored numbers + customs. Does not mutate stored state;
 * callers that persist must keep the raw map.
 */
export function displayDensifiedFromState(input: MajorHeadingInput): DisplayDensified {
  const { tpl, customSections, sectionOverrides } = input;
  const home = new Map<string, number>();
  Object.entries(customSections || {}).forEach(([k, list]) => {
    const bucket = parseInt(k, 10) || 0;
    (list || []).forEach((s) => home.set(s.id, bucket));
  });
  const healed = reflowSectionNumbers(
    tpl.fixed,
    Object.values(customSections || {}).flat(),
    sectionOverrides.numbers || {},
    sectionOverrides.hidden || [],
    tpl.parentHeadings || {}
  );
  const buckets: Record<number, CustomSection[]> = {};
  healed.customs.forEach((s) => {
    const major = home.has(s.id)
      ? (home.get(s.id) as number)
      : parseInt(String(s.sectionNum).split('.')[0], 10) || 0;
    if (!buckets[major]) buckets[major] = [];
    buckets[major].push(s);
  });
  return {
    numbers: healed.numberOverrides,
    customs: healed.customs,
    customSections: buckets,
  };
}

/** Print/canvas emit step: template major or intercalated custom-only bucket. */
export type MajorEmitStep =
  | { kind: 'template'; templateMajor: number; sort: number; tie: number }
  | { kind: 'custom'; bucket: number; shown: number; sort: number; tie: number };

/**
 * Ordered emit steps after display densify. Uses 1..majorSectionCount so WSP gap
 * compression can print empty phantom slots (e.g. TRT blank "Section 7") next to
 * densified neighbors (s8→7). Phantom slots not in sectionGroups are skipped when
 * an L1 custom already occupies that bucket — otherwise gap customs double-print.
 * Intercalated custom L1s always get their own step (SECTION 4.0).
 */
export function majorEmitStepsFromState(input: MajorHeadingInput): MajorEmitStep[] {
  const densified = displayDensifiedFromState(input);
  const { tpl, sectionOverrides } = input;
  const numbers = densified.numbers;
  const customSections = densified.customSections;
  const overrides = { ...sectionOverrides, numbers };
  const realTemplateMajors = new Set(tpl.sectionGroups.map((g) => g.major));
  const hasL1Custom = (bucket: number) =>
    (customSections[bucket] || []).some((s) => !isSoloPage(s) && !s.box && s.level === 1);
  const visibleTemplateMajors: number[] = [];
  for (let n = 1; n <= tpl.majorSectionCount; n++) {
    if (isHidden(majorBodyFieldId(n), overrides)) continue;
    // Phantom (no fixed L1): keep for freeze empty slots; drop when a custom fills the gap.
    if (!realTemplateMajors.has(n) && hasL1Custom(n)) continue;
    visibleTemplateMajors.push(n);
  }
  const shownOfTemplate = (n: number) =>
    majorOfSectionNum((numbers[majorBodyFieldId(n)] || '').trim() || String(n), n);
  const steps: MajorEmitStep[] = [];
  const visibleSet = new Set(visibleTemplateMajors);
  visibleTemplateMajors.forEach((n) => {
    steps.push({ sort: shownOfTemplate(n), tie: n * 2, kind: 'template', templateMajor: n });
  });
  Object.entries(customSections).forEach(([k, list]) => {
    const bucket = parseInt(k, 10) || 0;
    if (bucket < 1) return;
    const l1s = (list || []).filter((s) => !isSoloPage(s) && !s.box && s.level === 1);
    if (!l1s.length) return;
    l1s.forEach((s) => {
      const shown = majorOfSectionNum(s.sectionNum, bucket);
      if (shown < 1) return;
      const tShown = shownOfTemplate(bucket);
      if (
        visibleSet.has(bucket) &&
        (shown === tShown || (shown === bucket && tShown <= bucket))
      ) {
        return;
      }
      if (steps.some((x) => x.kind === 'custom' && x.bucket === bucket && x.shown === shown)) return;
      steps.push({ sort: shown, tie: bucket * 2 + 1, kind: 'custom', bucket, shown });
    });
  });
  Object.keys(customSections)
    .map((k) => parseInt(k, 10))
    .filter((n) => Number.isFinite(n) && n > 0 && !visibleSet.has(n))
    .forEach((bucket) => {
      if (steps.some((s) => s.kind === 'custom' && s.bucket === bucket)) return;
      const list = customSections[bucket] || [];
      if (!list.some((s) => !isSoloPage(s))) return;
      const shown =
        majorOfSectionNum(
          list.find((s) => s.level === 1 && !isSoloPage(s))?.sectionNum || String(bucket),
          bucket
        ) || bucket;
      steps.push({ sort: shown, tie: bucket * 2 + 1, kind: 'custom', bucket, shown });
    });
  return steps.sort(
    (a, b) => compareSectionNums(String(a.sort), String(b.sort)) || a.tie - b.tie
  );
}

/**
 * Ordered major headings as canvas/print paint them, using display-densified numbers.
 * TOC major rows must match this list (same function → cannot disagree).
 */
export function majorHeadingsFromState(input: MajorHeadingInput): MajorHeading[] {
  const densified = displayDensifiedFromState(input);
  const { tpl, sectionOverrides } = input;
  const numbers = densified.numbers;
  const customSections = densified.customSections;
  const hidden = sectionOverrides.hidden || [];
  const isHiddenMajor = (m: number) => hidden.includes(majorBodyFieldId(m));
  // 1..majorSectionCount keeps WSP phantom empty slots for freeze; builderExtraMajors
  // still intercalates gap customs. Phantom+custom double-print is handled in emit steps.
  const groupMajors = Array.from({ length: tpl.majorSectionCount }, (_, i) => i + 1);
  const extra = builderExtraMajors(customSections, tpl, hidden);
  const steps = canvasMajors(groupMajors, isHiddenMajor, extra, {
    numberOverrides: numbers,
    customSections,
  });
  const out: MajorHeading[] = [];
  for (const step of steps) {
    if (step.customOnly) {
      const list = customsForCustomOnlyStep(customSections[step.major] || [], step.shown);
      const l1 =
        list.find((s) => s.level === 1 && !s.box && !s.page) ||
        list.find((s) => s.level === 1);
      // Keep the step even with no L1 — print emitExtraMajor still paints "Section N".
      const shown = (l1?.sectionNum || String(step.shown || step.major)).replace(/\.0$/, '');
      out.push({
        num: displaySectionNum(shown),
        title: String(l1?.title || `Section ${shown}`),
        major: step.major,
        customOnly: true,
        shown: step.shown ?? (parseInt(shown, 10) || step.major),
      });
      continue;
    }
    const majorId = majorBodyFieldId(step.major);
    const raw = (numbers[majorId] || '').trim() || String(step.major);
    const title = resolveSectionTitle(
      majorId,
      tpl.majorTitles[step.major] || `Section ${step.major}`,
      { ...sectionOverrides, numbers }
    );
    const tShown = parseInt(raw.replace(/\.0$/, '').split('.')[0], 10) || step.major;
    const absorbed = (customSections[step.major] || []).find((s) => {
      if (s.level !== 1 || s.box || s.page) return false;
      const customMaj = parseInt(String(s.sectionNum).replace(/\.0$/, '').split('.')[0], 10) || 0;
      return customMaj === tShown || (customMaj === step.major && tShown <= step.major);
    });
    out.push({
      num: displaySectionNum(raw),
      title: absorbed ? String(absorbed.title || title) : title,
      major: step.major,
      customOnly: false,
      shown: step.shown ?? tShown,
    });
  }
  return out;
}

/** Major-level TOC nums from the same densified overrides (must match majorHeadingsFromState nums). */
export function majorTocHeadingsFromState(input: MajorHeadingInput): { num: string; title: string }[] {
  const densified = displayDensifiedFromState(input);
  const toc = buildEffectiveToc(
    input.tpl.officialToc,
    input.tpl.fixed,
    { ...input.sectionOverrides, numbers: densified.numbers },
    densified.customSections
  );
  return toc
    .filter((e) => e.level === 1)
    .map((e) => ({ num: displaySectionNum(String(e.num).replace(/\.0$/, '')), title: e.title }));
}
