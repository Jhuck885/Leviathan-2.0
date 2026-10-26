

export type WetTemplateId = 'blank' | 'plh-goby' | 'mmf-filter-maint';

export type WetTemplateMeta = {
  id: WetTemplateId;
  label: string;
  hint: string;
};

export const WET_OM_TEMPLATES: readonly WetTemplateMeta[] = [
  {
    id: 'plh-goby',
    label: 'TRT · WET · O&M · MMF+RO+PX+CIP',
    hint: 'WET O&M for multimedia filtration, RO, pressure exchanger, and CIP. Delete sections this plant does not have. Cover uses the new document number you just issued.',
  },
  {
    id: 'mmf-filter-maint',
    label: 'TRT · WET · MNT · MMF Filter Tank Load',
    hint: 'Plant Maintenance Procedure — unload, gravel, Turbidex, classify. Not an O&M. Edit vessel size, bag counts, and part numbers for the job.',
  },
  {
    id: 'blank',
    label: 'TRT · WET · O&M · Blank',
    hint: 'Cover + Section 1 only. TOC grows as you add sections.',
  },
] as const;

export function getWetTemplateMeta(id: string | undefined | null): WetTemplateMeta | null {
  if (!id) return null;
  return WET_OM_TEMPLATES.find((t) => t.id === id) || null;
}

export function isWetTemplateId(id: string | undefined | null): id is WetTemplateId {
  return !!id && WET_OM_TEMPLATES.some((t) => t.id === id);
}

export function isBlankTemplateId(id: string | undefined | null): boolean {
  return id === 'blank';
}

export function isMntFilterTemplateId(id: string | undefined | null): boolean {
  return id === 'mmf-filter-maint';
}

export const DEFAULT_WET_TEMPLATE_ID: WetTemplateId = 'plh-goby';

export type WetPickerOption = { id: WetTemplateId; label: string };

/**
 * What the new-document WET template dropdown offers: only the WET master template, shown as
 * "RO Template". The picker label is display-only; the template id, its meta label, and books
 * already built from the MNT or Blank templates are unchanged (they still resolve through
 * getWetTemplateMeta / isWetTemplateId).
 */
export const WET_PICKER_OPTIONS: readonly WetPickerOption[] = [{ id: DEFAULT_WET_TEMPLATE_ID, label: 'RO Template' }];

export function wetEnergyRecoveryTitle(id: WetTemplateId): string {
  if (id === 'plh-goby') return 'Pressure Exchanger and Booster Pump';
  return '';
}

export function wetSystemIntroBlurb(id: WetTemplateId): string {
  if (id === 'blank') return '';
  if (id === 'mmf-filter-maint') {
    return 'This is the WET MMF Filter Tank Load procedure (unload, gravel, Turbidex, classify). It is not the plant O&M.';
  }
  return 'This O&M is issued for a WET system containing multimedia filtration, reverse osmosis with pressure exchanger and booster pump, and clean-in-place as provided on the project drawings and data sheets. Delete any section that does not apply to this job.';
}
