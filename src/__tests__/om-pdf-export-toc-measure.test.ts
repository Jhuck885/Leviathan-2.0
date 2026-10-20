// @vitest-environment jsdom
// The print window TOC is measured on the print DOM as it prints: after the Acrobat text
// sanitize (which rewrites dashes, quotes and spaces, and can re-wrap lines), just before print().
import { afterEach, describe, expect, it, vi } from 'vitest';

const seen = vi.hoisted(() => ({ calls: [] as { text: string; printed: boolean }[], printed: false }));
vi.mock('@/lib/om-toc-paginate', async (orig) => ({
  ...(await orig<typeof import('@/lib/om-toc-paginate')>()),
  applyMeasuredTocPages: vi.fn((root: HTMLElement) => {
    seen.calls.push({ text: root.textContent || '', printed: seen.printed });
    return {};
  }),
}));

import { exportOmPdf } from '@/lib/om-pdf-export';

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
  seen.calls = [];
  seen.printed = false;
});

describe('print window TOC measure', () => {
  it('runs after the Acrobat sanitize, just before print()', async () => {
    const frame = document.createElement('iframe');
    document.body.appendChild(frame);
    const win = frame.contentWindow!;
    const w = { document: win.document, alert: () => {}, focus: () => {}, close: () => {}, print: () => (seen.printed = true) };
    vi.stubGlobal('open', () => w);
    const html =
      '<div class="om-body"><h2 class="om-major-heading" data-sec="1.0">Section 1.0 Pump \u2013 Station</h2>' +
      '<p>Body text \u201cquoted\u201d long enough to export as a print window.</p></div>';
    await exportOmPdf(html, 'x.pdf', undefined, 'PS', undefined);
    expect(seen.calls).toHaveLength(1);
    expect(seen.calls[0].printed).toBe(false);
    expect(seen.printed).toBe(true);
    // The measured text is the sanitized text.
    expect(seen.calls[0].text).toContain('Pump - Station');
    expect(seen.calls[0].text).toContain('"quoted"');
    expect(seen.calls[0].text).not.toMatch(/[\u2013\u201c\u201d]/);
  });
});
