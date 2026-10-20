'use client';

import { renderSafetyLegendHtml } from '@/lib/om-safety';
import type { SafetyLegendOverrides } from '@/lib/om-safety-legend';

/** The safety legend as it prints (the same HTML print uses), shown on the canvas where it prints. */
export function SafetyLegendPreview({ legend }: { legend: SafetyLegendOverrides | undefined }) {
  return (
    <div
      data-testid="safety-legend-preview"
      className="bg-white"
      dangerouslySetInnerHTML={{ __html: renderSafetyLegendHtml(legend) }}
    />
  );
}
