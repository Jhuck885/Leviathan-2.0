/** Dash kinds folded to '-' when matching a document number loosely; same order as LOOSE_HYPHENS. */
export const LOOSE_DASHES = '\u2010\u2011\u2012\u2013\u2014\u2015\u2212';
export const LOOSE_HYPHENS = '-------';

/** Upper case with every dash kind as '-'; matches SQL upper(translate(col, LOOSE_DASHES, LOOSE_HYPHENS)). */
export function looseNumberKey(documentNumber: string): string {
  return documentNumber.trim().replace(/[\u2010-\u2015\u2212]/g, '-').toUpperCase();
}
