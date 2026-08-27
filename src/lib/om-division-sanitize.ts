import { FTX_STANDARD_VERBIAGE } from '@/lib/om-presets/ftx-standard-verbiage';
import { resolvePurposeText } from '@/lib/om-presets/ftx-verb-sec1';
import { isWetBoilerplate, isStaleWetProjectPhrase } from '@/lib/om-replace-wet-leak';
import { projectTypeFromDocumentNumber } from '@/lib/om-cover-panel-brand';

const WET_PAINT_MARKERS = [
  'WATER EQUIPMENT TECHNOLOGIES',
  'VALVES AND ACTUATORS',
  'CARTRIDGE / BAG FILTERS',
  'PRESSURE VESSELS',
  'PIPING COMPONENTS O&M',
  'CONDUCTIVITY / WATER QUALITY SENSORS',
  'PROCESS / MECHANICAL DRAWINGS',
  'HIGH PRESSURE PUMP DATA',
  'ENERGY RECOVERY TURBOCHARGER',
  'MMF FILTER',
  'FILTER MEDIA MAINTENANCE',
];

export function divisionFromDocOrType(documentNumber: string, projectType?: string): string {
  return projectTypeFromDocumentNumber(documentNumber) || (projectType || 'PS').toUpperCase();
}

export function textHasForeignWetPaint(text: string): boolean {
  const t = String(text || '').toUpperCase();
  if (!t.trim()) return false;
  if (isWetBoilerplate(text) || isStaleWetProjectPhrase(text)) return true;
  return WET_PAINT_MARKERS.some((m) => t.includes(m));
}

/** PS fields: replace any WET/MMF leftover with Flowtronex REVB for that id. */
export function sanitizePsFields(
  fields: Record<string, string>,
  opts?: { description?: string; client?: string }
): Record<string, string> {
  const next = { ...fields };
  for (const [id, raw] of Object.entries(next)) {
    if (!textHasForeignWetPaint(String(raw || ''))) continue;
    const stock = FTX_STANDARD_VERBIAGE[id] || '';
    next[id] =
      id === 's1_1' && stock
        ? resolvePurposeText(stock, {
            description: isStaleWetProjectPhrase(opts?.description || '')
              ? ''
              : opts?.description,
            client: opts?.client,
          })
        : stock;
  }
  return next;
}

/** Print pass: drop WET attachment / TOC lines from a PS document. */
export function pruneWetPaintFromPsDocument(doc: Document): void {
  const lines = Array.from(
    doc.querySelectorAll('.om-attach-line, .toc-line, .om-attach-row, li, p')
  );
  lines.forEach((el) => {
    if (!textHasForeignWetPaint(el.textContent || '')) return;
    const row = el.closest('tr') || el;
    row.parentElement?.removeChild(row);
  });
}
