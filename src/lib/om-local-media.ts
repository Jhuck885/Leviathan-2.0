

import type { MediaMap } from './om-media';
import { mergeMediaMaps } from './om-draft-merge';
import { writeWithRoom } from './om-local-book-cache';

function mediaKey(documentNumber: string): string {
  return 'mci_om_media_' + documentNumber;
}

export function loadLocalMediaMirror(documentNumber: string, read?: (key: string) => string | null): MediaMap | null {
  if (typeof window === 'undefined' || !documentNumber) return null;
  try {
    const raw = read ? read(mediaKey(documentNumber)) : localStorage.getItem(mediaKey(documentNumber));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    return parsed as MediaMap;
  } catch {
    return null;
  }
}

/**
 * The local backup keeps no PDF bytes for stored PDFs (the server holds them). Only a PDF whose
 * upload failed (kept for this session) keeps its bytes, so it is not lost before it is stored.
 */
export function withoutStoredPdfBytes(map: MediaMap): MediaMap {
  let out: MediaMap | null = null;
  for (const k of Object.keys(map || {})) {
    const m = map[k];
    if (!m?.pdfs?.some((p) => p.blob?.pathname && p.dataUrl)) continue;
    out = out || { ...map };
    out[k] = { ...m, pdfs: m.pdfs.map((p) => (p.blob?.pathname && p.dataUrl ? { ...p, dataUrl: '' } : p)) };
  }
  return out || map;
}

export function saveLocalMediaMirror(documentNumber: string, map: MediaMap): void {
  if (typeof window === 'undefined' || !documentNumber) return;
  map = withoutStoredPdfBytes(map || {});
  const json = JSON.stringify(map);
  try {
    // When the browser is full, older books' copies the server already holds make room first.
    if (!writeWithRoom(localStorage, () => localStorage.setItem(mediaKey(documentNumber), json), { openDoc: documentNumber })) {
      throw new Error('Local storage is full');
    }
  } catch (err) {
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
          (m.bodyAlign && m.bodyAlign !== 'left') ||
          m.startOnNewPage === true;
        if (has) slim[k] = m;
      });
      localStorage.setItem(mediaKey(documentNumber), JSON.stringify(slim));
    } catch {
      
    }
  }
}


export function applyLocalMediaMirror(
  documentNumber: string,
  mediaMap: MediaMap | undefined,
  read?: (key: string) => string | null
): MediaMap {
  const mirror = loadLocalMediaMirror(documentNumber, read);
  if (!mirror) return mediaMap || {};
  return mergeMediaMaps(mediaMap, mirror);
}
