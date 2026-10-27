import { describe, it, expect } from 'vitest';
import type { DocumentRegisterEntry } from '@/domain/types';
import { registerOmContext, seedRegisterLaunch, templateBookPayload, type SavedBook } from '@/lib/om-register-launch';
import { RO_TEMPLATE_ID } from '@/lib/om-wet-templates';
import { manualStatusOf } from '@/lib/om-unnumbered';

const NUMBER = 'MCI\u2013TRT-9999997\u2013E2E CLIENT\u2013SITE RO\u2013OMM\u2013REV0.1';

function row(over: Partial<DocumentRegisterEntry> = {}): DocumentRegisterEntry {
  return {
    id: 'r1', documentNumber: NUMBER, baseKey: 'k', projectType: 'TRT', projectTypeName: 'Treatment',
    projectNumber: '9999997', client: 'E2E CLIENT', description: 'SITE RO', category: 'om', docType: 'OMM',
    docTypeName: 'O&M Manual', revision: '0.1', revisionType: 'review', revisionLabel: 'Review', status: 'Current',
    createdAt: '2026-10-26T00:00:00.000Z', ...over,
  } as DocumentRegisterEntry;
}

async function launch(entry: DocumentRegisterEntry, saved: SavedBook) {
  const posted: Record<string, unknown>[] = [];
  const ctx = registerOmContext(entry, saved);
  const res = await seedRegisterLaunch(entry.documentNumber, ctx, saved, async (d) => { posted.push(d); return { ok: true }; });
  return { ctx, res, posted };
}

describe('register O&M button seeds a new WET book from the RO Template', () => {
  it('stores a fresh TRT number as an RO Template book with the row prefill, Working', async () => {
    const { ctx, res, posted } = await launch(row(), { status: 'new' });
    expect(ctx.wetTemplateId).toBe(RO_TEMPLATE_ID);
    expect(res).toEqual({ seeded: true, ro: true, ok: true });
    expect(posted).toHaveLength(1);
    const d = posted[0] as { documentNumber: string; ctx: Record<string, unknown>; fields: Record<string, string>; customSections: Record<string, { content?: string }[]> };
    expect(d.documentNumber).toBe(NUMBER);
    expect(d.ctx.wetTemplateId).toBe(RO_TEMPLATE_ID);
    expect(d.ctx).toMatchObject({ documentNumber: NUMBER, projectType: 'TRT', client: 'E2E CLIENT', description: 'SITE RO', projectNumber: '9999997' });
    expect(manualStatusOf(d.ctx)).not.toBe('Master');
    expect(d.fields.s1_3_3).toMatch(/^Do not operate below minimum rated flow/);
    const text = Object.values(d.customSections).flat().map((s) => s.content || '').join('\n');
    expect(text).toContain('The RO system is skid-mounted');
    expect(text).not.toContain('500,000 GPD');
  });

  it('does not reseed a number that already has a saved book, and keeps its template', async () => {
    const saved: SavedBook = { status: 'exists', ctx: { documentNumber: NUMBER, wetTemplateId: 'plh-goby' } };
    const { ctx, res, posted } = await launch(row(), saved);
    expect(res.seeded).toBe(false);
    expect(posted).toHaveLength(0);
    expect(ctx.wetTemplateId).toBe('plh-goby');
    const none = await launch(row(), { status: 'exists', ctx: { documentNumber: NUMBER } });
    expect(none.posted).toHaveLength(0);
    expect(none.ctx.wetTemplateId).toBeUndefined();
  });

  it('does not seed when the server gave no answer', async () => {
    const down = await launch(row(), { status: 'unknown' });
    expect(down.posted).toHaveLength(0);
    expect(down.ctx.wetTemplateId).toBe('plh-goby');
    for (const projectType of ['PS', 'CP'] as const) expect((await launch(row({ projectType }), { status: 'unknown' })).posted).toHaveLength(0);
  });
});

describe('register O&M button stores the template book for a row with no book, on every type', () => {
  it.each([
    ['PS O&M', { projectType: 'PS' }],
    ['CP O&M', { projectType: 'CP' }],
    ['FB O&M', { projectType: 'FB' }],
    ['Engineering O&M', { projectType: 'PS', category: 'eng' }],
    ['WSP', { projectType: 'PS', category: 'eng', docType: 'WSP', docTypeName: 'Written Specification' }],
    ['PCN', { projectType: 'PS', category: 'eng', docType: 'PCN', docTypeName: 'Project Change Notification', documentNumber: 'PCN-9999997' }],
  ] as [string, Partial<DocumentRegisterEntry>][])('%s', async (_name, over) => {
    const entry = row(over);
    const { ctx, res, posted } = await launch(entry, { status: 'new' });
    expect(res).toEqual({ seeded: true, ok: true });
    expect(posted).toHaveLength(1);
    expect({ ...posted[0], savedAt: '' }).toEqual({ ...templateBookPayload(entry.documentNumber, ctx), savedAt: '' });
    expect((await launch(entry, { status: 'exists', ctx: { documentNumber: entry.documentNumber } })).posted).toHaveLength(0);
  });

  it('reports a failed store so the builder does not open', async () => {
    const entry = row({ projectType: 'PS' });
    const ctx = registerOmContext(entry, { status: 'new' });
    const res = await seedRegisterLaunch(entry.documentNumber, ctx, { status: 'new' }, async () => ({ ok: false, error: 'Drive is down.' }));
    expect(res).toEqual({ seeded: true, ok: false, error: 'Drive is down.' });
    const threw = await seedRegisterLaunch(entry.documentNumber, ctx, { status: 'new' }, async () => {
      throw new Error('x');
    });
    expect(threw.ok).toBe(false);
  });
});
