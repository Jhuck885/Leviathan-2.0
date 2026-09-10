/**
 * Flowtronex (MCI–PS) O&M templates.
 */

export type PsTemplateId = 'blank' | 'ps-go-by' | 'ps-housing-unit';

export type PsTemplateMeta = {
  id: PsTemplateId;
  label: string;
  hint: string;
};

export const PS_OM_TEMPLATES: readonly PsTemplateMeta[] = [
  {
    id: 'blank',
    label: 'Blank Document',
    hint: 'Empty cover + Section 1 Introduction. TOC grows as you add Level 1 / 2 / 3 sections.',
  },
  {
    id: 'ps-go-by',
    label: 'PS Go-By',
    hint: 'FTX Standard Turf MPC — printed TOC (11 majors). Body 1–5 in Carta. Packs 6–11 = attachment index + X for Acrobat.',
  },
  {
    id: 'ps-housing-unit',
    label: 'Pump Station Housing Unit',
    hint: 'Baked from MCI–PS-0001011 VSS / Sweetwater. Dual-zone overview, housing sequencing, VSS attachment indexes. Packs 6–11 = X for Acrobat.',
  },
] as const;

export const DEFAULT_PS_TEMPLATE_ID: PsTemplateId = 'ps-go-by';

const LEGACY_PS_TEMPLATE_IDS = ['ps-go-by', 'ftx-standard-turf-mpc', 'custom-mpc'] as const;

export function normalizePsTemplateId(id: string | undefined | null): PsTemplateId {
  if (id === 'blank') return 'blank';
  if (id === 'ps-housing-unit') return 'ps-housing-unit';
  if (id && (LEGACY_PS_TEMPLATE_IDS as readonly string[]).includes(id)) {
    return 'ps-go-by';
  }
  return DEFAULT_PS_TEMPLATE_ID;
}

export function getPsTemplateMeta(id: string | undefined | null): PsTemplateMeta | null {
  if (!id) return null;
  const hit = PS_OM_TEMPLATES.find((t) => t.id === id);
  if (hit) return hit;
  if ((LEGACY_PS_TEMPLATE_IDS as readonly string[]).includes(id)) {
    return PS_OM_TEMPLATES.find((t) => t.id === 'ps-go-by') || null;
  }
  return null;
}

export function isPsTemplateId(id: string | undefined | null): boolean {
  if (!id) return false;
  if (id === 'blank' || id === 'ps-housing-unit') return true;
  return (LEGACY_PS_TEMPLATE_IDS as readonly string[]).includes(id);
}

export function isPsHousingUnit(id: string | undefined | null): boolean {
  return id === 'ps-housing-unit';
}
