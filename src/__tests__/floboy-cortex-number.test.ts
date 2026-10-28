import { describe, expect, it } from 'vitest';
import { coverProjectNumberLine } from '@/lib/om-cover-project-number';
import { brandHeadingColor, brandTableBlue, FLOBOY_BRAND_BLUE, FTX_BRAND_BLUE } from '@/lib/brand-logos';
import { brandLogoDataUrl } from '@/lib/brand-logos';

describe('FloBoy Cortex cover + FTX colour routing (designer rev2.2)', () => {
  it('cover line keeps FP-CTX-<doc#>-OMM (no REV, not rewritten as MCI-FB-…)', () => {
    expect(
      coverProjectNumberLine({
        projectType: 'FB',
        projectNumber: '9999997',
        documentNumber: 'FP-CTX-9999997-OMM-REV0.1',
        docType: 'OMM',
      })
    ).toBe('FP-CTX-9999997-OMM');
  });

  it('legacy MCI-FB cover line stays MCI-FB-…', () => {
    expect(
      coverProjectNumberLine({
        projectType: 'FB',
        projectNumber: '9999997',
        documentNumber: 'MCI-FB-9999997-TEST-OMM-REV0',
        docType: 'OMM',
      })
    ).toBe('MCI-FB-9999997-OMM');
  });

  it('brandTableBlue/heading for FB resolve to FTX_BRAND_BLUE; no #2E7D32', () => {
    expect(FTX_BRAND_BLUE).toBe('#00468B');
    expect(brandTableBlue('FB')).toBe(FTX_BRAND_BLUE);
    expect(brandHeadingColor('FB')).toBe(FTX_BRAND_BLUE);
    expect(FLOBOY_BRAND_BLUE).toBe(FTX_BRAND_BLUE);
    expect(brandTableBlue('FB').toUpperCase()).not.toBe('#2E7D32');
    // Wordmark still FloBoy (SVG data URL), filled with FTX blue via the retired alias.
    expect(brandLogoDataUrl('FB')).toMatch(/^data:image\/svg\+xml/);
    expect(decodeURIComponent(brandLogoDataUrl('FB'))).toContain(FTX_BRAND_BLUE);
    expect(decodeURIComponent(brandLogoDataUrl('FB'))).not.toContain('#2E7D32');
  });
});
