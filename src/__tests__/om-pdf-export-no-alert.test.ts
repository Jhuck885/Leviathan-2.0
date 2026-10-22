// @vitest-environment jsdom
// Print/PDF opens the print window and calls print() with no alert(): the Save as PDF hint is the
// banner at the top of the print window, which is screen-only (@media print hides it).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { exportOmPdf } from '@/lib/om-pdf-export';

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
});

function printWindow() {
  const frame = document.createElement('iframe');
  document.body.appendChild(frame);
  const win = frame.contentWindow!;
  const w = { document: win.document, alert: vi.fn(), focus: vi.fn(), close: vi.fn(), print: vi.fn() };
  vi.stubGlobal('open', () => w);
  return w;
}

const BOOK =
  '<div class="om-body"><h2 class="om-major-heading" data-sec="1.0">Section 1.0 Pump Station</h2>' +
  '<p>Body text long enough to export as a print window.</p></div>';

describe('Print/PDF has no alert', () => {
  it('prints without calling alert on the print window or the builder window', async () => {
    const w = printWindow();
    const builderAlert = vi.fn();
    vi.stubGlobal('alert', builderAlert);
    await exportOmPdf(BOOK, 'x.pdf', undefined, 'PS', undefined);
    expect(w.print).toHaveBeenCalledTimes(1);
    expect(w.alert).not.toHaveBeenCalled();
    expect(builderAlert).not.toHaveBeenCalled();
    const hint = w.document.querySelector('.om-acrobat-hint');
    expect(hint?.textContent).toContain('Save as PDF');
    expect(hint?.textContent).toContain('Microsoft Print to PDF drops clickable links.');
  });

  it('a missing cross-reference still prints with no alert; the note is in the banner', async () => {
    const w = printWindow();
    await exportOmPdf(BOOK.replace('</p>', ' See <span data-xref="c-gone" class="om-xref-missing">[missing section reference]</span>.</p>'), 'x.pdf', undefined, 'PS', undefined);
    expect(w.print).toHaveBeenCalledTimes(1);
    expect(w.alert).not.toHaveBeenCalled();
    expect(w.document.querySelector('.om-acrobat-hint .om-xref-notice')?.textContent).toBe('Cross-references:');
  });
});

describe('Save as PDF banner is screen-only', () => {
  it('is hidden in print media', async () => {
    const w = printWindow();
    await exportOmPdf(BOOK, 'x.pdf', undefined, 'PS', undefined);
    const rules = Array.from(w.document.styleSheets).flatMap((s) => Array.from(s.cssRules));
    const print = rules.filter((r): r is CSSMediaRule => r instanceof w.document.defaultView!.CSSMediaRule && /\bprint\b/.test(r.media.mediaText));
    const hide = print.flatMap((m) => Array.from(m.cssRules) as CSSStyleRule[]).filter((r) => r.selectorText === '.om-acrobat-hint');
    expect(hide.map((r) => [r.style.getPropertyValue('display'), r.style.getPropertyPriority('display')])).toContainEqual(['none', 'important']);
    // The banner sits outside the printed book.
    expect(w.document.querySelector('#om-root .om-acrobat-hint')).toBeNull();
  });
});
