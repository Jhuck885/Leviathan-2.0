/**
 * WET (MCI–TRT) O&M system templates.
 *
 * Selected at document-number generation when project type is TRT + O&M.
 * Stored on the draft context as `wetTemplateId` and used by getOmTemplate().
 *
 * SWRO with Turbo = production baseline from PLAYA 3 RO+CI+Turbo manual.
 * Other templates share the same section skeleton for now; section titles and
 * intro copy adjust by system type. Tables remain project-editable.
 */

export type WetTemplateId =
  | 'bwro'
  | 'generic-ro'
  | 'lcsw-5k'
  | 'mmf'
  | 'swro-px-booster'
  | 'swro-turbo';

export type WetTemplateMeta = {
  id: WetTemplateId;
  /** Dropdown label — matches MCI internal template names */
  label: string;
  /** Short hint under the select */
  hint: string;
};

/** Order matches the internal template list the writers use. */
export const WET_OM_TEMPLATES: readonly WetTemplateMeta[] = [
  {
    id: 'bwro',
    label: 'BWRO O&M Template',
    hint: 'Brackish water RO — cartridge prefiltration, HP pump, optional energy recovery',
  },
  {
    id: 'generic-ro',
    label: 'Generic RO O&M Template',
    hint: 'General RO train — customize sections for site-specific process',
  },
  {
    id: 'lcsw-5k',
    label: 'LCSW 5K O&M Manual',
    hint: 'Low-capacity seawater RO (~5K class) — compact SWRO package',
  },
  {
    id: 'mmf',
    label: 'MMF O&M Template',
    hint: 'Multimedia filtration package — backwash / media focused',
  },
  {
    id: 'swro-px-booster',
    label: 'SWRO with PX and Booster Pump O&M Template',
    hint: 'Seawater RO with pressure exchanger + booster pump energy recovery',
  },
  {
    id: 'swro-turbo',
    label: 'SWRO with Turbo O&M Template',
    hint: 'Seawater RO + chem injection + turbocharger (PLAYA / typical turbo baseline)',
  },
] as const;

export function getWetTemplateMeta(id: string | undefined | null): WetTemplateMeta | null {
  if (!id) return null;
  return WET_OM_TEMPLATES.find((t) => t.id === id) || null;
}

export function isWetTemplateId(id: string | undefined | null): id is WetTemplateId {
  return !!id && WET_OM_TEMPLATES.some((t) => t.id === id);
}

/** Default when TRT O&M opens without a selection (legacy drafts). */
export const DEFAULT_WET_TEMPLATE_ID: WetTemplateId = 'swro-turbo';

/**
 * Per-template overrides on shared RO skeleton titles / energy-recovery wording.
 * Full structural forks (e.g. pure MMF) can expand here later.
 */
export function wetEnergyRecoveryTitle(id: WetTemplateId): string {
  switch (id) {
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
  switch (id) {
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
