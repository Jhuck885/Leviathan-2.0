/**
 * Flowtronex (MCI–PS) O&M template.
 * One locked go-by: official PS TOC + REVB preloaded text + packs 6–11.
 * Legacy ids (Custom MPC / Standard Turf) map here so old drafts still open.
 */

export type PsTemplateId = 'ps-go-by';

export type PsTemplateMeta = {
  id: PsTemplateId;
  label: string;
  hint: string;
};

export const PS_OM_TEMPLATES: readonly PsTemplateMeta[] = [
  {
    id: 'ps-go-by',
    label: 'PS Go-By',
    hint: 'Flowtronex pump station O&M — official PS TOC, REVB text, packs 6–11. Same builder tools as WET.',
  },
] as const;

export const DEFAULT_PS_TEMPLATE_ID: PsTemplateId = 'ps-go-by';

const LEGACY_PS_TEMPLATE_IDS = ['ps-go-by', 'ftx-standard-turf-mpc', 'custom-mpc'] as const;

export function normalizePsTemplateId(id: string | undefined | null): PsTemplateId {
  if (id && (LEGACY_PS_TEMPLATE_IDS as readonly string[]).includes(id)) {
    return 'ps-go-by';
  }
  return DEFAULT_PS_TEMPLATE_ID;
}

export function getPsTemplateMeta(id: string | undefined | null): PsTemplateMeta | null {
  if (!id) return null;
  if ((LEGACY_PS_TEMPLATE_IDS as readonly string[]).includes(id)) {
    return PS_OM_TEMPLATES[0];
  }
  return null;
}

export function isPsTemplateId(id: string | undefined | null): boolean {
  return !!id && (LEGACY_PS_TEMPLATE_IDS as readonly string[]).includes(id);
}
