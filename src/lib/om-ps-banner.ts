/** Banner text for a Flowtronex (PS) book. */
export function psBannerLabel(psTemplateId?: string, blankDocument?: boolean): string {
  if (psTemplateId === 'blank' || blankDocument) return 'Flowtronex (PS) — Blank';
  if (psTemplateId === 'ps-housing-unit') return 'Flowtronex (PS) — Pump Station Housing Unit';
  if (psTemplateId === 'ps-wtp') return 'Flowtronex (PS) — FTX Pump Station WTP OMM';
  return 'Flowtronex (PS) — PS Go-By';
}
