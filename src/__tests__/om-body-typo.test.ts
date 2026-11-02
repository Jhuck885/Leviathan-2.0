import { describe, expect, it } from 'vitest';
import {
  OM_BODY_TYPO,
  backupBodyPt,
  bodyFontSizeCss,
  bodyPxFromHtml,
  isOmBodySizePx,
  persistableBodyFontSize,
  resolveBodyPx,
  tableTitleFontSizeCss,
  tableTitlePx,
} from '@/lib/om-body-typo';
import { buildPrintCss } from '@/lib/om-pdf-export';
import { MEASURE_CSS, measureCss } from '@/lib/om-toc-paginate';
import { normalizeContext } from '@/lib/om-builder-model';

describe('OM_BODY_TYPO', () => {
  it('defaults body to 13px (+2 from prior 11) with relative table title', () => {
    expect(OM_BODY_TYPO.bodyPx).toBe(13);
    expect(OM_BODY_TYPO.choicesPx).toEqual([11, 12, 13, 14, 16]);
    expect(tableTitlePx()).toBe(14);
    expect(backupBodyPt()).toBe(12);
    expect(backupBodyPt(11)).toBe(10);
    expect(backupBodyPt(16)).toBe(15);
  });

  it('resolveBodyPx falls back to default for unknown values', () => {
    expect(resolveBodyPx(13)).toBe(13);
    expect(resolveBodyPx(14)).toBe(14);
    expect(resolveBodyPx(12.5)).toBe(13);
    expect(resolveBodyPx(undefined)).toBe(13);
    expect(resolveBodyPx('nope')).toBe(13);
    expect(isOmBodySizePx(16)).toBe(true);
    expect(isOmBodySizePx(15)).toBe(false);
  });

  it('persistableBodyFontSize omits the default so open stays clean', () => {
    expect(persistableBodyFontSize(13)).toBeUndefined();
    expect(persistableBodyFontSize(undefined)).toBeUndefined();
    expect(persistableBodyFontSize(11)).toBe(11);
    expect(persistableBodyFontSize(16)).toBe(16);
    expect(persistableBodyFontSize(15)).toBeUndefined();
  });

  it('CSS helpers track the custom property', () => {
    expect(bodyFontSizeCss()).toBe('var(--om-body-px, 13px)');
    expect(tableTitleFontSizeCss()).toContain('calc(var(--om-body-px, 13px) + 1px)');
  });

  it('bodyPxFromHtml reads data-om-body-px', () => {
    expect(bodyPxFromHtml('<div class="om-body" data-om-body-px="14">')).toBe(14);
    expect(bodyPxFromHtml('<div>no attr</div>')).toBe(13);
  });

  it('buildPrintCss and measureCss use the body size; heading chrome stays fixed', () => {
    const css13 = buildPrintCss('#1565A3');
    expect(css13).toContain('--om-body-px: 13px');
    expect(css13).toMatch(/html, body \{\s*[^}]*font-size: 13px/);
    const css11 = buildPrintCss('#1565A3', '', 11);
    expect(css11).toContain('--om-body-px: 11px');
    expect(css11).toMatch(/html, body \{\s*[^}]*font-size: 11px/);
    // Level-4 heading chrome stays 11px regardless of body
    expect(css13).toContain('h4.om-sub-heading-4 { font-size: 11px !important; }');
    expect(measureCss(16)).toContain('font-size: 16px !important');
    expect(measureCss(16)).toContain('h4.om-sub-heading-4 { font-size: 11px !important; }');
    expect(MEASURE_CSS).toContain('font-size: 13px !important');
  });

  it('normalizeContext keeps only a non-default bodyFontSize', () => {
    const withDefault = normalizeContext({
      documentNumber: 'MCI-OMM-9999997',
      projectType: 'MCI',
      bodyFontSize: 13,
    });
    expect(withDefault?.bodyFontSize).toBeUndefined();
    const withCustom = normalizeContext({
      documentNumber: 'MCI-OMM-9999997',
      projectType: 'MCI',
      bodyFontSize: 14,
    });
    expect(withCustom?.bodyFontSize).toBe(14);
  });
});
