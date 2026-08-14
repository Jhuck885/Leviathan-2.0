/**
 * Flowtronex O&M system templates.
 *
 * MCI–PS → Flowtronex (Custom MPC + Standard Turf MPC).
 * Both share the FTX Standard Turf MPC REVB skeleton for now.
 */

export type PsTemplateId = 'ftx-standard-turf-mpc' | 'custom-mpc';

export type PsTemplateMeta = {
  id: PsTemplateId;
  label: string;
  hint: string;
};

export const PS_OM_TEMPLATES: readonly PsTemplateMeta[] = [
  {
    id: 'custom-mpc',
    label: 'Custom MPC O&M Template',
    hint: 'Same structure as Standard Turf MPC for now — customize per project later',
  },
  {
    id: 'ftx-standard-turf-mpc',
    label: 'Standard Turf MPC O&M Manual',
    hint: 'FTX Standard Turf Master Pump Control — sections 1–5 narrative; packs 6–11 for OEM / drawings',
  },
] as const;

export function getPsTemplateMeta(id: string | undefined | null): PsTemplateMeta | null {
  if (!id) return null;
  return PS_OM_TEMPLATES.find((t) => t.id === id) || null;
}

export function isPsTemplateId(id: string | undefined | null): id is PsTemplateId {
  return !!id && PS_OM_TEMPLATES.some((t) => t.id === id);
}

export const DEFAULT_PS_TEMPLATE_ID: PsTemplateId = 'ftx-standard-turf-mpc';
