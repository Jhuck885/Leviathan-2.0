// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { checkBook, checkPasses, reviewNotes } from '@/lib/om-issue-check';
import { OmCheckPanel, requestCheck } from '@/components/OmCheckPanel';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const N = 'MCI\u2013TRT-9999997\u2013NOTES\u2013PLANT\u2013OMM\u2013REV0.1';
const ctx = { documentNumber: N, projectType: 'TRT', client: 'Acme Water', description: 'RO plant', projectNumber: '9999997' };
const book = (cover: Record<string, unknown>) => ({ ctx, fields: {}, customSections: {}, mediaMap: {}, cover: { bannerTitle: 'RO PLANT MANUAL', ...cover }, sectionOverrides: {} });

describe('Check review notes', () => {
  it('notes a cover with no system image, without blocking and without touching the findings', () => {
    const b = book({});
    expect(reviewNotes(b)).toEqual([expect.objectContaining({ kind: 'cover-image', blocking: false, target: 'cover', where: 'Cover' })]);
    expect(checkBook(b).some((f) => f.kind === 'cover-image')).toBe(false);
    expect(checkPasses(checkBook(b))).toBe(checkPasses(checkBook(book({ systemImageDataUrl: 'data:image/png;base64,iVBORw0KGgo=' }))));
  });

  it('tells an image the cover can\'t show apart from no image, as the cover print does', () => {
    for (const bad of ['   ', 'data:text/html;base64,PGI+', 'https://example.com/a.png']) {
      const [n] = reviewNotes(book({ systemImageDataUrl: bad }));
      expect(n).toEqual(expect.objectContaining({ kind: 'cover-image', blocking: false }));
      expect(n.message).toContain('Image could not be displayed');
    }
    expect(reviewNotes(book({ systemImageDataUrl: '' }))[0].message).toContain('No system image');
  });

  it('says nothing once a system image is set', () => {
    expect(reviewNotes(book({ systemImageDataUrl: 'data:image/png;base64,iVBORw0KGgo=' }))).toEqual([]);
  });

  it('requestCheck passes notes through, and an older response without notes gives none', async () => {
    const note = reviewNotes(book({}))[0];
    const withNotes = await requestCheck({ documentNumber: N, savedAt: 's', fetcher: (async () => new Response(JSON.stringify({ ok: true, findings: [], notes: [note] }))) as unknown as typeof fetch });
    expect(withNotes).toEqual({ kind: 'done', findings: [], notes: [note] });
    const without = await requestCheck({ documentNumber: N, savedAt: 's', fetcher: (async () => new Response(JSON.stringify({ ok: true, findings: [] }))) as unknown as typeof fetch });
    expect(without).toEqual({ kind: 'done', findings: [], notes: [] });
  });

  it('the panel shows a passing Check and lists the note under "To review"', async () => {
    const note = reviewNotes(book({}))[0];
    const host = document.createElement('div');
    document.body.appendChild(host);
    const jumps: string[] = [];
    const root = createRoot(host);
    await act(async () => {
      root.render(createElement(OmCheckPanel, {
        documentNumber: N, role: 'document', savedAt: () => 's', onJump: (t: string) => jumps.push(t),
        fetcher: (async () => new Response(JSON.stringify({ ok: true, findings: [], notes: [note] }))) as unknown as typeof fetch,
      }));
    });
    await act(async () => { (host.querySelector('[data-testid="om-check-run"]') as HTMLButtonElement).click(); });
    expect(host.querySelector('[data-testid="om-check-pass"]')).not.toBeNull();
    const li = host.querySelector('[data-testid="om-check-note"]')!;
    expect(li.getAttribute('data-kind')).toBe('cover-image');
    expect(li.textContent).toContain('No system image');
    await act(async () => { (li.querySelector('button') as HTMLButtonElement).click(); });
    expect(jumps).toEqual(['cover']);
    act(() => root.unmount());
  });
});
