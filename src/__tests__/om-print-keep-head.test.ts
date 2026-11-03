// @vitest-environment jsdom
/**
 * Heading keep-with-next: no printed heading may sit alone at the foot of a page.
 * Fails on main (heading→heading and heading→table left unglued; CSS forced break-after:auto).
 */
import { describe, expect, it } from 'vitest';
import { glueHeadingToFollowingContent } from '@/lib/om-print-keep-head';
import { buildPrintCss, prepareOmPrintDocument } from '@/lib/om-pdf-export';

function el(tag: string, attrs: Record<string, string> = {}, text = ''): HTMLElement {
  const node = document.createElement(tag);
  Object.entries(attrs).forEach(([k, v]) => node.setAttribute(k, v));
  if (text) node.textContent = text;
  return node;
}

describe('glueHeadingToFollowingContent', () => {
  it('wraps a parent heading with its first child heading and that child\'s first content', () => {
    const h13 = el('h3', { class: 'om-sub-heading', 'data-sec': '1.3' }, 'Section 1.3 Safety');
    const h131 = el('h4', { class: 'om-sub-heading', 'data-sec': '1.3.1' }, 'Section 1.3.1 Apparel');
    const body = el('p', { class: 'om-body-p' }, 'Wear PPE.');
    const out = glueHeadingToFollowingContent(document, [h13, h131, body]);
    expect(out).toHaveLength(1);
    const wrap = out[0] as HTMLElement;
    expect(wrap.className).toBe('om-keep-head');
    expect([...wrap.children].map((c) => c.getAttribute('data-sec') || c.tagName)).toEqual([
      '1.3',
      '1.3.1',
      'P',
    ]);
  });

  it('glues a heading to the table that follows it (Designer 5.13 case)', () => {
    const h = el('h3', { class: 'om-sub-heading', 'data-sec': '5.13' }, 'Section 5.13 Log');
    const table = el('div', { class: 'om-table-block' });
    table.appendChild(el('table', { class: 'om-grid' }));
    const out = glueHeadingToFollowingContent(document, [h, table]);
    expect(out).toHaveLength(1);
    const wrap = out[0] as HTMLElement;
    expect(wrap.className).toBe('om-keep-head');
    expect(wrap.children).toHaveLength(2);
    expect(wrap.children[0]!.getAttribute('data-sec')).toBe('5.13');
    expect((wrap.children[1] as HTMLElement).classList.contains('om-table-block')).toBe(true);
  });

  it('glues a heading to a following figure', () => {
    const h = el('h2', { class: 'om-major-heading', 'data-sec': '12.0' }, 'Section 12.0 HMI');
    const fig = el('div', { class: 'om-figure' });
    fig.appendChild(el('img', { src: 'about:blank', alt: 'screen' }));
    const out = glueHeadingToFollowingContent(document, [h, fig]);
    expect(out).toHaveLength(1);
    expect((out[0] as HTMLElement).children).toHaveLength(2);
    expect((out[0] as HTMLElement).children[1]!.classList.contains('om-figure')).toBe(true);
  });

  it('keeps a heading with its own body paragraph and leaves the next heading for its own wrap', () => {
    const h22 = el('h3', { class: 'om-sub-heading', 'data-sec': '2.2' }, 'Section 2.2 Aux');
    const body = el('p', { class: 'om-body-p' }, 'Auxiliary components.');
    const h221 = el('h4', { class: 'om-sub-heading', 'data-sec': '2.2.1' }, 'Section 2.2.1 Flush');
    const body2 = el('p', { class: 'om-body-p' }, 'Flush sequence.');
    const out = glueHeadingToFollowingContent(document, [h22, body, h221, body2]);
    expect(out).toHaveLength(2);
    expect([...(out[0] as HTMLElement).children].map((c) => c.getAttribute('data-sec') || c.tagName)).toEqual([
      '2.2',
      'P',
    ]);
    expect([...(out[1] as HTMLElement).children].map((c) => c.getAttribute('data-sec') || c.tagName)).toEqual([
      '2.2.1',
      'P',
    ]);
  });


  it('never chains one main-section h2 to the next h2 (empty majors keep separate wraps)', () => {
    const h6 = el('h2', { class: 'om-major-heading', 'data-sec': '6.0' }, 'Section 6.0 Power');
    const h7 = el('h2', { class: 'om-major-heading', 'data-sec': '7.0' }, 'Section 7.0 Pneumatics');
    const hp = el('h2', { class: 'om-major-heading', 'data-sec': 'P' }, 'Section P Parts');
    const out = glueHeadingToFollowingContent(document, [h6, h7, hp]);
    expect(out).toHaveLength(3);
    for (const n of out) {
      const wrap = n as HTMLElement;
      expect(wrap.className).toBe('om-keep-head');
      expect(wrap.querySelectorAll('h2.om-major-heading')).toHaveLength(1);
    }
    expect((out[0] as HTMLElement).children[0]!.getAttribute('data-sec')).toBe('6.0');
    expect((out[1] as HTMLElement).children[0]!.getAttribute('data-sec')).toBe('7.0');
    expect((out[2] as HTMLElement).children[0]!.getAttribute('data-sec')).toBe('P');
  });

  it('still chains h2→h3→h4 plus the first follower', () => {
    const h2 = el('h2', { class: 'om-major-heading', 'data-sec': '1.0' }, 'Section 1.0');
    const h3 = el('h3', { class: 'om-sub-heading', 'data-sec': '1.1' }, 'Section 1.1');
    const h4 = el('h4', { class: 'om-sub-heading', 'data-sec': '1.1.1' }, 'Section 1.1.1');
    const body = el('p', { class: 'om-body-p' }, 'Body.');
    const out = glueHeadingToFollowingContent(document, [h2, h3, h4, body]);
    expect(out).toHaveLength(1);
    expect([...(out[0] as HTMLElement).children].map((c) => c.getAttribute('data-sec') || c.tagName)).toEqual([
      '1.0',
      '1.1',
      '1.1.1',
      'P',
    ]);
  });

  it('still lets an h3/h4 glue to the next major (FB 3.5 case)', () => {
    const h35 = el('h3', { class: 'om-sub-heading', 'data-sec': '3.5' }, 'Section 3.5');
    const h40 = el('h2', { class: 'om-major-heading', 'data-sec': '4.0' }, 'Section 4.0');
    const body = el('p', { class: 'om-body-p' }, 'Next.');
    const out = glueHeadingToFollowingContent(document, [h35, h40, body]);
    expect(out).toHaveLength(1);
    expect([...(out[0] as HTMLElement).children].map((c) => c.getAttribute('data-sec') || c.tagName)).toEqual([
      '3.5',
      '4.0',
      'P',
    ]);
  });

  it('injects keep-with-next CSS (break-after: avoid), not the old auto override', () => {
    const h = el('h3', { class: 'om-sub-heading' }, 'Alone');
    glueHeadingToFollowingContent(document, [h]);
    const css = document.getElementById('om-keep-head-style')!.textContent || '';
    expect(css).toMatch(/break-after:\s*avoid\s*!important/);
    expect(css).not.toMatch(/break-after:\s*auto\s*!important/);
  });
});

describe('buildPrintCss keep-with-next handoff', () => {
  it('leaves the trailing heading rule as auto; om-keep-head style supplies break-after: avoid at prepare time', () => {
    const css = buildPrintCss('#1565A3', 'TRT', 13);
    const marker = 'h4.om-sub-heading {\n    page-break-after:';
    const at = css.lastIndexOf(marker);
    expect(at).toBeGreaterThan(-1);
    const rule = css.slice(at, at + 160);
    // Intentionally auto here: KEEP_HEAD_PRINT_CSS overrides with avoid when the print DOM is prepared.
    expect(rule).toMatch(/page-break-after:\s*auto\s*!important/);
  });
});


describe('prepareOmPrintDocument empty majors', () => {
  it('gives every h2 its own om-major-break so two empty majors never share a page start', () => {
    const root = el('div', { id: 'om-root' });
    const header = el('div', { class: 'om-page-header' });
    header.appendChild(el('div', { class: 'om-hdr-left' }, 'LEFT'));
    header.appendChild(el('div', { class: 'om-hdr-right' }, 'RIGHT'));
    root.appendChild(header);
    root.appendChild(el('h2', { class: 'om-major-heading', 'data-sec': '6.0' }, 'Section 6.0 Power'));
    root.appendChild(el('h2', { class: 'om-major-heading', 'data-sec': '7.0' }, 'Section 7.0 Pneumatics'));
    root.appendChild(el('h2', { class: 'om-major-heading', 'data-sec': 'P' }, 'Section P Parts'));
    document.body.appendChild(root);

    prepareOmPrintDocument(document, 'TRT');

    const majorRows = [...document.querySelectorAll('#om-root tr')].filter((tr) =>
      !!tr.querySelector('h2.om-major-heading'),
    );
    expect(majorRows).toHaveLength(3);
    // First major follows contents / start — no break. Every later major must carry om-major-break.
    expect(majorRows[0]!.classList.contains('om-major-break')).toBe(false);
    expect(majorRows[1]!.classList.contains('om-major-break')).toBe(true);
    expect(majorRows[2]!.classList.contains('om-major-break')).toBe(true);
    // Each major lives in its own shell row (never packed into one keep-head).
    for (const row of majorRows) {
      expect(row.querySelectorAll('h2.om-major-heading')).toHaveLength(1);
    }
    root.remove();
  });
});
