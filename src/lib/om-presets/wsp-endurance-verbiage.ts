import { WSP_ENDURANCE_FIELDS_A } from './wsp-endurance-a';
import { WSP_ENDURANCE_FIELDS_A2 } from './wsp-endurance-a2';
import { WSP_ENDURANCE_FIELDS_A3 } from './wsp-endurance-a3';
import { WSP_ENDURANCE_FIELDS_B1 } from './wsp-endurance-b1';
import { WSP_ENDURANCE_FIELDS_B2 } from './wsp-endurance-b2';
import { WSP_ENDURANCE_FIELDS_C } from './wsp-endurance-c';

export const WSP_ENDURANCE_FIELDS: Record<string, string> = {
  ...WSP_ENDURANCE_FIELDS_A,
  ...WSP_ENDURANCE_FIELDS_A2,
  ...WSP_ENDURANCE_FIELDS_A3,
  ...WSP_ENDURANCE_FIELDS_B1,
  ...WSP_ENDURANCE_FIELDS_B2,
  ...WSP_ENDURANCE_FIELDS_C,
};
