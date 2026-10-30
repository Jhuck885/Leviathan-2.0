/** @vitest-environment jsdom */
/**
 * Cover title (16pt) and document number (12pt) must print bold.
 * A global `#om-root p { font-weight:400 !important }` must not outrank them.
 * Text PDF path draws both with Helvetica-Bold (hdr).
 */
import { describe, expect, it } from 'vitest';
import { emptyCover, renderCoverPageHtml } from '@/lib/om-front-matter';
import { buildPrintCss } from '@/lib/om-pdf-export';
import { OM_PRINT_TABLE_BORDER_CSS } from '@/lib/om-print-table-css';
import { COVER_SPACING } from '@/lib/om-cover-spacing';
import { blocksFromHtmlForTests } from '@/lib/om-pdf-write';

const ctx = {
  documentNumber: 'MCI-PS-9999997-ACME-WATER-WORKS-MAIN-PLANT-OMM-REV0.1',
  projectType: 'PS',
  projectNumber: '9999997',
  client: 'ACME WATER WORKS',
  description: 'Main Plant',
  docType: 'OMM',
};

describe('cover title and number print bold', () => {
  it('print CSS: global 400 rule excludes .om-cover-title and .om-cover-number; both set 700', () => {
    expect(OM_PRINT_TABLE_BORDER_CSS).toMatch(
      /#om-root p:not\(\.om-table-title\):not\(\.om-figure-caption\):not\(\.om-cover-banner\):not\(\.om-cover-title\):not\(\.om-cover-number\)/,
    );
    // Old unscoped-of-cover form must be gone (it outranked .om-cover-title / .om-cover-number).
    expect(OM_PRINT_TABLE_BORDER_CSS).not.toContain(
      '#om-root p:not(.om-table-title):not(.om-figure-caption):not(.om-cover-banner),',
    );
    const css = buildPrintCss('#00468B', 'PS');
    expect(css).toMatch(/\.om-cover-title\s*\{[\s\S]*?font-weight:\s*700\s*!important/);
    expect(css).toMatch(/\.om-cover-number\s*\{[\s\S]*?font-weight:\s*700\s*!important/);
    expect(css).toContain(`font-size: ${COVER_SPACING.titlePt}pt !important`);
    expect(css).toContain(`font-size: ${COVER_SPACING.numberPt}pt !important`);
  });

  it('cover HTML: title and number inline styles are font-weight:700', () => {
    const html = renderCoverPageHtml(ctx as never, {
      ...emptyCover(),
      projectTitle: 'Main Plant Upgrade',
      systemSpecs: '1000 GPM',
    });
    const title = html.match(/class="[^"]*om-cover-title[^"]*"[^>]*>/)?.[0] ?? '';
    const number = html.match(/class="[^"]*om-cover-number[^"]*"[^>]*>/)?.[0] ?? '';
    expect(title).toMatch(/font-weight:700/);
    expect(number).toMatch(/font-weight:700/);
  });

  it('text PDF blocks: cover title and number are hdr (Helvetica-Bold)', () => {
    const html = renderCoverPageHtml(ctx as never, {
      ...emptyCover(),
      projectTitle: 'Main Plant Upgrade',
      systemSpecs: '1000 GPM',
    });
    const blocks = blocksFromHtmlForTests(`<div id="om-root">${html}</div>`);
    const withText = blocks.filter((b): b is Extract<(typeof blocks)[number], { text: string }> => 'text' in b);
    const title = withText.find((b) => b.text.includes('Main Plant Upgrade'));
    const number = withText.find((b) => b.text.includes('MCI-PS-9999997'));
    expect(title?.kind).toBe('p');
    expect(title?.hdr).toBe(true);
    expect(number?.kind).toBe('p');
    expect(number?.hdr).toBe(true);
    // Specs stay regular (not hdr).
    const specs = withText.find((b) => b.text.includes('1000 GPM'));
    expect(specs?.hdr).toBeFalsy();
  });
});
