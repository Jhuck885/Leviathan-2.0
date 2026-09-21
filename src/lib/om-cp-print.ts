import type { OmDocContext } from './om-document-html';

export function sessionIsCp(ctx: { projectType?: string; documentNumber?: string }): boolean {
  if (String(ctx.projectType || '').toUpperCase() === 'CP') return true;
  return /MCI[-\u2013\u2014]CP[-\u2013\u2014]/i.test(String(ctx.documentNumber || ''));
}
