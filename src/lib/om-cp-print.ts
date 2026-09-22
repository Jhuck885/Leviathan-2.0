import { lockDivision } from './om-division-lock';

export function sessionIsCp(ctx: { projectType?: string; documentNumber?: string }): boolean {
  return lockDivision(ctx.projectType, ctx.documentNumber) === 'CP';
}
