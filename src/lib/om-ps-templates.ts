/**
 * Flowtronex (MCI–PS) O&M system templates.
 *
 * Selected at document-number generation when project type is PS + O&M.
 * Stored on draft context as `psTemplateId` and used by getOmTemplate().
 *
 * Primary baseline: FTX Standard Turf MPC O&M Manual REVB
 * Sections 6–11 = attachment packs (titles in TOC; body blank for Acrobat / Windows host).
 */

export type PsTemplateId = 'ftx-standard-turf-mpc';

export type PsTemplateMeta = {
  id: PsTemplateId;
  /** Dropdown label — matches official PDF / template filename */
  label: string;
  hint: string;
};

export const PS_OM_TEMPLATES: readonly PsTemplateMeta[] = [
  {
    id: 'ftx-standard-turf-mpc',
    label: 'FTX Standard Turf MPC O&M Manual REVB',
    hint: 'Standard Turf Master Pump Control station — sections 1–5 narrative; packs 6–11 for OEM / drawings',
  },
] as const;

export function getPsTemplateMeta(id: string | undefined | null): PsTemplateMeta | null {
  if (!id) return null;
  return PS_OM_TEMPLATES.find((t) => t.id === id) || null;
}

export function isPsTemplateId(id: string | undefined | null): id is PsTemplateId {
  return !!id && PS_OM_TEMPLATES.some((t) => t.id === id);
}

/** Default when PS O&M opens without a selection */
export const DEFAULT_PS_TEMPLATE_ID: PsTemplateId = 'ftx-standard-turf-mpc';
