/**
 * One numbering path for major section headings (body/canvas/print and TOC).
 * A saved number map is reflowed the way it was before #243 (stored order). A book
 * with no saved map still densifies by position. Load never writes the map.
 */
import {
  customsForCustomOnlyStep,
  majorOfSectionNum,
} from '@/lib/om-custom-buckets';
import {
  displaySectionNum,
  displayNumbersHonoringSaved,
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
import type { MediaMap } from '@/lib/om-media';
import { notPrintedCustoms } from '@/lib/om-print-repeats';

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
  /**
   * The book's text and media. Shown numbers need them: a custom section print leaves out (its text repeats a
   * template section's) takes no number. Edits plan without them and save today's numbering.
   */
  fields?: Record<string, string>;
  mediaMap?: MediaMap;
  /** The same set, worked out already (notPrintedCustomIds); wins over fields. */
  notPrinted?: ReadonlySet<string>;
};

/** Custom sections (below level 1) that print leaves out because their text repeats a shown template section's. */
export function notPrintedCustomIds(input: MajorHeadingInput, fixed = input.tpl.fixed): ReadonlySet<string> {
  if (input.notPrinted) return input.notPrinted;
  return notPrintedCustoms({
    fixed,
    hiddenIds: input.sectionOverrides.hidden || [],
    customs: Object.values(input.customSections || {}).flat(),
    fields: input.fields,
    mediaMap: input.mediaMap,
  });
}

export type DisplayDensified = {
  numbers: NumberOverrides;
  customs: CustomSection[];
  /** Customs re-bucketed under their home major (pre-refile). */
  customSections: Record<number, CustomSection[]>;
  /** Custom sections print leaves out: painted on the canvas without a number (displaySectionNumbers). */
  unnumbered: Set<string>;
};

/**
 * Shown numbers for canvas, TOC and nav. A saved map is returned as stored;
 * only a book with no saved map is densified. Does not mutate stored state;
 * callers that persist must keep the raw map.
 */
export function displayDensifiedFromState(input: MajorHeadingInput): DisplayDensified {
  const { tpl, customSections, sectionOverrides } = input;
  const home = new Map<string, number>();
  Object.entries(customSections || {}).forEach(([k, list]) => {
    const bucket = parseInt(k, 10) || 0;
    (list || []).forEach((s) => home.set(s.id, bucket));
  });
  const healed = displayNumbersHonoringSaved(
    tpl.fixed,
    Object.values(customSections || {}).flat(),
    sectionOverrides.numbers || {},
    sectionOverrides.hidden || [],
    tpl.parentHeadings || {},
    notPrintedCustomIds(input)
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
    unnumbered: healed.unnumbered,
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
    input.tpl.parentHeadings,
    densified.unnumbered
  );
  return toc
    .filter((e) => e.level === 1)
    .map((e) => ({ num: displaySectionNum(String(e.num).replace(/\.0$/, '')), title: e.title }));
}

/**
 * What a template major's Delete leaves behind (Delete hides template ids only): its added sections
 * (custom, non-box) stay in the book. Each one prints in the block of the emit step that holds it after the
 * Delete (majorEmitStepsFromState): the bucket's own step (an added level-1 section, or the untitled "Section n"
 * stand-in), or the step whose `also` lists the bucket (a template major shown under that number, which the
 * sections move into, or another bucket's step). `heading` names the heading print shows over them; `listed`
 * says the Table of Contents lists it (an added level-1 section); `into` is the shown number of the template
 * major they move into (and `intoNum` the section's printed number when there is one). `under` is how many of
 * them print under it: all, or, when an added level-1 section takes the rest, the ones under the one heading
 * that isn't a listed level-1. When no single heading is accurate, `heading` is null.
 */
export type MajorDeleteKeeps = {
  count: number;
  heading: string | null;
  listed: boolean;
  under: number;
  into?: number;
  intoNum?: string | null;
};

export function majorDeleteKeeps(input: MajorHeadingInput, major: number, hideIds: string[]): MajorDeleteKeeps {
  const kept = (input.customSections[major] || []).filter((c) => !c.box);
  const count = kept.length;
  const none: MajorDeleteKeeps = { count, heading: null, listed: false, under: 0 };
  if (!count) return none;
  const after: MajorHeadingInput = {
    ...input,
    sectionOverrides: { ...input.sectionOverrides, hidden: [...(input.sectionOverrides?.hidden || []), ...hideIds] },
  };
  const densified = displayDensifiedFromState(after).customSections;
  const bucket = (densified[major] || []).filter((c) => !c.box);
  if (!kept.every((c) => bucket.some((b) => b.id === c.id))) return none;
  // Print's own steps and the heading each one prints (majorHeadingsFromState is one heading per step, in order).
  const steps = majorEmitStepsFromState(after);
  const heads = majorHeadingsFromState(after);
  const shownOf = (s: MajorEmitStep) => (s.kind === 'custom' ? s.shown : s.sort);
  const holderOf = (c: CustomSection) => {
    const shown = majorOfSectionNum(c.sectionNum, major);
    const own = steps.findIndex((s) => s.kind === 'custom' && s.bucket === major && s.shown === shown);
    return own >= 0 ? own : steps.findIndex((s) => (s.also || []).includes(major) && shownOf(s) === shown);
  };
  const groups = new Map<number, CustomSection[]>();
  for (const c of bucket.filter((x) => !x.page)) {
    const at = holderOf(c);
    if (at < 0) return none;
    groups.set(at, [...(groups.get(at) || []), c]);
  }
  if (!groups.size) return none;
  const describe = (at: number, list: CustomSection[], under: number): MajorDeleteKeeps => {
    const step = steps[at];
    if (step.kind === 'template') {
      return { count, heading: heads[at].title, listed: false, under, into: step.sort, intoNum: list.length === 1 ? String(list[0].sectionNum) : null };
    }
    const own = customsForCustomOnlyStep(densified[step.bucket] || [], step.shown);
    const listed = own.some((s) => s.level === 1 && !s.box && !s.page);
    return { count, heading: heads[at].title, listed, under };
  };
  const entries = [...groups.entries()];
  if (entries.length === 1) return describe(entries[0][0], entries[0][1], count);
  // More than one heading: name the one that isn't a listed level-1 section (the stand-in, or the major they
  // move into) with how many print under it, when the rest are under listed level-1 headings.
  const described = entries.map(([at, list]) => describe(at, list, list.length));
  const unlisted = described.filter((d) => !d.listed);
  return unlisted.length === 1 ? unlisted[0] : none;
}
