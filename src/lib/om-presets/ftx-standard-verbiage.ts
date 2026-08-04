/**
 * Flowtronex Standard Turf MPC O&M — fixed verbiage (REVB baseline).
 * Loads for MCI–PS projects. Editable in builder. Dynamic fields flagged later.
 */
import { FTX_VERB_SEC1 } from './ftx-verb-sec1';
import { FTX_VERB_SEC2 } from './ftx-verb-sec2';
import { FTX_VERB_SEC3 } from './ftx-verb-sec3';
import { FTX_VERB_SEC4 } from './ftx-verb-sec4';
import { FTX_VERB_SEC5 } from './ftx-verb-sec5';

const PACK_NOTE =
  'Manufacturer and component documentation for this section is provided as an attached PDF pack. ' +
  'For the Vercel POC, merge the section PDF in Adobe Acrobat after generating the Leviathan body. ' +
  'On the internal Windows host, packs will merge automatically from disk storage.';

export const FTX_STANDARD_VERBIAGE: Record<string, string> = {
  ...FTX_VERB_SEC1,
  ...FTX_VERB_SEC2,
  ...FTX_VERB_SEC3,
  s3_5: '', // HMI preset injects screens; optional project notes only
  ...FTX_VERB_SEC4,
  ...FTX_VERB_SEC5,
  s6: PACK_NOTE,
  s7: PACK_NOTE,
  s8: PACK_NOTE,
  s9: PACK_NOTE,
  s10: PACK_NOTE,
  s11: PACK_NOTE,
};

/** Apply standard FTX verbiage for PS projects (does not overwrite non-empty draft fields). */
export function applyFtxStandardVerbiage(
  fields: Record<string, string>,
  opts?: { overwrite?: boolean }
): Record<string, string> {
  const overwrite = opts?.overwrite === true;
  const next = { ...fields };
  for (const [id, text] of Object.entries(FTX_STANDARD_VERBIAGE)) {
    if (!text) continue;
    if (overwrite || !String(next[id] || '').trim()) {
      next[id] = text;
    }
  }
  return next;
}
