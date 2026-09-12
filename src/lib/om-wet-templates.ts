/**
 * WET (MCI–TRT) system templates. Dropdown = baked books only.
 */

export type WetTemplateId = 'blank' | 'plh-goby' | 'mmf-filter-maint';

export type WetTemplateMeta = {
  id: WetTemplateId;
  label: string;
  hint: string;
};

export const WET_OM_TEMPLATES: readonly WetTemplateMeta[] = [
  {
    id: 'blank',
    label: 'Blank Document',
    hint: 'Empty cover + Section 1 Untitled. TOC grows as you add Level 1 / 2 / 3 sections.',
  },
  {
    id: 'plh-goby',
    label: 'WET Go-By (MMF + RO + PX + CIP)',
    hint: 'Standard new WET O&M. Full 0000544 TOC. Delete sections this job does not use.',
  },
  {
    id: 'mmf-filter-maint',
    label: 'MMF Filter Maintenance Manual',
    hint: 'MNT book from 0000001. Media load / classification / field record. Not an O&M go-by.',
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

export function wetEnergyRecoveryTitle(id: WetTemplateId): string {
  if (id === 'plh-goby') return 'Pressure Exchanger and Booster Pump';
  return '';
}

export function wetSystemIntroBlurb(id: WetTemplateId): string {
  if (id === 'blank') return '';
  if (id === 'mmf-filter-maint') {
    return 'This is the WET MMF Filter Maintenance Manual (media loading, classification backwash, and reload). It is not the plant O&M.';
  }
  return 'This O&M is issued for a WET system containing multimedia filtration, reverse osmosis with pressure exchanger and booster pump, and clean-in-place as provided on the project drawings and data sheets. Delete any section that does not apply to this job.';
}
