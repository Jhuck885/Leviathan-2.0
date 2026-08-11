/**
 * WET (MCI–TRT) O&M standard verbiage — Phase 1 scaffold.
 *
 * Starts as a full copy of the Flowtronex (PS) section structure so TRT
 * documents open with the same 1–11 skeleton. Rewrite treatment-specific
 * language section by section as WET samples are locked.
 *
 * Does NOT enable Flowtronex HMI plate pack (s3_5 stays empty notes).
 */

import { FTX_VERB_SEC1 } from './ftx-verb-sec1';
import { FTX_VERB_SEC2 } from './ftx-verb-sec2';
import { FTX_VERB_SEC3 } from './ftx-verb-sec3';
import { FTX_VERB_SEC4 } from './ftx-verb-sec4';
import { FTX_VERB_SEC5 } from './ftx-verb-sec5';

const PACK_NOTE =
  'Manufacturer and component documentation for this section is provided as an attached PDF pack. ' +
  'Merge the section PDF in Adobe Acrobat after generating the Leviathan body. ' +
  'On the internal Windows host, packs will merge automatically from disk storage.';

/** Starting text map for TRT — edit in builder; replace with official WET copy over time. */
export const WET_STANDARD_VERBIAGE: Record<string, string> = {
  ...FTX_VERB_SEC1,
  ...FTX_VERB_SEC2,
  ...FTX_VERB_SEC3,
  s3_5: '', // WET HMI (if any) is user-owned plates — no FTX pump-station pack
  ...FTX_VERB_SEC4,
  ...FTX_VERB_SEC5,
  s6: PACK_NOTE,
  s7: PACK_NOTE,
  s8: PACK_NOTE,
  s9: PACK_NOTE,
  s10: PACK_NOTE,
  s11: PACK_NOTE,
};

export function applyWetStandardVerbiage(
  fields: Record<string, string>,
  opts?: { overwrite?: boolean }
): Record<string, string> {
  const overwrite = opts?.overwrite === true;
  const next = { ...fields };
  for (const [id, text] of Object.entries(WET_STANDARD_VERBIAGE)) {
    if (!text) continue;
    if (overwrite || !String(next[id] || '').trim()) {
      next[id] = text;
    }
  }
  return next;
}

export function isWetProject(projectType: string): boolean {
  return (projectType || '').toUpperCase() === 'TRT';
}
