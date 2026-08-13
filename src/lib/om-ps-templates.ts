/**
 * Flowtronex (MCI–PS) O&M system templates.
 *
 * Selected at document-number generation when project type is PS + O&M.
 * Stored on draft context as `psTemplateId` and used by getOmTemplate().
 *
 * Both templates currently share the FTX Standard Turf MPC REVB skeleton
 * (sections 1–5 narrative; packs 6–11 blank for OEM attachments).
 * Custom MPC will diverge later without changing the builder.
 */

export type PsTemplateId = 'ftx-standard-turf-mpc' | 'custom-mpc';

export type PsTemplateMeta = {
  id: PsTemplateId;
  /** Dropdown label */
  label: string;
  hint: string;
};

export const PS_OM_TEMPLATES: readonly PsTemplateMeta[] = [
  {
    id: 'ftx-standard-turf-mpc',
    label: 'FTX Standard Turf MPC O&M Manual REVB',
    hint: 'Standard Turf Master Pump Control station — sections 1–5 narrative; packs 6–11 for OEM / drawings',
  },
  {
    id: 'custom-mpc',
    label: 'Custom MPC Template',
    hint: 'Same structure as Standard Turf MPC for now — customize per project later',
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
