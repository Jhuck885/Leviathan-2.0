/**
 * WET (MCI–TRT) system templates.
 *
 * Dropdown shows BAKED books only. Parked IDs stay valid so old drafts load.
 * Add a template back to WET_OM_TEMPLATES when its book is actually baked.
 */

export type WetTemplateId =
  | 'blank'
  | 'plh-goby'
  | 'bwro'
  | 'generic-ro'
  | 'lcsw-5k'
  | 'mmf'
  | 'mmf-filter-maint'
  | 'swro-px-booster'
  | 'swro-turbo';

export type WetTemplateMeta = {
  id: WetTemplateId;
  label: string;
  hint: string;
};

/** Published TRT dropdown — real seeds only. */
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

/** Names we used to list. Hidden from the dropdown until a real book is baked. */
const PARKED_WET_TEMPLATES: readonly WetTemplateMeta[] = [
  {
    id: 'bwro',
    label: 'BWRO O&M Template',
    hint: 'Parked — not baked. Old drafts still open.',
  },
  {
    id: 'generic-ro',
    label: 'Generic RO O&M Template',
    hint: 'Parked — not baked. Old drafts still open.',
  },
  {
    id: 'lcsw-5k',
    label: 'LCSW 5K O&M Manual',
    hint: 'Parked — not baked. Old drafts still open.',
  },
  {
    id: 'mmf',
    label: 'MMF O&M Template',
    hint: 'Parked — not baked. Old drafts still open.',
  },
  {
    id: 'swro-px-booster',
    label: 'SWRO with PX and Booster Pump O&M Template',
    hint: 'Parked — not baked. Old drafts still open.',
  },
  {
    id: 'swro-turbo',
    label: 'SWRO with Turbo O&M Template',
    hint: 'Parked — not baked. Old drafts still open.',
  },
] as const;

const ALL_WET_TEMPLATES: readonly WetTemplateMeta[] = [
  ...WET_OM_TEMPLATES,
  ...PARKED_WET_TEMPLATES,
];

export function getWetTemplateMeta(id: string | undefined | null): WetTemplateMeta | null {
  if (!id) return null;
  return ALL_WET_TEMPLATES.find((t) => t.id === id) || null;
}

export function isWetTemplateId(id: string | undefined | null): id is WetTemplateId {
  return !!id && ALL_WET_TEMPLATES.some((t) => t.id === id);
}

export function isBlankTemplateId(id: string | undefined | null): boolean {
  return id === 'blank';
}

export function isMntFilterTemplateId(id: string | undefined | null): boolean {
  return id === 'mmf-filter-maint';
}

export const DEFAULT_WET_TEMPLATE_ID: WetTemplateId = 'plh-goby';

export function wetEnergyRecoveryTitle(id: WetTemplateId): string {
  switch (id) {
    case 'blank':
    case 'mmf-filter-maint':
      return '';
    case 'plh-goby':
    case 'swro-px-booster':
      return 'Pressure Exchanger and Booster Pump';
    case 'swro-turbo':
      return 'Energy Recovery Turbocharger';
    case 'bwro':
    case 'generic-ro':
    case 'lcsw-5k':
      return 'Energy Recovery Device (if provided)';
    case 'mmf':
      return 'Backwash / Auxiliary Equipment';
    default:
      return 'Energy Recovery Device (if provided)';
  }
}

export function wetSystemIntroBlurb(id: WetTemplateId): string {
  if (id === 'blank') return '';
  if (id === 'mmf-filter-maint') {
    return 'This is the WET MMF Filter Maintenance Manual (media loading, classification backwash, and reload). It is not the plant O&M.';
  }
  switch (id) {
    case 'plh-goby':
      return 'This O&M is issued for a WET system containing multimedia filtration, reverse osmosis with pressure exchanger and booster pump, and clean-in-place as provided on the project drawings and data sheets. Delete any section that does not apply to this job.';
    case 'swro-turbo':
      return 'This WET RO system is configured for seawater reverse osmosis with chemical injection and energy recovery turbocharger as provided on the project drawings and data sheets.';
    case 'swro-px-booster':
      return 'This WET RO system is configured for seawater reverse osmosis with chemical injection, pressure exchanger, and booster pump as provided on the project drawings and data sheets.';
    case 'bwro':
      return 'This WET RO system is configured for brackish water reverse osmosis with chemical injection as provided on the project drawings and data sheets.';
    case 'lcsw-5k':
      return 'This WET RO system is a low-capacity seawater RO package (5K class) with process equipment as provided on the project drawings and data sheets.';
    case 'mmf':
      return 'This WET system is a multimedia filtration package. Filtration media, backwash, and related auxiliaries are as provided on the project drawings and data sheets.';
    case 'generic-ro':
    default:
      return 'This WET reverse osmosis system is configured per the project drawings and data sheets. Capacity, recovery, and auxiliaries are project-specific.';
  }
}
