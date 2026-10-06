/** Embedded safety icon data URLs — displayed at 26px */
import type { SafetyAlertType } from './om-media';
import { ICON_WARNING } from './icon-warning';
import { ICON_CAUTION } from './icon-caution';
import { ICON_NOTE } from './icon-note';
import { ICON_DANGER } from './icon-danger';
import { ICON_CHECK } from './icon-check';
import { ICON_DONT } from './icon-dont';
import { ICON_ATTENTION } from './icon-attention';

export const SAFETY_ICON_DATA: Record<SafetyAlertType, string> = {
  WARNING: ICON_WARNING,
  CAUTION: ICON_CAUTION,
  NOTE: ICON_NOTE,
  DANGER: ICON_DANGER,
  CHECK: ICON_CHECK,
  DONT: ICON_DONT,
  ATTENTION: ICON_ATTENTION,
};

export const SAFETY_ICON_SIZE_PX = 26;
