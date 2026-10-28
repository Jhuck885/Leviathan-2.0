import { isCpTemplateId, normalizeCpTemplateId } from './om-cp-templates';
import { isPsTemplateId, normalizePsTemplateId } from './om-ps-templates';
import { isWetTemplateId } from './om-wet-templates';

/** What the "No number yet" card opens: the division and template are both chosen, never assumed. */
export type UnnumberedStart = {
  projectType: 'PS' | 'TRT' | 'CP' | 'FB' | 'ENG';
  wetTemplateId?: string;
  psTemplateId?: string;
};

/**
 * The launch choice for a manual without a number, or null until a division and one of its
 * official templates are picked (same templates as the generator; "My templates" open from the
 * generator, which seeds them). Nothing defaults to PS.
 * FB uses the PS go-by bake; ENG opens blank.
 */
export function unnumberedStartChoice(division: string, wetTemplateId: string, psTemplateId: string): UnnumberedStart | null {
  const d = String(division || '').trim().toUpperCase();
  if (d === 'TRT') return isWetTemplateId(wetTemplateId) ? { projectType: 'TRT', wetTemplateId } : null;
  if (d === 'PS') return isPsTemplateId(psTemplateId) ? { projectType: 'PS', psTemplateId: normalizePsTemplateId(psTemplateId) } : null;
  if (d === 'CP') {
    // The CP picker shows its official bake when nothing is picked yet (as in the generator).
    const id = psTemplateId || 'cp-vms-omm';
    return isCpTemplateId(id) ? { projectType: 'CP', psTemplateId: normalizeCpTemplateId(id) } : null;
  }
  if (d === 'FB') {
    const id = psTemplateId || 'ps-go-by';
    return isPsTemplateId(id) ? { projectType: 'FB', psTemplateId: normalizePsTemplateId(id) } : null;
  }
  if (d === 'ENG') {
    // Engineering O&M Masters open blank; a blank pick (or empty, defaulted) is enough.
    const id = psTemplateId || 'blank';
    return id === 'blank' || isPsTemplateId(id) ? { projectType: 'ENG', psTemplateId: id === 'blank' ? 'blank' : normalizePsTemplateId(id) } : null;
  }
  return null;
}

/**
 * Division of a saved user template, read from the row: its own division, else the one its base
 * template names (a WET outline is TRT, a CP bake is CP, a PS go-by is PS), else its projectType.
 * Only a row with none of these keeps the old PS fallback.
 */
export function savedTemplateDivision(ctx: { division?: unknown; baseTemplateId?: unknown; projectType?: unknown }): string {
  const own = String(ctx.division || '').trim().toUpperCase();
  if (own) return own;
  const base = String(ctx.baseTemplateId || '');
  if (base && base !== 'blank') {
    if (isWetTemplateId(base)) return 'TRT';
    if (isCpTemplateId(base)) return 'CP';
    if (isPsTemplateId(base)) return 'PS';
  }
  const pt = String(ctx.projectType || '').trim().toUpperCase();
  return pt || 'PS';
}
