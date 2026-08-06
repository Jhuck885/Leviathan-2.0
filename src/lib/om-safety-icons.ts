/** Embedded safety icon data URLs — displayed at 26px */
import type { SafetyAlertType } from './om-media';
import { ICON_WARNING } from './icon-warning';
import { ICON_CAUTION } from './icon-caution';
import { ICON_NOTE } from './icon-note';
import { ICON_DANGER } from './icon-danger';

export const SAFETY_ICON_DATA: Record<SafetyAlertType, string> = {
  WARNING: ICON_WARNING,
  CAUTION: ICON_CAUTION,
  NOTE: ICON_NOTE,
  DANGER: ICON_DANGER,
};

export const SAFETY_ICON_SIZE_PX = 26;
