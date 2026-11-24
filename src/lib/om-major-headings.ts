/**
 * One numbering path for major section headings (body/canvas/print and TOC).
 * Display densifies via reflowSectionNumbers so gapped stored maps (RO-preset,
 * WSP) paint as contiguous majors — same as historical print heal — while load
 * and persistence stay pure (stored maps are never written on open).
 */
import {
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
  /** Shown major digit after densify (emit step sort/shown). */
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
export type MajorEmitStep = (
  | { kind: 'template'; templateMajor: number; sort: number; tie: number }
  | { kind: 'custom'; bucket: number; shown: number; sort: number; tie: number }
) & {
  /** Other buckets whose sections are numbered under this step's major: they paint and print in its block. */
  also?: number[];
};

/**
 * Ordered emit steps after display densify. Template majors in sectionGroups only —
 * outline-gap phantoms (WSP 7) are never scheduled; their media is absorbed into
 * the densified owner at print/display (absorbOutlineGapMedia). Gap-bucket L1
 * customs still get their own custom step. Intercalated custom L1s always get
 * their own step (SECTION 4.0).
 */
export function majorEmitStepsFromState(input: MajorHeadingInput): MajorEmitStep[] {
  const densified = displayDensifiedFromState(input);
  const { tpl, sectionOverrides } = input;
  const numbers = densified.numbers;
  const customSections = densified.customSections;
  const overrides = { ...sectionOverrides, numbers };
  const realTemplateMajors = new Set(tpl.sectionGroups.map((g) => g.major));
  const visibleTemplateMajors: number[] = [];
  for (let n = 1; n <= tpl.majorSectionCount; n++) {
    if (isHidden(majorBodyFieldId(n), overrides)) continue;
    // Outline-gap phantoms (not in sectionGroups) never emit — media absorbed under densified owner.
    if (!realTemplateMajors.has(n)) continue;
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
      const list = customSections[bucket] || [];
      if (steps.some((s) => s.kind === 'custom' && s.bucket === bucket)) {
        // Sections numbered before the bucket's first added L1 (its template major hidden) have no
        // L1 step of their own. When another step already heads that major, they go in its block;
        // otherwise their major gets the same untitled step a bucket with no L1 gets. Either way
        // they print and paint under the numbers the TOC lists, under one heading per major.
        customsForCustomOnlyStep(list.filter((s) => !isSoloPage(s))).forEach((s) => {
          const shown = majorOfSectionNum(s.sectionNum, bucket);
          if (steps.some((x) => x.kind === 'custom' && x.bucket === bucket && x.shown === shown)) return;
          const holder = steps.find((x) => (x.kind === 'custom' ? x.shown : x.sort) === shown);
          if (holder) {
            if (!(holder.also || []).includes(bucket)) holder.also = [...(holder.also || []), bucket];
            return;
          }
          steps.push({ sort: shown, tie: bucket * 2 + 1, kind: 'custom', bucket, shown });
        });
        return;
      }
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
 * Canvas paint steps — same ordered emit path as print (majorEmitStepsFromState).
 * Replaces the deleted parallel canvasMajors logic.
 */
export type CanvasStep = { major: number; customOnly: boolean; shown: number; also?: number[] };

export function canvasStepsFromState(input: MajorHeadingInput): CanvasStep[] {
  return majorEmitStepsFromState(input).map((s) => {
    const step =
      s.kind === 'template'
        ? { major: s.templateMajor, customOnly: false, shown: s.sort }
        : { major: s.bucket, customOnly: true, shown: s.shown };
    return s.also ? { ...step, also: s.also } : step;
  });
}

/**
 * Ordered major headings as canvas/print paint them, driven by majorEmitStepsFromState
 * so canvas, TOC, and print cannot disagree on the outline.
 */
export function majorHeadingsFromState(input: MajorHeadingInput): MajorHeading[] {
  const densified = displayDensifiedFromState(input);
  const { tpl, sectionOverrides } = input;
  const numbers = densified.numbers;
  const customSections = densified.customSections;
  const out: MajorHeading[] = [];
  for (const step of majorEmitStepsFromState(input)) {
    if (step.kind === 'custom') {
      const list = customsForCustomOnlyStep(customSections[step.bucket] || [], step.shown);
      const l1 =
        list.find((s) => s.level === 1 && !s.box && !s.page) ||
        list.find((s) => s.level === 1);
      // Keep the step even with no L1 — print emitExtraMajor still paints "Section N".
      const shown = (l1?.sectionNum || String(step.shown || step.bucket)).replace(/\.0$/, '');
      out.push({
        num: displaySectionNum(shown),
        title: String(l1?.title || `Section ${shown}`),
        major: step.bucket,
        customOnly: true,
        shown: step.shown,
      });
      continue;
    }
    const major = step.templateMajor;
    const majorId = majorBodyFieldId(major);
    const raw = (numbers[majorId] || '').trim() || String(major);
    const title = resolveSectionTitle(
      majorId,
      tpl.majorTitles[major] || `Section ${major}`,
      { ...sectionOverrides, numbers }
    );
    const tShown = parseInt(raw.replace(/\.0$/, '').split('.')[0], 10) || major;
    const absorbed = (customSections[major] || []).find((s) => {
      if (s.level !== 1 || s.box || s.page) return false;
      const customMaj = parseInt(String(s.sectionNum).replace(/\.0$/, '').split('.')[0], 10) || 0;
      return customMaj === tShown || (customMaj === major && tShown <= major);
    });
    out.push({
      num: displaySectionNum(raw),
      title: absorbed ? String(absorbed.title || title) : title,
      major,
      customOnly: false,
      shown: step.sort,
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
    densified.customSections,
    input.tpl.parentHeadings
  );
  return toc
    .filter((e) => e.level === 1)
    .map((e) => ({ num: displaySectionNum(String(e.num).replace(/\.0$/, '')), title: e.title }));
}

/**
 * What a template major's Delete leaves behind (Delete hides template ids only): its added sections
 * (custom, non-box) stay in the book. `heading` names the one heading print then shows over them: an added
 * level-1 section that comes first (the TOC lists it, `listed`), or the untitled "Section n" stand-in (the TOC
 * does not list it). `under` is how many of them print under that heading, from print's own steps: all of them,
 * or, when an added level-1 section later opens its own major, the ones before it under the stand-in. When no
 * single heading is accurate (for example two added level-1 sections), `heading` is null.
 */
export function majorDeleteKeeps(
  input: MajorHeadingInput,
  major: number,
  hideIds: string[]
): { count: number; heading: string | null; listed: boolean; under: number } {
  const kept = (input.customSections[major] || []).filter((c) => !c.box);
  const count = kept.length;
  const none = { count, heading: null, listed: false, under: 0 };
  if (!count) return none;
  const after: MajorHeadingInput = {
    ...input,
    sectionOverrides: { ...input.sectionOverrides, hidden: [...(input.sectionOverrides?.hidden || []), ...hideIds] },
  };
  const heads = majorHeadingsFromState(after).filter((h) => h.customOnly && h.major === major);
  const bucket = (displayDensifiedFromState(after).customSections[major] || []).filter((c) => !c.box);
  if (!kept.every((c) => bucket.some((b) => b.id === c.id))) return none;
  const l1s = bucket.filter((c) => c.level === 1 && !c.page);
  const l1First =
    l1s.length === 0 ||
    (l1s.length === 1 && bucket.every((c) => c.id === l1s[0].id || compareSectionNums(String(c.sectionNum), String(l1s[0].sectionNum)) > 0));
  if (heads.length === 1 && l1First) return { count, heading: heads[0].title, listed: l1s.length === 1, under: count };
  // The untitled stand-in heads the sections numbered before the first added level-1 section.
  const majorOf = (c: CustomSection) => majorOfSectionNum(c.sectionNum, major);
  const standIns = heads.filter((h) => !l1s.some((c) => majorOf(c) === h.shown));
  if (standIns.length !== 1) return none;
  const under = bucket.filter((c) => !c.page && majorOf(c) === standIns[0].shown).length;
  return under ? { count, heading: standIns[0].title, listed: false, under } : none;
}
