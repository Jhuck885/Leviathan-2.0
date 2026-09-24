import { DRIVE_DRAFTS_FOLDER_URL } from './drive-cabinet';

export { DRIVE_DRAFTS_FOLDER_URL };

export function writerSaveStatus(raw?: string | null): string {
  const s = String(raw || '').trim();
  if (!s) return '';
  return s.replace(/Neon/gi, 'the server');
}
