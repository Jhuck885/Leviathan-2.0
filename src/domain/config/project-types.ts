import type { ProjectTypeConfig, ProjectTypeCode, Division } from '../types';

/**
 * Canonical project type configuration.
 * Source of truth for labels and division mapping.
 * Later: load from ConfigRepository / SharePoint list.
 */
export const PROJECT_TYPES: ProjectTypeConfig[] = [
  {
    code: 'PS',
    name: 'Pump Station',
    division: 'flowtronex',
    branding: 'flowtronex',
  },
  {
    code: 'CP',
    name: 'Control Panel',
    division: 'flowtronex',
    branding: 'flowtronex',
  },
  {
    code: 'TRT',
    name: 'Treatment',
    division: 'wet',
    branding: 'wet',
  },
  {
    code: 'FB',
    name: 'FloBoy',
    division: 'floboy',
    branding: 'flowtronex', // FloBoy uses Flowtronex family branding for now
  },
];

export function getProjectType(code: ProjectTypeCode): ProjectTypeConfig {
  const found = PROJECT_TYPES.find((p) => p.code === code);
  if (!found) throw new Error(`Unknown project type: ${code}`);
  return found;
}

export function getDivisionFromProjectType(code: ProjectTypeCode): Division {
  return getProjectType(code).division;
}

export function getBrandingFromProjectType(code: ProjectTypeCode): 'flowtronex' | 'wet' {
  return getProjectType(code).branding;
}
