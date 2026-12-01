import type { SafetyAlertType } from './om-media';
import { ICON_CHECK } from './icon-check';
import { ICON_DONT } from './icon-dont';
import { ICON_ATTENTION } from './icon-attention';
import { SAFETY_ALERT_SYMBOL_PNG, isZ535Level, z535Panel } from './om-safety-style';

/**
 * Icon data for every alert type. DANGER / WARNING / CAUTION are opaque panel-baked
 * PNGs of the same safety alert symbol. NOTE (NOTICE) has no symbol. CHECK, DONT
 * and ATTENTION are unchanged.
 */
export const SAFETY_ICON_DATA: Record<SafetyAlertType, string> = {
  WARNING: SAFETY_ALERT_SYMBOL_PNG.WARNING,
  CAUTION: SAFETY_ALERT_SYMBOL_PNG.CAUTION,
  NOTE: '',
  DANGER: SAFETY_ALERT_SYMBOL_PNG.DANGER,
  CHECK: ICON_CHECK,
  DONT: ICON_DONT,
  ATTENTION: ICON_ATTENTION,
};

/** Fallback size for CHECK / DONT / ATTENTION and older layout. Z535 symbols use SAFETY_ALERT_SYMBOL_PX. */
export const SAFETY_ICON_SIZE_PX = 26;

export function safetyIconSrc(type: SafetyAlertType): string {
  return SAFETY_ICON_DATA[type];
}

export function safetyIconHasSymbol(type: string): boolean {
  const p = z535Panel(type);
  if (p) return p.symbol;
  return isZ535Level(type) ? false : Boolean(SAFETY_ICON_DATA[type as SafetyAlertType]);
}
