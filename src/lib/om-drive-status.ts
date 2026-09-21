import { DRIVE_DRAFTS_FOLDER_URL } from './drive-cabinet';

export { DRIVE_DRAFTS_FOLDER_URL };

/** Map leftover Neon copy to the vault writers actually use. */
export function writerSaveStatus(raw?: string | null): string {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (/Neon not connected|browser only|server unreachable/i.test(s)) {
    return 'Drive not connected — saved in this browser only';
  }
  if (/Neon|server \+ browser/i.test(s)) {
    return 'Saved to Google Drive';
  }
  if (/AutoSaved locally/i.test(s)) {
    return 'Saved in this browser';
  }
  return s.replace(/Neon/gi, 'Google Drive');
}
