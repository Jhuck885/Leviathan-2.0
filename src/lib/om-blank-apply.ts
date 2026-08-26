import { isBlankOmSession } from './om-blank-flag';

export function shouldUseBlankOm(explicit?: boolean | null): boolean {
  return !!explicit || isBlankOmSession();
}
