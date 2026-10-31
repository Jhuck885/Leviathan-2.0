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
import {
  sectionTextBoxes,
  type MediaMap,
  type SectionMedia,
} from '@/lib/om-media';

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
  /** Body text keyed by field id — used to keep contentful outline gaps on the emit path. */
  fields?: Record<string, string>;
  /** Media keyed by field id — tables/images/alerts/blockOrder count as outline content. */
  mediaMap?: MediaMap;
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


function sectionMediaHasContent(m: SectionMedia | undefined): boolean {
  if (!m) return false;
  if ((m.images || []).length || (m.tables || []).length || (m.alerts || []).length) return true;
  if ((m.pdfs || []).length || (m.hmiPlates || []).length) return true;
  if ((m.blockOrder || []).length) return true;
  if (sectionTextBoxes(m).some((box) => (box.content || '').trim())) return true;
  if (m.safetyLegend === true) return true;
  return false;
}

/**
 * True when outline major n carries any printable content (fields, media/blockOrder, customs).
 * Shared by emit scheduling so contentful phantom gaps are never dropped.
 */
export function outlineMajorHasContent(
  n: number,
  input: Pick<MajorHeadingInput, 'fields' | 'mediaMap' | 'customSections'>
): boolean {
  const id = majorBodyFieldId(n);
  const childPrefix = `s${n}_`;
  const fields = input.fields || {};
  if (String(fields[id] || '').trim()) return true;
  for (const [k, v] of Object.entries(fields)) {
    if (k.startsWith(childPrefix) && String(v || '').trim()) return true;
  }
  const mediaMap = input.mediaMap || {};
  if (sectionMediaHasContent(mediaMap[id])) return true;
  for (const [k, m] of Object.entries(mediaMap)) {
    if (k.startsWith(childPrefix) && sectionMediaHasContent(m)) return true;
  }
  const customs = input.customSections?.[n] || [];
  if (customs.some((s) => !isSoloPage(s))) return true;
  return false;
}

function officialTocListsMajor(
  officialToc: OmTemplateBundle['officialToc'] | undefined,
  n: number
): boolean {
  const want = String(n);
  return (officialToc || []).some((e) => {
    if (e.level !== 1) return false;
    return String(e.num).replace(/\.0$/, '').split('.')[0] === want;
  });
}

/** Print/canvas emit step: template major or intercalated custom-only bucket. */
export type MajorEmitStep =
  | { kind: 'template'; templateMajor: number; sort: number; tie: number }
  | { kind: 'custom'; bucket: number; shown: number; sort: number; tie: number };

/**
 * Ordered emit steps after display densify. Uses 1..majorSectionCount.
 * Real template majors (in sectionGroups) always emit — empty existing majors keep
 * TOC/body parity. Phantom gaps (not in sectionGroups) emit only when they carry
 * content (fields/media/customs/blockOrder) or the official TOC lists that major;
 * an empty phantom with no TOC match is skipped so it cannot appear as a blank
 * heading. Contentful phantoms stay on this shared path (never silently dropped).
 * Customs that fill a gap bucket still get their own intercalated step below.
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
    if (!realTemplateMajors.has(n)) {
      // Gap filled by a custom L1 → custom step owns the bucket.
      if (hasL1Custom(n)) continue;
      const hasContent = outlineMajorHasContent(n, {
        fields: input.fields,
        mediaMap: input.mediaMap,
        customSections,
      });
      const inToc = officialTocListsMajor(tpl.officialToc, n);
      // Only skip when NO content and NO matching TOC entry.
      if (!hasContent && !inToc) continue;
    }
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
 * Canvas paint steps — same ordered emit path as print (majorEmitStepsFromState).
 * Replaces the deleted parallel canvasMajors logic.
 */
export type CanvasStep = { major: number; customOnly: boolean; shown: number };

export function canvasStepsFromState(input: MajorHeadingInput): CanvasStep[] {
  return majorEmitStepsFromState(input).map((s) =>
    s.kind === 'template'
      ? { major: s.templateMajor, customOnly: false, shown: s.sort }
      : { major: s.bucket, customOnly: true, shown: s.shown }
  );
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
