import { FTX_STANDARD_VERBIAGE } from '@/lib/om-presets/ftx-standard-verbiage';
import { WET_STANDARD_VERBIAGE } from '@/lib/om-presets/wet-standard-verbiage';
import { WET_0544_LIVE } from '@/lib/om-presets/wet-0544-live';
import { resolvePurposeText } from '@/lib/om-presets/ftx-verb-sec1';
import { isWetBoilerplate, isStaleWetProjectPhrase } from '@/lib/om-replace-wet-leak';
import { projectTypeFromDocumentNumber } from '@/lib/om-cover-panel-brand';
import { CP_VMS_FIELDS } from '@/lib/om-template-cp-vms';
import { WSP_FIELDS } from '@/lib/om-template-wsp';
import type { DivisionCode, DocKind } from '@/lib/om-division-lock';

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

const VMS_PAINT_MARKERS = [
  'VVB306',
  'AL1326',
  'AL3050',
  'Y-PATH',
  'Y PATH',
  'VIBRATION MONITOR',
  'VIBRATION-MONITORING',
];

export function divisionFromDocOrType(documentNumber: string, projectType?: string): string {
  return projectTypeFromDocumentNumber(documentNumber) || (projectType || 'PS').toUpperCase();
}

function upper(text: string): string {
  return String(text || '').toUpperCase();
}

function sameStock(value: string, stock?: string): boolean {
  const a = String(value || '').trim();
  const b = String(stock || '').trim();
  return !!a && !!b && a === b;
}

export function textHasForeignWetPaint(text: string): boolean {
  const t = upper(text);
  if (!t.trim()) return false;
  if (isWetBoilerplate(text) || isStaleWetProjectPhrase(text)) return true;
  return WET_PAINT_MARKERS.some((m) => t.includes(m));
}

function textHasVmsPaint(text: string): boolean {
  const t = upper(text);
  if (!t.trim()) return false;
  return VMS_PAINT_MARKERS.some((m) => t.includes(m));
}

function stockFor(division: DivisionCode, kind: DocKind, id: string): string {
  if (kind === 'WSP') return '';
  if (division === 'CP') return CP_VMS_FIELDS[id] || '';
  if (division === 'TRT') return WET_STANDARD_VERBIAGE[id] || WET_0544_LIVE[id] || '';
  return FTX_STANDARD_VERBIAGE[id] || '';
}


export function stripForeignGoByFields(
  fields: Record<string, string>,
  division: DivisionCode,
  kind: DocKind
): Record<string, string> {
  const next = { ...fields };
  for (const [id, raw] of Object.entries(next)) {
    const v = String(raw || '');
    if (!v.trim()) continue;
    const isVms = sameStock(v, CP_VMS_FIELDS[id]);
    const isFtx = sameStock(v, FTX_STANDARD_VERBIAGE[id]);
    const isWet = sameStock(v, WET_STANDARD_VERBIAGE[id]) || sameStock(v, WET_0544_LIVE[id]);
    const isWsp = sameStock(v, WSP_FIELDS[id]);
    let foreign = false;
    if (kind === 'WSP') {
      foreign = isVms || isFtx || isWet;
    } else if (division === 'PS' || division === 'FB') {
      foreign = isVms || isWet || isWsp;
    } else if (division === 'TRT') {
      foreign = isVms || isFtx || isWsp;
    } else if (division === 'CP') {
      foreign = isFtx || isWet || isWsp;
    }
    if (foreign) next[id] = stockFor(division, kind, id);
  }
  return next;
}


export function sanitizePsFields(
  fields: Record<string, string>,
  opts?: { description?: string; client?: string }
): Record<string, string> {
  const next = { ...fields };
  for (const [id, raw] of Object.entries(next)) {
    const text = String(raw || '');
    const exactForeign =
      sameStock(text, WET_STANDARD_VERBIAGE[id]) ||
      sameStock(text, WET_0544_LIVE[id]) ||
      sameStock(text, CP_VMS_FIELDS[id]) ||
      isWetBoilerplate(text);
    if (!exactForeign) continue;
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

/**
 * FloBoy department-name swap on PS go-by stock (Flowtronex → FloBoy).
 * Keeps Pump Station titles. initialOmFields applies this to stock / omitted keys;
 * explicitly saved draft keys are overlaid afterward and must not be re-sanitized.
 */
export function sanitizeFloboyBrandFields(
  fields: Record<string, string>,
  opts?: { description?: string; client?: string }
): Record<string, string> {
  const next: Record<string, string> = {};
  for (const [id, raw] of Object.entries(fields)) {
    let text = String(raw || '');
    if (text) {
      text = text.replace(/MCI Flowtronex/g, 'FloBoy').replace(/Flowtronex/g, 'FloBoy');
    }
    next[id] = text;
  }
  if (next.s1_1 && next.s1_1.includes('{PROJECT}')) {
    next.s1_1 = resolvePurposeText(next.s1_1, {
      description: opts?.description,
      client: opts?.client,
      projectType: 'FB',
    });
  }
  return next;
}


export function pruneWetPaintFromPsDocument(doc: Document): void {
  const lines = Array.from(
    doc.querySelectorAll('.om-attach-line, .toc-line, .om-attach-row, li, p')
  );
  lines.forEach((el) => {
    if (!textHasForeignWetPaint(el.textContent || '') && !textHasVmsPaint(el.textContent || '')) {
      return;
    }
    const row = el.closest('tr') || el;
    row.parentElement?.removeChild(row);
  });
}
