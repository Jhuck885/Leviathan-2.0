import { sessionIsCp } from './om-cp-print';

const DROP = [
  'warranty and limitations',
  'electrical components',
  'instrumentation components',
  'mechanical and electrical drawings',
  'appendix',
];

function headingOf(block: string): string {
  const m = block.match(/Section\s+[0-9.]+[^<]*/);
  return (m ? m[0] : '').replace(/\s+/g, ' ').trim().toLowerCase();
}

export function cleanCpPrintHtml(
  html: string,
  ctx: { projectType?: string; documentNumber?: string }
): string {
  if (!sessionIsCp(ctx)) return html;
  let out = html
    .replace(/Section 6 Pumps and Motors/g, 'Section 6 Y-Path Utilization')
    .replace(/Section 7 Mechanical Components/g, 'Section 7 Shop Assembly Procedures');
  const marker = '<div class="om-major-section"';
  const parts = out.split(marker);
  if (parts.length < 2) return out;
  const kept: string[] = [parts[0]];
  for (let i = 1; i < parts.length; i++) {
    const block = marker + parts[i];
    const h = headingOf(block);
    if (DROP.some((t) => h.includes(t))) continue;
    kept.push(block);
  }
  return kept.join('');
}
