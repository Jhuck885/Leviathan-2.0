/**
 * One numbering path for major section headings (body/canvas/print and TOC).
 * Shown numbers come from stored overrides (gaps preserved); never densified here.
 */
import { builderExtraMajors, canvasMajors, customsForCustomOnlyStep } from '@/lib/om-custom-buckets';
import { displaySectionNum } from '@/lib/om-section-numbering';
import { majorBodyFieldId, type OmTemplateBundle } from '@/lib/om-template';
import {
  buildEffectiveToc,
  resolveSectionTitle,
  type SectionOverrides,
} from '@/lib/om-section-overrides';
import type { CustomSection } from '@/components/OmSectionInsert';

export type MajorHeading = {
  /** Display number with .0 for majors (e.g. "4.0"). */
  num: string;
  title: string;
  /** Template major index, or custom bucket for customOnly steps. */
  major: number;
  customOnly: boolean;
};

export type MajorHeadingInput = {
  tpl: Pick<
    OmTemplateBundle,
    'fixed' | 'sectionGroups' | 'majorTitles' | 'parentHeadings' | 'officialToc' | 'majorSectionCount'
  >;
  customSections: Record<number, CustomSection[]>;
  sectionOverrides: SectionOverrides;
};

/**
 * Ordered major headings as canvas/print paint them, using stored numbers.
 * TOC major rows must match this list (same function → cannot disagree).
 */
export function majorHeadingsFromState(input: MajorHeadingInput): MajorHeading[] {
  const { tpl, customSections, sectionOverrides } = input;
  const numbers = sectionOverrides.numbers || {};
  const hidden = sectionOverrides.hidden || [];
  const isHiddenMajor = (m: number) => hidden.includes(majorBodyFieldId(m));
  const groupMajors = tpl.sectionGroups.map((g: { major: number }) => g.major);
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
      if (!l1) continue;
      const shown = (l1.sectionNum || String(step.shown || step.major)).replace(/\.0$/, '');
      out.push({
        num: displaySectionNum(shown),
        title: String(l1.title || 'Custom'),
        major: step.major,
        customOnly: true,
      });
      continue;
    }
    const majorId = majorBodyFieldId(step.major);
    const raw = (numbers[majorId] || '').trim() || String(step.major);
    const title = resolveSectionTitle(
      majorId,
      tpl.majorTitles[step.major] || `Section ${step.major}`,
      sectionOverrides
    );
    // Absorbed L1 replacement title wins (same rule as canvas/print).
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
    });
  }
  return out;
}

/** Major-level TOC nums from the same stored overrides (must match majorHeadingsFromState nums). */
export function majorTocHeadingsFromState(input: MajorHeadingInput): { num: string; title: string }[] {
  const toc = buildEffectiveToc(
    input.tpl.officialToc,
    input.tpl.fixed,
    input.sectionOverrides,
    input.customSections
  );
  return toc
    .filter((e) => e.level === 1)
    .map((e) => ({ num: displaySectionNum(String(e.num).replace(/\.0$/, '')), title: e.title }));
}
