

import type { MediaMap } from './om-media';
import { mergeMediaMaps } from './om-draft-merge';
import { writeWithRoom } from './om-local-book-cache';

function mediaKey(documentNumber: string): string {
  return 'mci_om_media_' + documentNumber;
}

export function loadLocalMediaMirror(documentNumber: string): MediaMap | null {
  if (typeof window === 'undefined' || !documentNumber) return null;
  try {
    const raw = localStorage.getItem(mediaKey(documentNumber));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    return parsed as MediaMap;
  } catch {
    return null;
  }
}

/** Quota / write failures: warn once per page load, never spam the console on every keystroke. */
let mediaMirrorQuotaWarned = false;

/** Test helper: reset the once-warn flag. */
export function resetLocalMediaMirrorQuotaWarn(): void {
  mediaMirrorQuotaWarned = false;
}

export function saveLocalMediaMirror(documentNumber: string, map: MediaMap): void {
  if (typeof window === 'undefined' || !documentNumber) return;
  const json = JSON.stringify(map || {});
  try {
    // When the browser is full, older books' copies the server already holds make room first.
    if (!writeWithRoom(localStorage, () => localStorage.setItem(mediaKey(documentNumber), json), { openDoc: documentNumber })) {
      throw new Error('Local storage is full');
    }
  } catch (err) {
    if (!mediaMirrorQuotaWarned) {
      mediaMirrorQuotaWarned = true;
      console.warn('Local media mirror save failed (quota?):', err);
    }
    try {
      const slim: MediaMap = {};
      Object.keys(map || {}).forEach((k) => {
        const m = map[k];
        if (!m) return;
        const has =
          (m.images && m.images.length) ||
          (m.tables && m.tables.length) ||
          (m.alerts && m.alerts.length) ||
          (m.hmiPlates && m.hmiPlates.length) ||
          (m.pdfs && m.pdfs.length) ||
          (m.textBoxes && m.textBoxes.some((box) => (box.content || '').trim())) ||
          (m.textBox && (m.textBox.content || '').trim()) ||
          (m.bodyAlign && m.bodyAlign !== 'left');
        if (has) slim[k] = m;
      });
      // Slim write also goes through room pruning so a full store does not throw again.
      writeWithRoom(localStorage, () => localStorage.setItem(mediaKey(documentNumber), JSON.stringify(slim)), {
        openDoc: documentNumber,
      });
    } catch {
      
    }
  }
}


export function applyLocalMediaMirror(
  documentNumber: string,
  mediaMap: MediaMap | undefined
): MediaMap {
  const mirror = loadLocalMediaMirror(documentNumber);
  if (!mirror) return mediaMap || {};
  return mergeMediaMaps(mediaMap, mirror);
}
