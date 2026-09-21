/**
 * Google Drive cabinet for Carta.
 * Vercel is the app. This folder tree is the file vault.
 * // SHAREPOINT ADAPTER POINT — same IDs until Graph replaces Drive.
 */

export const LEVIATHAN_DRIVE_ROOT_ID = '190jJlBUQdQ3y2jMQmphq64AKFxkMnn1-';

export const DRIVE_FOLDERS = {
  root: LEVIATHAN_DRIVE_ROOT_ID,
  templates: '1Xm4wiLlYM8EynXgh0UC0fGkhZLLQw8Bo',
  wordGoBys: '1YQ2HE-LaGL3uNCSMhD1C7XSnSm4kp4GK',
  pdfs: '10Rapd2BAoMHaqjZe-sbg6O2yeOrBZAj_',
  components: '1MlzJmeskUX4x79vLUntE80RCoWbOR2lW',
  cartaProcedures: '19tKNkb8pR3zXT-SfnBwmofAB3VBi558g',
  drafts: '1nqw93KawERrhjSnXzR_tmHlppNetis2Z',
} as const;

export const DRIVE_DRAFTS_FOLDER_ID =
  process.env.LEVIATHAN_DRIVE_DRAFTS_FOLDER_ID || DRIVE_FOLDERS.drafts;

export const DRIVE_DRAFTS_FOLDER_URL =
  'https://drive.google.com/drive/folders/' + DRIVE_DRAFTS_FOLDER_ID;

export function draftFileName(documentNumber: string): string {
  const safe = String(documentNumber || 'DRAFT')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[^A-Za-z0-9._\-]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '');
  return `${safe}-DRAFT.json`;
}
