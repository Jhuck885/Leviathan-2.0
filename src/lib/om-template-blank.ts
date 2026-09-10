/**
 * Blank / Word-style O&M: cover + revision + TOC that grows as sections are added.
 * Branding follows project type (PS = Flowtronex, TRT = WET).
 */

import { introductionOnlyBundle } from './om-blank-skeleton';
import type { OmTemplateBundle } from './om-template';

export function blankOmTemplate(projectType?: string): OmTemplateBundle {
  const isWet = (projectType || '').toUpperCase() === 'TRT';
  return introductionOnlyBundle(isWet ? 'wet' : 'flowtronex');
}
