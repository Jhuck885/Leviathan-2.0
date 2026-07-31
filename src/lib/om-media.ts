/** Media (figures + tables) attached to O&M section fields */

/** Flowtronex table header blue — sampled from FTX O&M Revision History table */
export const FLOWTRONEX_TABLE_BLUE = '#00468B';

/** WET placeholder — refine when WET table sample is locked */
export const WET_TABLE_BLUE = '#0D47A1';

/** Primary document font for all O&M output */
export const OM_FONT_STACK =
  "'Century Gothic', CenturyGothic, AppleGothic, 'Avant Garde', sans-serif";

/** Default figure width as % of content area */
export const DEFAULT_FIGURE_WIDTH_PCT = 50;

export const FIGURE_WIDTH_MIN = 10;
export const FIGURE_WIDTH_MAX = 200;

export const FIGURE_SIZE_PRESETS: { label: string; pct: number }[] = [
  { label: '25%', pct: 25 },
  { label: '50%', pct: 50 },
  { label: '75%', pct: 75 },
  { label: '100%', pct: 100 },
  { label: '150%', pct: 150 },
];

export function tableHeaderBlue(projectType: string): string {
  if (projectType === 'TRT') return WET_TABLE_BLUE;
  return FLOWTRONEX_TABLE_BLUE;
}

export interface SectionImage {
  id: string;
  dataUrl: string;
  caption: string;
  /** Display width as percent of content column (10–200). Default 50. */
  widthPercent?: number;
}

export interface SectionTable {
  id: string;
  headers: string[];
  rows: string[][];
  title?: string;
  /** Column widths as percentages; length matches headers */
  colWidths?: number[];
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

export function clampFigureWidth(pct: number | undefined): number {
  const n = typeof pct === 'number' && !Number.isNaN(pct) ? pct : DEFAULT_FIGURE_WIDTH_PCT;
  return Math.min(FIGURE_WIDTH_MAX, Math.max(FIGURE_WIDTH_MIN, Math.round(n)));
}

export function equalColWidths(count: number): number[] {
  if (count <= 0) return [];
  const w = Math.floor((100 / count) * 100) / 100;
  const widths = Array.from({ length: count }, () => w);
  const sum = widths.reduce((a, b) => a + b, 0);
  widths[widths.length - 1] = Math.round((widths[widths.length - 1] + (100 - sum)) * 100) / 100;
  return widths;
}

export function assignFigureNumbers(
  orderedKeys: string[],
  map: MediaMap
): Map<string, number> {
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
  const headers = ['Column 1', 'Column 2', 'Column 3'];
  return {
    title: '',
    headers,
    colWidths: equalColWidths(headers.length),
    rows: [
      ['', '', ''],
      ['', '', ''],
    ],
  };
}
