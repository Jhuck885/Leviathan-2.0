/**
 * Cover spacing — Designer's spec rev1.1 (PR #149).
 * Source: /workspace/design/leviathan-2.0/cover-spacing/spec-rev1.1.md
 *
 * ONE shared set for print HTML (om-front-matter) and print CSS / text PDF
 * (om-pdf-export + om-pdf-write via data-pdf-gap). No per-division values.
 * Gap steppers are hidden; stored gap* fields are ignored on print.
 *
 * Units are print points (pt). Designer drops new numbers here as one-line changes.
 */
export const COVER_SPACING = {
  /** Ink on the cover stack. */
  ink: '#1C1C1C',
  /** Logo max height (pt). Width still comes from logoWidthPercent. */
  logoMaxHeightPt: 72,
  /** Fixed gap above banner, image, title, and number (and specs when title is blank). */
  gapPt: 24,
  /** Gap between project title and specs when both are present. */
  titleToSpecsGapPt: 8,
  /** Banner ("OPERATIONS…") font size (pt), bold, line-height below. */
  bannerPt: 24,
  bannerLineHeight: 1.15,
  /** Project / site title (pt), bold. */
  titlePt: 16,
  titleLineHeight: 1.25,
  /** Specs line (pt), regular weight. */
  specsPt: 12,
  specsLineHeight: 1.3,
  /** Document number (pt), bold. Always last block on the cover. */
  numberPt: 12,
  numberLineHeight: 1.3,
  /** System image height band (pt). Only flexible block. */
  artMinHeightPt: 180,
  artMaxHeightPt: 324,
  /** Content box height inside Letter + 0.5in margins. */
  contentHeightIn: 10,
} as const;

export type CoverSpacing = typeof COVER_SPACING;

/**
 * When false, Cover spacing GapSteppers are hidden in every builder.
 * Stored gapBefore* values are still kept in JSON but ignored on print.
 * Flip to true to restore the steppers without hunting call sites (VERT's open question).
 */
export const SHOW_COVER_GAP_STEPPERS = false;
