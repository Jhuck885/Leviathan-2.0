import { describe, it, expect } from 'vitest';
import { printBook, PRINT_CASES } from './fixtures/builder-print-cases';
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { atRevisionDate } from './fixtures/revision-date';
import { ensurePreparedPrintHtml } from '@/lib/om-publish-attach-server';

describe('ensurePreparedPrintHtml', () => {
  it('adds om-print-shell when missing', async () => {
    const book = await printBook(PRINT_CASES['fb-omm']);
    const html = atRevisionDate(() => buildOmDocumentHtml({ ...book }));
    expect(html.includes('om-print-shell')).toBe(false);
    expect(html.includes('om-page-header')).toBe(true);
    const prepared = await ensurePreparedPrintHtml(html, 'FB');
    expect(prepared.includes('om-print-shell')).toBe(true);
    expect(prepared.includes('om-print-thead-header')).toBe(true);
    // idempotent
    expect(await ensurePreparedPrintHtml(prepared, 'FB')).toBe(prepared);
  });
});
