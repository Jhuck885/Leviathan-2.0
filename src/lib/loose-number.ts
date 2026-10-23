/** Dash kinds folded to '-' when matching a document number loosely; same order as LOOSE_HYPHENS. */
export const LOOSE_DASHES = '\u2010\u2011\u2012\u2013\u2014\u2015\u2212';
export const LOOSE_HYPHENS = '-------';
/** The characters JavaScript's \s and trim() treat as white space; each run becomes one space. */
export const LOOSE_SPACES = '\t\n\u000b\f\r \u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000\ufeff';
const SPACE_RUN = new RegExp(`[${LOOSE_SPACES}]+`, 'g');

/**
 * Upper case, every dash kind as '-', every run of white space as one space, trimmed.
 * Matches looseNumberSql() in loose-number-sql.ts.
 */
export function looseNumberKey(documentNumber: string): string {
  return documentNumber.replace(/[\u2010-\u2015\u2212]/g, '-').replace(SPACE_RUN, ' ').trim().toUpperCase();
}
