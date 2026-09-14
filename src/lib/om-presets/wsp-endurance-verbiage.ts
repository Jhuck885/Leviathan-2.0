import { WSP_ENDURANCE_FIELDS_A } from './wsp-endurance-a';
import { WSP_ENDURANCE_FIELDS_B } from './wsp-endurance-b';
import { WSP_ENDURANCE_FIELDS_C } from './wsp-endurance-c';

/** Verbatim bake of MCI Endurance PS Written Specs Template Rev. D. */
export const WSP_ENDURANCE_FIELDS: Record<string, string> = {
  ...WSP_ENDURANCE_FIELDS_A,
  ...WSP_ENDURANCE_FIELDS_B,
  ...WSP_ENDURANCE_FIELDS_C,
};

export function applyWspEnduranceVerbiage(fields: Record<string, string>): Record<string, string> {
  return { ...WSP_ENDURANCE_FIELDS, ...fields };
}
