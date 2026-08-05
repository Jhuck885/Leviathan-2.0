/**
 * Flowtronex HMI Touch Screen Interface — Section 3.5 content pack.
 * Applies to MCI–PS–… (Flowtronex) only.
 *
 * Source of truth: SECTION 3.5 HMI SCREENSHOT.pdf (official FTX Turf MPC).
 * Each plate is a full official page (blue headers + screenshots + descriptions
 * already correctly paired). This avoids the misalignment that occurred when
 * individual hmi-page-XX.jpg screenshots were paired by index with hand-built titles.
 *
 * Assets: public/om-presets/hmi-doc/page-01.jpg … page-29.jpg
 */

import { renderSafetyAlertHtml } from '@/lib/om-safety';

export const HMI_PRESET_VERSION = '2.0.0-official-pdf-pages';
export const HMI_SECTION_ID = 's3_5';
export const HMI_SECTION_NUM = '3.5';
export const HMI_SECTION_TITLE = 'HMI Touch Screen Interface';

/** Official Section 3.5 page count from the locked PDF (pages before Sec 4). */
export const HMI_DOC_PAGE_COUNT = 29;

export interface HmiPagePlate {
  page: number;
  label: string;
}

/** Kept for UI badge counts — one plate per official PDF page */
export const HMI_PAGE_PLATES: HmiPagePlate[] = Array.from(
  { length: HMI_DOC_PAGE_COUNT },
  (_, i) => ({ page: i + 1, label: `HMI O&M Plate ${i + 1}` })
);

/** Legacy length used by older UI copy — maps to doc pages now */
export const HMI_PAGE_IMAGE_COUNT = HMI_DOC_PAGE_COUNT;

/**
 * Legacy entry list kept for reference / search only.
 * Rendering no longer pairs these to individual screenshots.
 */
export interface HmiScreenEntry {
  id: string;
  title: string;
  description: string;
  page: number;
}

export const HMI_ENTRIES: HmiScreenEntry[] = [
  { id: 'lockout', title: 'Lockout', description: 'Lockouts screen from Dashboard.', page: 1 },
  { id: 'auxiliary_pumps', title: 'Auxiliary Pumps', description: 'Auxiliary pump system tile.', page: 1 },
  { id: 'vacuum_tanks', title: 'Vacuum Tanks', description: 'Vacuum tank gauges.', page: 1 },
  { id: 'fertigation', title: 'Fertigation', description: 'Fertigation access tile.', page: 1 },
];

export function isFlowtronexFamily(projectType: string): boolean {
  return (projectType || '').toUpperCase() === 'PS';
}

export function hmiDocPageSrc(page1Based: number): string {
  const n = String(page1Based).padStart(2, '0');
  return `/om-presets/hmi-doc/page-${n}.jpg`;
}

/**
 * Section 3.5 HTML — official PDF pages, 1:1 with the locked HMI manual.
 * Each image already contains correct title bars, screenshots, and descriptions.
 */
export function renderHmiPresetHtml(): string {
  let html = '';

  html += `<p style="font-size:12px;line-height:1.55;margin:0 0 12px;color:#111;font-family:'Century Gothic',CenturyGothic,sans-serif;">
The following pages document the Flowtronex remote operations / HMI touch-screen interface
exactly as published in the standard FTX Turf MPC O&M reference (Section 3.5).
</p>`;

  html += renderSafetyAlertHtml({
    id: 'hmi-table-note',
    type: 'NOTE',
    message:
      'Screen layouts, titles, and descriptions below match the official Flowtronex Turf MPC HMI plates. Do not re-pair images to alternate titles.',
  });

  for (let i = 1; i <= HMI_DOC_PAGE_COUNT; i++) {
    const src = hmiDocPageSrc(i);
    html += `<div class="hmi-plate hmi-doc-page" style="margin:0 0 12px;page-break-inside:avoid;break-inside:avoid;">`;
    html += `<img src="${src}" alt="HMI Section 3.5 — plate ${i}" crossorigin="anonymous" style="width:100%;max-width:100%;height:auto;display:block;border:1px solid #ccc;" onerror="this.style.display='none'" />`;
    html += `</div>`;
  }

  return html;
}
