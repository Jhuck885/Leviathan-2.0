import type { ProjectTypeConfig, ProjectTypeCode, Division } from '../types';

/**
 * Canonical project type → division → branding.
 *
 * LOCKED (do not re-lump):
 *   MCI–PS–…  → Flowtronex
 *   MCI–FB–…  → FloBoy
 *   MCI–CP–…  → MCI
 *   MCI–TRT–… → WET
 *
 * // SHAREPOINT ADAPTER POINT — later: load from ConfigRepository / list
 */
export const PROJECT_TYPES: ProjectTypeConfig[] = [
  {
    code: 'PS',
    name: 'Pump Station',
    division: 'flowtronex',
    branding: 'flowtronex',
  },
  {
    code: 'FB',
    name: 'FloBoy',
    division: 'floboy',
    branding: 'floboy',
  },
  {
    code: 'CP',
    name: 'Control Panel',
    division: 'mci',
    branding: 'mci',
  },
  {
    code: 'TRT',
    name: 'Treatment',
    division: 'wet',
    branding: 'wet',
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

export function getBrandingFromProjectType(
  code: ProjectTypeCode
): ProjectTypeConfig['branding'] {
  return getProjectType(code).branding;
}
