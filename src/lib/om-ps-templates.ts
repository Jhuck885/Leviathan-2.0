/**
 * Flowtronex (MCI–PS) O&M templates. Add a row when a new book is baked.
 */

export type PsTemplateId = 'blank' | 'ps-go-by' | 'ps-housing-unit' | 'ps-wtp';

export type PsTemplateMeta = {
  id: PsTemplateId;
  label: string;
  hint: string;
};

export const PS_OM_TEMPLATES: readonly PsTemplateMeta[] = [
  {
    id: 'ps-go-by',
    label: 'PS · Flowtronex · O&M',
    hint: 'Standard pump station O&M. Delete sections this job does not use.',
  },
  {
    id: 'ps-housing-unit',
    label: 'PS · Flowtronex · O&M · Housing Unit',
    hint: 'Housing Unit book (VSS / Sweetwater). Packs 6–11 stay X for Acrobat.',
  },
  {
    id: 'ps-wtp',
    label: 'FTX Pump Station WTP OMM',
    hint: 'Soledad WTP pump station book. Delete the sections this job does not use.',
  },
  {
    id: 'blank',
    label: 'PS · Flowtronex · O&M · Blank',
    hint: 'Cover + Section 1 only. TOC grows as you add sections.',
  },
] as const;

export const DEFAULT_PS_TEMPLATE_ID: PsTemplateId = 'ps-go-by';

const LEGACY_PS_TEMPLATE_IDS = ['ps-go-by', 'ftx-standard-turf-mpc', 'custom-mpc'] as const;

export function normalizePsTemplateId(id: string | undefined | null): PsTemplateId {
  if (id === 'blank') return 'blank';
  if (id === 'ps-housing-unit') return 'ps-housing-unit';
  if (id === 'ps-wtp') return 'ps-wtp';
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
  if (id === 'blank' || id === 'ps-housing-unit' || id === 'ps-wtp') return true;
  return (LEGACY_PS_TEMPLATE_IDS as readonly string[]).includes(id);
}

export function isPsHousingUnit(id: string | undefined | null): boolean {
  return id === 'ps-housing-unit';
}

export function isPsWtp(id: string | undefined | null): boolean {
  return id === 'ps-wtp';
}
