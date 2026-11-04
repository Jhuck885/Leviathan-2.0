import { describe, expect, it } from 'vitest';
import { stampPdfNameLooksOk } from '@/lib/om-media';

describe('stampPdfNameLooksOk', () => {
  it('accepts Manufacturer-PartNumber-Description.pdf', () => {
    expect(stampPdfNameLooksOk('Schneider-VW3A1112-HMI-Keypad-Datasheet.pdf')).toBe(true);
    expect(stampPdfNameLooksOk('Acme-PN100-Motor Starter.pdf')).toBe(true);
  });

  it('rejects short or extension-missing names (soft warn path)', () => {
    expect(stampPdfNameLooksOk('cutsheet.pdf')).toBe(false);
    expect(stampPdfNameLooksOk('Acme-OnlyTwo.pdf')).toBe(false);
    expect(stampPdfNameLooksOk('Acme-PN-Desc')).toBe(false);
    expect(stampPdfNameLooksOk('')).toBe(false);
    expect(stampPdfNameLooksOk('Acme--Desc.pdf')).toBe(false);
  });
});
