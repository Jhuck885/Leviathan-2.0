/** Media (figures + tables + safety alerts + PDF packs + HMI plates) attached to O&M section fields */

import { brandTableBlue } from './brand-logos';

/** Flowtronex table header blue — sampled from FTX O&M Revision History table */
export const FLOWTRONEX_TABLE_BLUE = '#00468B';

/** WET table / major heading blue — Pantone 306 C (locked 2026-08-11) */
export const WET_TABLE_BLUE = '#17B0E6';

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

/**
 * Per-file soft limit for browser session attach + client-side merge.
 * localStorage cannot hold these — Save Draft stores metadata only.
 * ~1000-page final books with many large packs need server-side merge on Windows host.
 */
export const PDF_ATTACH_MAX_BYTES = 150 * 1024 * 1024; // 150 MB

/** Warn in UI when a single pack is above this size */
export const PDF_ATTACH_WARN_BYTES = 40 * 1024 * 1024; // 40 MB

/**
 * Per-image dataUrl cap for Neon / local draft JSON.
 * After canvas compress (max edge 1100, JPEG ~0.72) typical figures are 40–180k chars.
 * 2.5M chars ≈ ~1.8 MB binary — enough headroom for HMI plates + figures.
 * PDFs are still never persisted (metadata only).
 */
export const DRAFT_DATAURL_MAX_CHARS = 2_500_000;

/** Section field ids that primarily hold vendor/component PDF packs */
export const PDF_PACK_SECTION_IDS = ['s6', 's7', 's8', 's9', 's10', 's11'] as const;

export function isPdfPackSection(fieldId: string): boolean {
  return (PDF_PACK_SECTION_IDS as readonly string[]).includes(fieldId);
}

/** Table header color by project type brand (PS / FB / CP / TRT) */
export function tableHeaderBlue(projectType: string): string {
  return brandTableBlue(projectType);
}

export interface SectionImage {
  id: string;
  dataUrl: string;
  caption: string;
  /** Display width as percent of content column (10–200). Default 50. */
  widthPercent?: number;
}

/**
 * Tables in the O&M body.
 * - grid (default): standard blue-header data table
 * - toc: attachment index — title + dotted leaders + page (for sections 6–11)
 */
export interface SectionTable {
  id: string;
  headers: string[];
  rows: string[][];
  title?: string;
  /** Column widths as percentages; length matches headers */
  colWidths?: number[];
  /** Render style. toc = TOC dotted-leader attachment list. */
  variant?: 'grid' | 'toc';
}

/** Predefined safety callout types — icons/labels locked; message is free text */
export type SafetyAlertType = 'WARNING' | 'CAUTION' | 'NOTE' | 'DANGER';

export interface SectionSafetyAlert {
  id: string;
  type: SafetyAlertType;
  message: string;
}

/**
 * Full PDF pack inserted into the final O&M (typically sections 6–11).
 * dataUrl is held in memory for the session; stripped on Save Draft.
 */
export interface SectionPdfAttachment {
  id: string;
  fileName: string;
  /** data:application/pdf;base64,... — empty string means re-attach required */
  dataUrl: string;
  /** Approximate byte size of the original file */
  byteSize: number;
  pageCount?: number;
}

/**
 * HMI Touch Screen plate (Section 3.5).
 * Blue title bar + screenshot left | description right — matches official FTX plates.
 * Optional alerts stay with this plate (do not float under all plates).
 */
export interface HmiPlate {
  id: string;
  title: string;
  description: string;
  /** Screenshot data URL (empty until user uploads) */
  dataUrl: string;
  /** Safety alerts tied to this plate (NOTE / WARNING / etc.) */
  alerts?: SectionSafetyAlert[];
}

export const SAFETY_ALERT_DEFS: Record<
  SafetyAlertType,
  { label: string; definition: string; iconBg: string; iconColor: string; border: string }
> = {
  WARNING: {
    label: 'WARNING',
    definition:
      'An operation, procedure, practice, or condition which if not strictly observed could result in injury, death, or long-term health hazards to personnel.',
    iconBg: '#F5C518',
    iconColor: '#1a1a1a',
    border: '#1a1a1a',
  },
  CAUTION: {
    label: 'CAUTION',
    definition:
      'An operation, procedure, practice, or condition which if not strictly observed could result in minor or moderate injury or damage to equipment.',
    iconBg: '#E53935',
    iconColor: '#ffffff',
    border: '#1a1a1a',
  },
  NOTE: {
    label: 'NOTE',
    definition:
      'An operation, procedure or condition which is essential to observe for proper operation of equipment.',
    iconBg: '#1E88E5',
    iconColor: '#ffffff',
    border: '#1a1a1a',
  },
  DANGER: {
    label: 'DANGER',
    definition: 'Dangerous or energized machine or equipment.',
    iconBg: '#F57C00',
    iconColor: '#ffffff',
    border: '#1a1a1a',
  },
};

export const SAFETY_ALERT_TYPES: SafetyAlertType[] = ['WARNING', 'CAUTION', 'NOTE', 'DANGER'];

export interface SectionMedia {
  images: SectionImage[];
  tables: SectionTable[];
  alerts: SectionSafetyAlert[];
  /** PDF packs (section 6–11 / appendix). Merged into final export in order. */
  pdfs?: SectionPdfAttachment[];
  /** HMI plates (Section 3.5) — user-owned title / screenshot / description */
  hmiPlates?: HmiPlate[];
}

export type MediaMap = Record<string, SectionMedia>;

export function emptyMedia(): SectionMedia {
  return { images: [], tables: [], alerts: [], pdfs: [], hmiPlates: [] };
}

/** Normalize older drafts that lack alerts[] / pdfs[] / hmiPlates[] */
export function getMedia(map: MediaMap, key: string): SectionMedia {
  const m = map[key];
  if (!m) return emptyMedia();
  return {
    images: m.images || [],
    tables: m.tables || [],
    alerts: m.alerts || [],
    pdfs: m.pdfs || [],
    hmiPlates: (m.hmiPlates || []).map((p) => ({
      ...p,
      alerts: p.alerts || [],
    })),
  };
}

/** True when attachment still has binary payload for merge */
export function pdfHasPayload(p: SectionPdfAttachment): boolean {
  return !!(p.dataUrl && p.dataUrl.length > 32);
}

/** Keep data URLs under the draft size guard; empty means re-attach after reload. */
function maybeKeepDataUrl(dataUrl: string | undefined): string {
  if (!dataUrl) return '';
  if (dataUrl.length > DRAFT_DATAURL_MAX_CHARS) return '';
  return dataUrl;
}

/**
 * Compress an image File/Blob to a JPEG data URL for draft persistence.
 * Max edge 1100px, quality ~0.72 — keeps figures small enough for Neon + localStorage.
 */
export function compressImageToDataUrl(
  file: Blob,
  opts?: { maxEdge?: number; quality?: number }
): Promise<string> {
  const maxEdge = opts?.maxEdge ?? 1100;
  const quality = opts?.quality ?? 0.72;

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read image'));
    reader.onload = () => {
      const src = String(reader.result || '');
      const img = new Image();
      img.onload = () => {
        try {
          let { width, height } = img;
          const scale = Math.min(1, maxEdge / Math.max(width, height, 1));
          width = Math.max(1, Math.round(width * scale));
          height = Math.max(1, Math.round(height * scale));
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(src);
            return;
          }
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, width, height);
          ctx.drawImage(img, 0, 0, width, height);
          resolve(canvas.toDataURL('image/jpeg', quality));
        } catch {
          resolve(src);
        }
      };
      img.onerror = () => resolve(src);
      img.src = src;
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Strip heavy binaries for Save Draft → Neon only.
 * - PDF packs: always metadata only (re-attach after reload)
 * - Image / HMI dataUrls: kept when under DRAFT_DATAURL_MAX_CHARS (after compress)
 * Tables, alerts, captions, titles stay.
 *
 * IMPORTANT: local browser mirror should keep FULL mediaMap (do not run this
 * for localStorage) so hard-refresh can restore figures the server may strip.
 */
export function mediaMapForDraftSave(map: MediaMap): MediaMap {
  const out: MediaMap = {};
  Object.keys(map).forEach((key) => {
    const m = getMedia(map, key);
    out[key] = {
      images: (m.images || []).map((img) => ({
        id: img.id,
        caption: img.caption || '',
        widthPercent: img.widthPercent,
        dataUrl: maybeKeepDataUrl(img.dataUrl),
      })),
      tables: m.tables,
      alerts: m.alerts,
      hmiPlates: (m.hmiPlates || []).map((p) => ({
        id: p.id,
        title: p.title || '',
        description: p.description || '',
        dataUrl: maybeKeepDataUrl(p.dataUrl),
        alerts: p.alerts || [],
      })),
      pdfs: (m.pdfs || []).map((p) => ({
        id: p.id,
        fileName: p.fileName,
        byteSize: p.byteSize,
        pageCount: p.pageCount,
        dataUrl: '', // never persist multi‑MB PDFs in Neon
      })),
    };
  });
  return out;
}

/** Ordered list of PDF packs for final merge (sections 6→11, then any others) */
export function collectOrderedPdfAttachments(mediaMap: MediaMap): SectionPdfAttachment[] {
  const out: SectionPdfAttachment[] = [];
  const seen = new Set<string>();

  PDF_PACK_SECTION_IDS.forEach((id) => {
    const media = getMedia(mediaMap, id);
    (media.pdfs || []).forEach((p) => {
      if (seen.has(p.id)) return;
      if (!pdfHasPayload(p)) return;
      seen.add(p.id);
      out.push(p);
    });
  });

  Object.keys(mediaMap).forEach((key) => {
    if ((PDF_PACK_SECTION_IDS as readonly string[]).includes(key)) return;
    const media = getMedia(mediaMap, key);
    (media.pdfs || []).forEach((p) => {
      if (seen.has(p.id)) return;
      if (!pdfHasPayload(p)) return;
      seen.add(p.id);
      out.push(p);
    });
  });

  return out;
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
    (media.images || []).forEach((img) => {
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

export function newAlertId(): string {
  return 'alrt_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
}

export function newPdfId(): string {
  return 'pdf_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
}

export function newHmiPlateId(): string {
  return 'hmi_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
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
    variant: 'grid',
  };
}

/** Empty attachment-index (TOC-style) table for sections 6–11. No printed title by default. */
export function defaultAttachmentIndexTable(title?: string): Omit<SectionTable, 'id'> {
  return {
    title: title || '',
    headers: ['Attachment / Document', 'Page'],
    colWidths: [88, 12],
    rows: [['', 'X']],
    variant: 'toc',
  };
}

export function formatBytes(n: number): string {
  if (n < 1024) return n + ' B';
  if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
  return (n / (1024 * 1024)).toFixed(1) + ' MB';
}
