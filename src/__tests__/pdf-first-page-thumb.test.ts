import { describe, expect, it } from 'vitest';
import { renderPdfFirstPageThumb } from '@/lib/pdf-first-page-thumb';

describe('renderPdfFirstPageThumb', () => {
  it('returns null for empty / tiny inputs without throwing', async () => {
    expect(await renderPdfFirstPageThumb('')).toBeNull();
    expect(await renderPdfFirstPageThumb('data:application/pdf;base64,QQ==')).toBeNull();
  });
});
