/**
 * STALE SKELETON. Do not import for the builder.
 * Runtime books live in src/lib/om-template-select.ts
 *
 *   PS  → Flowtronex 11-pack
 *   TRT → WET
 *   CP  → VMS OMM (never this Flowtronex object)
 */

import type { OmTemplate } from '../types';

export const FLOWTRONEX_PS_TEMPLATE: OmTemplate = {
  id: 'flowtronex-ps-standard',
  name: 'Flowtronex Pump Station Standard',
  division: 'flowtronex',
  branding: 'flowtronex',
  description: 'Standard O&M structure for Flowtronex / MCI Pump Stations (PS)',
  majorTitles: {
    1: 'Introduction',
    2: 'Installation',
    3: 'Operation and Alarms',
    4: 'Maintenance',
    5: 'Troubleshooting',
    6: 'Pumps and Motors',
    7: 'Mechanical Components',
    8: 'Electrical Components',
    9: 'Instrumentation Components',
    10: 'Mechanical and Electrical Drawings',
    11: 'Appendix',
  },
  sections: [
    // Will be fully populated from the official FTX Turf MPC manual
    { id: 's1_1', major: 1, level: 2, number: '1.1', title: 'Purpose' },
    { id: 's1_2', major: 1, level: 2, number: '1.2', title: 'Disclaimer' },
    { id: 's1_3', major: 1, level: 2, number: '1.3', title: 'Safety Information' },
    // ... remaining sections to be extracted next
  ],
};

export const WET_RO_TEMPLATE: OmTemplate = {
  id: 'wet-ro-standard',
  name: 'WET RO / Treatment Standard',
  division: 'wet',
  branding: 'wet',
  description: 'Standard O&M structure for WET Treatment / RO systems (TRT)',
  majorTitles: {
    1: 'Introduction',
    2: 'System Description',
    3: 'Installation',
    4: 'Operation',
    5: 'General Maintenance',
    6: 'Troubleshooting Guide',
    7: 'Pump and Motors',
    8: 'Mechanical Components',
    9: 'Electrical Components',
    10: 'Instrumentation',
    11: 'Mechanical and Electrical Drawings',
  },
  sections: [
    // Matches the current om-builder.html structure + official WET SWRO template
    { id: 's1_1', major: 1, level: 2, number: '1.1', title: 'Purpose' },
    { id: 's1_1_1', major: 1, level: 3, number: '1.1.1', title: 'Disclaimer and Limitations' },
    { id: 's1_1_2', major: 1, level: 3, number: '1.1.2', title: 'Document Structure' },
    { id: 's1_2_1', major: 1, level: 3, number: '1.2.1', title: 'Safety Instructions' },
    // ... remaining sections to be fully expanded next
  ],
};

export const OM_TEMPLATES: OmTemplate[] = [FLOWTRONEX_PS_TEMPLATE, WET_RO_TEMPLATE];

export function getTemplateForProjectType(projectType: string): OmTemplate {
  if (projectType === 'TRT') return WET_RO_TEMPLATE;
  return FLOWTRONEX_PS_TEMPLATE; // PS / FB only — CP uses src/lib/om-template-cp-vms.ts
}
