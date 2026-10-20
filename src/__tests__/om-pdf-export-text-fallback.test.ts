import { afterEach, describe, expect, it, vi } from 'vitest';

// The backup writer is stubbed: these tests only check what the pop-up-blocked message tells the user.
const writer = vi.hoisted(() => ({ blank: false }));
vi.mock('@/lib/om-pdf-write', () => ({
  writeOmPdfBytes: vi.fn(async (_html: string, _title: string, opts: { onSymbolsBlanked?: () => void } = {}) => {
    if (writer.blank) opts.onSymbolsBlanked?.();
    return new Uint8Array([37, 80, 68, 70]);
  }),
  downloadPdfBytes: vi.fn(),
}));

import { exportOmPdf } from '@/lib/om-pdf-export';

const HTML = '<p>Pump station body text long enough to export</p>';

afterEach(() => {
  vi.unstubAllGlobals();
  writer.blank = false;
});

describe('pop-up blocked: plain text PDF fallback message', () => {
  it('says arrows and check marks print as spaces when the writer had to leave them out', async () => {
    vi.stubGlobal('window', { open: () => null, location: { origin: 'https://example.test' } });
    writer.blank = true;
    await expect(exportOmPdf(HTML, 'x.pdf', undefined, 'PS', undefined)).rejects.toThrow(/Arrows and check marks could not be drawn in that file and print as spaces\.$/);
  });

  it('keeps the message as before when nothing was left out', async () => {
    vi.stubGlobal('window', { open: () => null, location: { origin: 'https://example.test' } });
    const err = await exportOmPdf(HTML, 'x.pdf', undefined, 'PS', undefined).catch((e: Error) => e);
    expect((err as Error).message).toBe(
      'Pop-up blocked. Allow pop-ups, then click Generate PDF again.\n\n' +
        'A plain text PDF was downloaded as a fallback. That file is editable in Acrobat but does not keep the branded layout.'
    );
  });
});
