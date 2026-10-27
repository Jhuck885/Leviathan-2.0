// The ABC phrase list: never ABC on its own, and a failed template load is not kept.
import { afterEach, describe, expect, it, vi } from 'vitest';

afterEach(() => {
  vi.doUnmock('@/lib/om-ro-template');
  vi.resetModules();
});

describe('ABC phrases', () => {
  it('never lists ABC on its own', async () => {
    const { abcPhrasesIn } = await import('@/lib/om-template-placeholders');
    expect(abcPhrasesIn(['ABC', 'Rated ABC.', '(ABC)', '500 GPM @ABC PSI'])).toEqual(['@ABC PSI']);
  });

  it('reads the templates again after a failed load', async () => {
    vi.resetModules();
    const real = await vi.importActual<typeof import('@/lib/om-ro-template')>('@/lib/om-ro-template');
    let calls = 0;
    vi.doMock('@/lib/om-ro-template', () => ({
      ...real,
      loadRoTemplate: async (...args: Parameters<typeof real.loadRoTemplate>) => {
        calls += 1;
        if (calls === 1) throw new Error('template read failed');
        return real.loadRoTemplate(...args);
      },
    }));
    const { seededAbcPhrases } = await import('@/lib/om-template-placeholders');
    await expect(seededAbcPhrases()).rejects.toThrow('template read failed');
    await expect(seededAbcPhrases()).resolves.toContain('@ABC PSI');
  });
});
