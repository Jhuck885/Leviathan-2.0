import { describe, it, expect } from 'vitest';
import { psBannerLabel } from '@/lib/om-ps-banner';

describe('PS template banner', () => {
  it('shows Blank for a blank PS book', () => {
    expect(psBannerLabel('blank')).toBe('Flowtronex (PS) — Blank');
    expect(psBannerLabel(undefined, true)).toBe('Flowtronex (PS) — Blank');
  });
  it('keeps the existing template labels', () => {
    expect(psBannerLabel('ps-housing-unit')).toBe('Flowtronex (PS) — Pump Station Housing Unit');
    expect(psBannerLabel('ps-wtp')).toBe('Flowtronex (PS) — FTX Pump Station WTP OMM');
    expect(psBannerLabel('ps-go-by')).toBe('Flowtronex (PS) — PS Go-By');
    expect(psBannerLabel(undefined)).toBe('Flowtronex (PS) — PS Go-By');
  });
});
