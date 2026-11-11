// @vitest-environment jsdom
// Header document number: wrap at a hyphen only, never clip, typical numbers stay one line.
// Helper + CSS are checked here; line counts are proven on local Publish PDFs.
import { describe, expect, it } from 'vitest';
import { headerDocNumberInnerHtml, printedDocNumber } from '@/lib/om-unnumbered';
import { pageHeaderHtml } from '@/lib/om-front-matter';
import { buildPrintCss } from '@/lib/om-pdf-export';
import { brandTableBlue } from '@/lib/brand-logos';

const TYPICAL = 'MCI-PS-9999997-OMM-REV0'; // 24 chars, freeze-length
const LONG =
  'MCI-CP-9999997-SECDEL20261111181129LONGPROJECTSUFFIXTEST-OMM-REV0';
const LONG_EN =
  'MCI\u2013CP-9999997\u2013SECDEL20261111181129LONGPROJECTSUFFIXTEST\u2013OMM\u2013REV0';

function ruleBody(css: string, marker: string): string {
  const at = css.indexOf(marker);
  if (at < 0) return '';
  const open = css.indexOf('{', at);
  const close = css.indexOf('}', open);
  return open < 0 || close < 0 ? '' : css.slice(open + 1, close);
}

describe('headerDocNumberInnerHtml', () => {
  it('inserts <wbr> after each hyphen and keeps the full text', () => {
    const html = headerDocNumberInnerHtml(LONG);
    expect(html).toContain('-<wbr>');
    expect(html.split('<wbr>').length).toBeGreaterThan(2);
    expect(html).not.toContain('\u200b');
    const box = document.createElement('div');
    box.innerHTML = `<span class="om-doc-number">${html}</span>`;
    expect(box.textContent).toBe(printedDocNumber(LONG));
    expect(box.textContent).toBe(LONG);
    expect(box.querySelectorAll('wbr').length).toBe((LONG.match(/-/g) || []).length);
  });

  it('breaks after an en-dash the same way, and textContent stays clean', () => {
    const html = headerDocNumberInnerHtml(LONG_EN);
    expect(html).toMatch(/[\u2013-]<wbr>/);
    const box = document.createElement('div');
    box.innerHTML = `<span>${html}</span>`;
    expect(box.textContent).toBe(printedDocNumber(LONG_EN));
    expect(box.textContent).not.toContain('\u200b');
  });

  it('does not change the stored number', () => {
    const stored = LONG_EN;
    headerDocNumberInnerHtml(stored);
    expect(stored).toBe(LONG_EN);
  });

  it('a typical number also gets <wbr> after hyphens, with no extra characters', () => {
    const html = headerDocNumberInnerHtml(TYPICAL);
    expect(html).toBe('MCI-<wbr>PS-<wbr>9999997-<wbr>OMM-<wbr>REV0');
    const box = document.createElement('div');
    box.innerHTML = html;
    expect(box.textContent).toBe(TYPICAL);
  });
});

describe('header doc number has no clipping CSS', () => {
  const types = ['PS', 'FB', 'TRT', 'CP', 'ENG', 'custom'];

  for (const t of types) {
    it(`${t}: inline header and print CSS allow wrapping, never clip`, () => {
      const header = pageHeaderHtml(t, TYPICAL);
      expect(header).toContain('<wbr>');
      expect(header).toContain('word-break:keep-all');
      expect(header).not.toMatch(/om-page-header"[^>]*overflow:\s*hidden/);
      expect(header).not.toMatch(/om-doc-number"[^>]*white-space:\s*nowrap/);
      expect(header).not.toMatch(/om-doc-number"[^>]*text-overflow:\s*ellipsis/);
      expect(header).not.toMatch(/om-doc-number"[^>]*word-break:\s*break-word/);
      expect(header).not.toMatch(/om-doc-number"[^>]*overflow:\s*hidden/);

      const css = buildPrintCss(brandTableBlue(t), t);
      const root = ruleBody(css, '#om-root .om-doc-number');
      const thead = ruleBody(css, '.om-print-thead-header .om-doc-number');
      const theadBox = ruleBody(css, '.om-print-thead-header {');
      const front = ruleBody(css, '.om-revision .om-page-header, .om-toc .om-page-header');
      const theadTd = ruleBody(css, 'table.om-print-shell > thead > tr > td {');
      for (const body of [root, thead, theadBox, front, theadTd]) {
        expect(body, body.slice(0, 80)).not.toMatch(/white-space:\s*nowrap/);
        expect(body).not.toMatch(/text-overflow:\s*ellipsis/);
        expect(body).not.toMatch(/overflow:\s*hidden/);
      }
      expect(root).toMatch(/white-space:\s*normal/);
      expect(thead).toMatch(/white-space:\s*normal/);
      expect(thead).toMatch(/min-width:\s*0/);
    });
  }
});
