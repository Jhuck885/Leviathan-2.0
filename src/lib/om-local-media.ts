/**
 * Browser-only media mirror.
 *
 * Neon receives a size-capped mediaMap (mediaMapForDraftSave).
 * This module keeps the FULL mediaMap (with dataUrls) in localStorage
 * so a hard refresh can restore figures the server may have stripped.
 */

import type { MediaMap } from './om-media';
import { mergeMediaMaps } from './om-draft-merge';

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

export function saveLocalMediaMirror(documentNumber: string, map: MediaMap): void {
  if (typeof window === 'undefined' || !documentNumber) return;
  try {
    localStorage.setItem(mediaKey(documentNumber), JSON.stringify(map || {}));
  } catch (err) {
    // Quota exceeded — try a lighter pass (drop empty keys only)
    console.warn('Local media mirror save failed (quota?):', err);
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
      localStorage.setItem(mediaKey(documentNumber), JSON.stringify(slim));
    } catch {
      // give up — server draft still has metadata
    }
  }
}

/** Merge server/local draft media with the dedicated media mirror (mirror wins on dataUrl). */
export function applyLocalMediaMirror(
  documentNumber: string,
  mediaMap: MediaMap | undefined
): MediaMap {
  const mirror = loadLocalMediaMirror(documentNumber);
  if (!mirror) return mediaMap || {};
  return mergeMediaMaps(mediaMap, mirror);
}
