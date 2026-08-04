import { emptyFieldMap } from '@/lib/om-template';
import { applyFtxStandardVerbiage } from '@/lib/om-presets/ftx-standard-verbiage';

/**
 * Build starting field map for the O&M builder.
 * PS (Flowtronex) gets standard Turf MPC REVB verbiage for empty fields.
 * Draft values always win over defaults.
 */
export function initialOmFields(
  projectType: string,
  draftFields?: Record<string, string> | null
): Record<string, string> {
  let fields = emptyFieldMap();
  if (draftFields && typeof draftFields === 'object') {
    fields = { ...fields, ...draftFields };
  }
  if ((projectType || '').toUpperCase() === 'PS') {
    fields = applyFtxStandardVerbiage(fields);
  }
  return fields;
}
