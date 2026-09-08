/**
 * Flowtronex (MCI–PS) O&M templates.
 */

export type PsTemplateId = 'blank' | 'ps-go-by';

export type PsTemplateMeta = {
  id: PsTemplateId;
  label: string;
  hint: string;
};

export const PS_OM_TEMPLATES: readonly PsTemplateMeta[] = [
  {
    id: 'blank',
    label: 'Blank Document',
    hint: 'Empty cover + Section 1 Untitled. TOC grows as you add Level 1 / 2 / 3 sections.',
  },
  {
    id: 'ps-go-by',
    label: 'PS Go-By',
    hint: 'FTX Standard Turf MPC — printed TOC (10 majors). Body 1–5 in Carta. Packs 6–10 = attachment index + X for Acrobat.',
  },
] as const;

export const DEFAULT_PS_TEMPLATE_ID: PsTemplateId = 'ps-go-by';

const LEGACY_PS_TEMPLATE_IDS = ['ps-go-by', 'ftx-standard-turf-mpc', 'custom-mpc'] as const;

export function normalizePsTemplateId(id: string | undefined | null): PsTemplateId {
  if (id === 'blank') return 'blank';
  if (id && (LEGACY_PS_TEMPLATE_IDS as readonly string[]).includes(id)) {
    return 'ps-go-by';
  }
  return DEFAULT_PS_TEMPLATE_ID;
}

export function getPsTemplateMeta(id: string | undefined | null): PsTemplateMeta | null {
  if (!id) return null;
  if (id === 'blank') return PS_OM_TEMPLATES[0];
  if ((LEGACY_PS_TEMPLATE_IDS as readonly string[]).includes(id)) {
    return PS_OM_TEMPLATES[1];
  }
  return null;
}

export function isPsTemplateId(id: string | undefined | null): boolean {
  return id === 'blank' || (!!id && (LEGACY_PS_TEMPLATE_IDS as readonly string[]).includes(id));
}
