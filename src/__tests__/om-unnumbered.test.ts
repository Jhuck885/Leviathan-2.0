import { describe, expect, it, vi } from 'vitest';
import {
  displayDocNumber,
  printedDocNumber,
  isPlaceholderDocNumber,
  manualStatusOf,
  newPlaceholderDocNumber,
  unnumberedLabel,
} from '@/lib/om-unnumbered';
import { assignDocumentNumber, ASSIGN_FLUSH_MESSAGE, ASSIGN_INVALID_MESSAGE } from '@/lib/om-assign-number';
import { normalizeContext } from '@/lib/om-builder-model';
import { pageHeaderHtml, emptyCover, defaultRevisionRows } from '@/lib/om-front-matter';
import { buildOmDocumentHtml } from '@/lib/om-document-html';
import { emptySectionOverrides } from '@/lib/om-section-overrides';
import { getOmTemplate } from '@/lib/om-template';

const U = 'UNNUMBERED-abcdefghij0123456789';
const N = 'MCI-PS-9999997-E2E-OMM-REV0';

describe('placeholder key', () => {
  it('one check recognises only the placeholder format', () => {
    expect(isPlaceholderDocNumber(U)).toBe(true);
    expect(isPlaceholderDocNumber(newPlaceholderDocNumber())).toBe(true);
    for (const n of [N, 'TEMPLATE::user:x', 'UNNUMBERED-', 'UNNUMBERED-ABC', 'unnumbered-abcdefghij0123456789', '', null, 5]) {
      expect(isPlaceholderDocNumber(n)).toBe(false);
    }
    expect(newPlaceholderDocNumber()).not.toBe(newPlaceholderDocNumber());
  });

  it('display and label helpers', () => {
    expect(displayDocNumber(U)).toBe('');
    expect(displayDocNumber(N)).toBe(N);
    expect(manualStatusOf({ documentNumber: U })).toBe('Working');
    expect(manualStatusOf({ documentNumber: U, manualStatus: 'Master' })).toBe('Master');
    expect(manualStatusOf({ documentNumber: N })).toBeNull();
    expect(unnumberedLabel({ documentNumber: U, manualStatus: 'Master' })).toBe('Unnumbered (Master)');
  });

  it('boot context: division from ctx, OMM kind, label kept', () => {
    const ctx = normalizeContext({ documentNumber: U, projectType: 'TRT', docType: 'OMM', manualStatus: 'Master' })!;
    expect(ctx.documentNumber).toBe(U);
    expect(ctx.projectType).toBe('TRT');
    expect(ctx.docType).toBe('OMM');
    expect(ctx.manualStatus).toBe('Master');
    expect(normalizeContext({ documentNumber: N })!.manualStatus).toBeUndefined();
    // A master that was given this number stays the master; Working means nothing on a numbered book.
    expect(normalizeContext({ documentNumber: N, manualStatus: 'Master', masterNumber: N })).toMatchObject({ manualStatus: 'Master', masterNumber: N });
    // A Master label without this number's mark came from another book: not a Master here.
    expect(normalizeContext({ documentNumber: N, manualStatus: 'Master' })!.manualStatus).toBeUndefined();
    expect(normalizeContext({ documentNumber: N, manualStatus: 'Working' })!.manualStatus).toBeUndefined();
  });

  it('print output never shows the placeholder', () => {
    expect(printedDocNumber(U)).toBe('O&M Manual');
    expect(printedDocNumber(N)).toBe(N);
    expect(pageHeaderHtml('PS', U)).not.toContain('UNNUMBERED');
    expect(pageHeaderHtml('PS', U)).toContain('O&amp;M Manual');
    expect(pageHeaderHtml('PS', N).replace(/<wbr>/g, '')).toContain(N);
    const ctx = normalizeContext({ documentNumber: U, projectType: 'PS', docType: 'OMM', psTemplateId: 'ps-go-by' })!;
    const tpl = getOmTemplate('PS', { psTemplateId: 'ps-go-by', documentNumber: U });
    const html = buildOmDocumentHtml({
      ctx,
      cover: emptyCover(),
      revisionRows: defaultRevisionRows(ctx),
      fields: {},
      fixed: tpl.fixed,
      customSections: {},
      mediaMap: {},
      sectionOverrides: emptySectionOverrides(),
    });
    expect(html.length).toBeGreaterThan(1000);
    expect(html).not.toContain('UNNUMBERED');
  });
});

describe('assignDocumentNumber (D3: flush first)', () => {
  const ok = (body: unknown, status = 200) =>
    vi.fn(async () => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }));

  it('flushes, then renames', async () => {
    const order: string[] = [];
    const flush = vi.fn(async () => (order.push('flush'), true));
    const fetchImpl = vi.fn(async (_u: RequestInfo | URL, init?: RequestInit) => {
      order.push('rename');
      expect(JSON.parse(String(init?.body))).toEqual({ from: U, to: N, ctx: { client: 'C' } });
      return new Response(JSON.stringify({ ok: true, ctx: { documentNumber: N } }), { status: 200 });
    });
    const r = await assignDocumentNumber({ from: U, to: N, patch: { client: 'C' }, flush, fetchImpl });
    expect(r).toEqual({ ok: true, ctx: { documentNumber: N } });
    expect(order).toEqual(['flush', 'rename']);
  });

  it('blocks numbering when the flush fails or throws', async () => {
    for (const flush of [async () => false, async () => { throw new Error('x'); }]) {
      const fetchImpl = ok({});
      const r = await assignDocumentNumber({ from: U, to: N, patch: {}, flush, fetchImpl });
      expect(r).toEqual({ ok: false, error: ASSIGN_FLUSH_MESSAGE });
      expect(fetchImpl).not.toHaveBeenCalled();
    }
  });

  it('rejects an invalid number before flushing', async () => {
    const flush = vi.fn(async () => true);
    const fetchImpl = ok({});
    const r = await assignDocumentNumber({ from: U, to: 'MCI-PS-9999997', patch: {}, flush, fetchImpl });
    expect(r).toEqual({ ok: false, error: ASSIGN_INVALID_MESSAGE, numberField: true });
    expect(flush).not.toHaveBeenCalled();
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('shows the exists message on 409 BOOK_EXISTS and the server error otherwise', async () => {
    const flush = async () => true;
    expect(await assignDocumentNumber({ from: U, to: N, patch: {}, flush, fetchImpl: ok({ error: 'x', code: 'BOOK_EXISTS' }, 409) }))
      .toEqual({ ok: false, error: 'A book with that number already exists.', numberField: true });
    expect(await assignDocumentNumber({ from: U, to: N, patch: {}, flush, fetchImpl: ok({ error: 'Bad number' }, 400) }))
      .toEqual({ ok: false, error: 'Bad number' });
  });

  it('only applies to unnumbered manuals', async () => {
    const flush = vi.fn(async () => true);
    const r = await assignDocumentNumber({ from: N, to: N, patch: {}, flush });
    expect(r.ok).toBe(false);
    expect(flush).not.toHaveBeenCalled();
  });
});
