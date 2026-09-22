/** Division for the open Carta book. Current session only — never scan leftover drafts. */

import { lockDivision } from './om-division-lock';

export function sessionProjectType(): string {
  if (typeof window === 'undefined') return '';
  try {
    const ctx = JSON.parse(localStorage.getItem('mci_om_context') || '{}') as {
      projectType?: string;
      documentNumber?: string;
      num?: string;
    };
    return lockDivision(ctx.projectType, ctx.documentNumber || ctx.num);
  } catch {
    return '';
  }
}

export function sessionSkipsPsPacks(): boolean {
  const t = sessionProjectType();
  return t === 'CP' || t === 'FB';
}
