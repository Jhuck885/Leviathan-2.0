/** Media (figures + tables) attached to O&M section fields */

/** Flowtronex table header blue — sampled from FTX O&M Revision History table */
export const FLOWTRONEX_TABLE_BLUE = '#00468B';

/** WET placeholder — refine when WET table sample is locked */
export const WET_TABLE_BLUE = '#0D47A1';

export function tableHeaderBlue(projectType: string): string {
  // TRT → WET; PS / CP / FB → Flowtronex
  if (projectType === 'TRT') return WET_TABLE_BLUE;
  return FLOWTRONEX_TABLE_BLUE;
}

export interface SectionImage {
  id: string;
  /** data URL (base64) for MVP client-side storage */
  dataUrl: string;
  /** Text after "Figure – N" */
  caption: string;
}

export interface SectionTable {
  id: string;
  headers: string[];
  rows: string[][];
  /** Optional table title above the grid */
  title?: string;
}

export interface SectionMedia {
  images: SectionImage[];
  tables: SectionTable[];
}

export type MediaMap = Record<string, SectionMedia>;

export function emptyMedia(): SectionMedia {
  return { images: [], tables: [] };
}

export function getMedia(map: MediaMap, key: string): SectionMedia {
  return map[key] || emptyMedia();
}

/** Assign sequential figure numbers in document order */
export function assignFigureNumbers(
  orderedKeys: string[],
  map: MediaMap
): Map<string, number> {
  // key = `${sectionKey}::${imageId}` → figure number
  const out = new Map<string, number>();
  let n = 0;
  orderedKeys.forEach((sectionKey) => {
    const media = map[sectionKey];
    if (!media) return;
    media.images.forEach((img) => {
      n += 1;
      out.set(`${sectionKey}::${img.id}`, n);
    });
  });
  return out;
}

export function newImageId(): string {
  return 'img_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
}

export function newTableId(): string {
  return 'tbl_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
}

export function defaultTable(): Omit<SectionTable, 'id'> {
  return {
    title: '',
    headers: ['Column 1', 'Column 2', 'Column 3'],
    rows: [
      ['', '', ''],
      ['', '', ''],
    ],
  };
}
