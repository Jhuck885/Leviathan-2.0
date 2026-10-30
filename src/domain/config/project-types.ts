import type { ProjectTypeConfig, ProjectTypeCode, Division } from '../types';


/** Shared cover job-title default when a division has no branded wording. */
export const SHARED_DEFAULT_COVER_JOB_TITLE = 'Project';

export const PROJECT_TYPES: ProjectTypeConfig[] = [
  {
    code: 'PS',
    name: 'Pump Station',
    division: 'flowtronex',
    branding: 'flowtronex',
    defaultCoverJobTitle: 'FTX Standard Turf MPC System',
  },
  {
    code: 'FB',
    name: 'FloBoy',
    division: 'floboy',
    branding: 'floboy',
    defaultCoverJobTitle: 'FloBoy Standard Turf System',
  },
  {
    code: 'CP',
    name: 'Control Panel',
    division: 'mci',
    branding: 'mci',
    defaultCoverJobTitle: SHARED_DEFAULT_COVER_JOB_TITLE,
  },
  {
    code: 'TRT',
    name: 'Treatment',
    division: 'wet',
    branding: 'wet',
    defaultCoverJobTitle: SHARED_DEFAULT_COVER_JOB_TITLE,
  },
  {
    code: 'ENG',
    name: 'Engineering',
    division: 'mci',
    branding: 'mci',
    defaultCoverJobTitle: SHARED_DEFAULT_COVER_JOB_TITLE,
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


/** Cover job-title default for a project type code (unknown → shared default). */
export function defaultCoverJobTitleFor(code: string | null | undefined): string {
  const c = String(code || '').toUpperCase().trim();
  const found = PROJECT_TYPES.find((p) => p.code === c);
  return found?.defaultCoverJobTitle ?? SHARED_DEFAULT_COVER_JOB_TITLE;
}
