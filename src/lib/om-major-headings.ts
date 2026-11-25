/**
 * One numbering path for major section headings (body/canvas/print and TOC).
 * Display densifies via reflowSectionNumbers so gapped stored maps (RO-preset,
 * WSP) paint as contiguous majors — same as historical print heal — while load
 * and persistence stay pure (stored maps are never written on open).
 */
import {
  customsForCustomOnlyStep,
  isAbsorbedMajorCustom,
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
      // An L1 at its template major's own shown number replaces that major's heading (no step of its own).
      if (visibleSet.has(bucket) && isAbsorbedMajorCustom(s.sectionNum, bucket, shownOfTemplate(bucket))) return;
      if (steps.some((x) => x.kind === 'custom' && x.bucket === bucket && x.shown === shown)) return;
      steps.push({ sort: shown, tie: bucket * 2 + 1, kind: 'custom', bucket, shown });
    });
  });
  Object.keys(customSections)
    .map((k) => parseInt(k, 10))
    .filter((n) => Number.isFinite(n) && n > 0 && !visibleSet.has(n))
    .forEach((bucket) => {
      const list = customSections[bucket] || [];
      if (!list.some((s) => !isSoloPage(s))) return;
      const sections = customsForCustomOnlyStep(list.filter((s) => !isSoloPage(s)));
      if (!sections.length) {
        // Only text boxes or pages: the bucket keeps its own untitled step, as before.
        if (!steps.some((s) => s.kind === 'custom' && s.bucket === bucket)) {
          steps.push({ sort: bucket, tie: bucket * 2 + 1, kind: 'custom', bucket, shown: bucket });
        }
        return;
      }
      // A deleted major's sections without an L1 step of their own (before the bucket's first added L1,
      // or all of them when it has none) go under the major they are numbered in: in the block of the
      // step already heading that major, or else under the untitled step that major gets. They print and
      // paint under the numbers the TOC lists, under one heading per major.
      sections.forEach((s) => {
        const shown = majorOfSectionNum(s.sectionNum, bucket);
        if (steps.some((x) => x.kind === 'custom' && x.bucket === bucket && x.shown === shown)) return;
        const holder = steps.find((x) => (x.kind === 'custom' ? x.shown : x.sort) === shown);
        if (holder) {
          if (!(holder.also || []).includes(bucket)) holder.also = [...(holder.also || []), bucket];
          return;
        }
        steps.push({ sort: shown, tie: bucket * 2 + 1, kind: 'custom', bucket, shown });
      });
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
    const absorbed = (customSections[major] || []).find(
      (s) => s.level === 1 && !s.box && !s.page && isAbsorbedMajorCustom(s.sectionNum, major, tShown)
    );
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
 * What a template major's Delete does with the sections added under it, read from print's own steps for the
 * book as it would print after the Delete (majorEmitStepsFromState): each added section goes with the step
 * that holds it. One held by an added level-1 section's own step (that level-1 section and the sections under
 * it) stays in the book, as it prints today. Every other one sits under the deleted major (at x.y and below,
 * before any added level-1 section) and is hidden with it (`hide`), so it never prints under a stand-in or in
 * another major; Restore brings it back with the major. Text boxes and full pages are not sections here and stay.
 */
export type MajorDeletePlan = {
  /** Added sections hidden with the major, in book order. */
  hide: CustomSection[];
  /** Added level-1 sections that stay, in book order. */
  stayL1: CustomSection[];
  /** Added sections under those level-1 sections, which stay with them. */
  stayUnder: number;
  /** Each level-1 section that stays: the major heading number print gives it after the Delete ("2.0"), and before it. */
  stayAs: { num: string; was: string }[];
};

export function majorDeletePlan(input: MajorHeadingInput, major: number, hideIds: string[]): MajorDeletePlan {
  const kept = (input.customSections[major] || []).filter((c) => !c.box && !isSoloPage(c));
  const plan: MajorDeletePlan = { hide: [], stayL1: [], stayUnder: 0, stayAs: [] };
  if (!kept.length) return plan;
  const after: MajorHeadingInput = {
    ...input,
    sectionOverrides: { ...input.sectionOverrides, hidden: [...(input.sectionOverrides?.hidden || []), ...hideIds] },
  };
  const densified = displayDensifiedFromState(after).customSections;
  const shownNum = new Map((densified[major] || []).map((c) => [c.id, c.sectionNum]));
  const steps = majorEmitStepsFromState(after);
  // The steps that are an added level-1 section's own heading in this bucket (the TOC lists them).
  const l1Steps = new Set(
    steps
      .filter((s) => s.kind === 'custom' && s.bucket === major)
      .filter((s) => customsForCustomOnlyStep(densified[major] || [], (s as { shown: number }).shown).some((c) => c.level === 1 && !c.box && !c.page))
      .map((s) => (s as { shown: number }).shown)
  );
  const sorted = kept.slice().sort((a, b) => compareSectionNums(String(shownNum.get(a.id) ?? a.sectionNum), String(shownNum.get(b.id) ?? b.sectionNum)));
  for (const c of sorted) {
    const num = shownNum.get(c.id);
    const underL1 = num !== undefined && l1Steps.has(majorOfSectionNum(num, major));
    if (c.level === 1) plan.stayL1.push(c);
    else if (underL1) plan.stayUnder += 1;
    else plan.hide.push(c);
  }
  if (plan.stayL1.length) {
    // The book as it prints after the Delete (the hidden sections out of it): the heading print's steps give each level-1.
    const gone = new Set(plan.hide.map((c) => c.id));
    const real: MajorHeadingInput = { ...after, customSections: { ...input.customSections, [major]: (input.customSections[major] || []).filter((c) => !gone.has(c.id)) } };
    const headOf = (state: MajorHeadingInput, id: string) => {
      const num = (displayDensifiedFromState(state).customSections[major] || []).find((c) => c.id === id)?.sectionNum;
      if (num === undefined) return '';
      const shown = majorOfSectionNum(num, major);
      const heads = majorHeadingsFromState(state).filter((h) => h.major === major);
      // Its own heading, or (before the Delete) the template major's when it heads that major in print.
      return (heads.find((h) => h.customOnly && h.shown === shown) || heads.find((h) => !h.customOnly && h.shown === shown))?.num || '';
    };
    plan.stayAs = plan.stayL1.map((c) => ({ num: headOf(real, c.id), was: headOf(input, c.id) }));
  }
  return plan;
}
