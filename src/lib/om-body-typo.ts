/**
 * Body typography — one source of truth for section body text (print, preview,
 * PDF HTML, builder canvas, and the backup PDF writer).
 *
 * Mirrors COVER_SPACING: Designer drops new defaults here as one-line changes.
 * Headings, cover and TOC chrome keep their own sizes; only body content tracks
 * OM_BODY_TYPO / the per-book Body text size control.
 *
 * Units: print/preview/builder use px; the backup writer uses pt (scaled with
 * the default so 13px body ↔ 12pt backup).
 */
export const OM_BODY_TYPO = {
  /**
   * Default body size (px). Print/preview were 11; default is +2 = 13 so print
   * and PDF match the builder screen (VERT, Nov 2). Body text size control
   * changes builder and print together.
   */
  bodyPx: 13,
  /** Allowed values on the Body text size control. */
  choicesPx: [11, 12, 13, 14, 16] as const,
  /** Table titles sit this many px above body (was 12 when body was 11). */
  tableTitleDeltaPx: 1,
  /**
   * Backup PDF writer body size (pt) at the default bodyPx. Was 10 when body
   * print was 11; scaled +2 with the default bump.
   */
  backupPt: 12,
  lineHeight: 1.45,
} as const;

export type OmBodyTypo = typeof OM_BODY_TYPO;
export type OmBodySizePx = (typeof OM_BODY_TYPO.choicesPx)[number];

/** True when `n` is one of the Body text size control values. */
export function isOmBodySizePx(n: unknown): n is OmBodySizePx {
  return typeof n === 'number' && (OM_BODY_TYPO.choicesPx as readonly number[]).includes(n);
}

/**
 * Resolve a stored or UI body size to a valid px value. Unknown / missing → default.
 * Opening a book never invents a stored size: callers omit the field when it is default.
 */
export function resolveBodyPx(raw: unknown): OmBodySizePx {
  const n = typeof raw === 'number' ? raw : typeof raw === 'string' && raw.trim() !== '' ? Number(raw) : NaN;
  return isOmBodySizePx(n) ? n : OM_BODY_TYPO.bodyPx;
}

/** Table title size: body + tableTitleDeltaPx. */
export function tableTitlePx(bodyPx: number = OM_BODY_TYPO.bodyPx): number {
  return resolveBodyPx(bodyPx) + OM_BODY_TYPO.tableTitleDeltaPx;
}

/**
 * Backup writer body pt for a given body px. Tracks the default (13→12) one-for-one
 * so picking 11/12/14/16 shifts the backup writer by the same delta.
 */
export function backupBodyPt(bodyPx: number = OM_BODY_TYPO.bodyPx): number {
  return OM_BODY_TYPO.backupPt + (resolveBodyPx(bodyPx) - OM_BODY_TYPO.bodyPx);
}

/**
 * Persistable bodyFontSize: only a non-default choice. Default / invalid → undefined
 * so opening a book never writes the field and the save fingerprint stays clean.
 */
export function persistableBodyFontSize(raw: unknown): OmBodySizePx | undefined {
  const n = typeof raw === 'number' ? raw : typeof raw === 'string' && raw.trim() !== '' ? Number(raw) : NaN;
  if (!isOmBodySizePx(n) || n === OM_BODY_TYPO.bodyPx) return undefined;
  return n;
}

/** CSS custom property name used by print HTML inline body styles. */
export const OM_BODY_CSS_VAR = '--om-body-px';

/** Inline `font-size` for body content that must track the book size. */
export function bodyFontSizeCss(): string {
  return `var(${OM_BODY_CSS_VAR}, ${OM_BODY_TYPO.bodyPx}px)`;
}

/** Inline `font-size` for table titles (body + 1px). */
export function tableTitleFontSizeCss(): string {
  return `calc(var(${OM_BODY_CSS_VAR}, ${OM_BODY_TYPO.bodyPx}px) + ${OM_BODY_TYPO.tableTitleDeltaPx}px)`;
}

/** Read data-om-body-px from print HTML (buildOmDocumentHtml). Missing → default. */
export function bodyPxFromHtml(html: string): OmBodySizePx {
  const m = /data-om-body-px=["']?(\d+)/i.exec(html || '');
  return resolveBodyPx(m ? Number(m[1]) : undefined);
}

