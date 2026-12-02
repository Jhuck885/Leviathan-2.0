import type { SafetyAlertType } from './om-media';
import { ICON_WARNING } from './icon-warning';
import { ICON_CAUTION } from './icon-caution';
import { ICON_NOTE } from './icon-note';
import { ICON_DANGER } from './icon-danger';
import { ICON_CHECK } from './icon-check';
import { ICON_DONT } from './icon-dont';
import { ICON_ATTENTION } from './icon-attention';
import { isZ535Level, z535Panel } from './om-safety-style';

/**
 * Icon for every alert type. DANGER (gear), WARNING (yellow triangle), CAUTION
 * (red triangle) and NOTE (blue circle i, shown as NOTICE) are the original
 * legend icons. CHECK, DONT and ATTENTION are unchanged.
 */
export const SAFETY_ICON_DATA: Record<SafetyAlertType, string> = {
  WARNING: ICON_WARNING,
  CAUTION: ICON_CAUTION,
  NOTE: ICON_NOTE,
  DANGER: ICON_DANGER,
  CHECK: ICON_CHECK,
  DONT: ICON_DONT,
  ATTENTION: ICON_ATTENTION,
};

/** Drawn size of a boxed alert icon (px). In-cell chips scale it to one text line. */
export const SAFETY_ICON_SIZE_PX = 26;

export function safetyIconSrc(type: SafetyAlertType): string {
  return SAFETY_ICON_DATA[type];
}

export function safetyIconHasSymbol(type: string): boolean {
  const p = z535Panel(type);
  if (p) return p.symbol;
  return isZ535Level(type) ? false : Boolean(SAFETY_ICON_DATA[type as SafetyAlertType]);
}
