// @vitest-environment jsdom
// The Master / Working select is the owner's; anyone else sees the label as text.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { DocumentContextBar, type DocCtx } from '@/components/DocumentContextBar';
import { SessionEmailContext } from '@/lib/session-email-context';
import { OWNER_EMAIL } from '@/lib/owner';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const ctx: DocCtx = {
  documentNumber: 'UNNUMBERED-abcdefghij0123456789', projectType: 'TRT', projectNumber: '', client: 'C', description: 'D',
  docType: 'OMM', docTypeName: 'O&M Manual', revision: '', revisionLabel: '', manualStatus: 'Master',
};

let root: Root | undefined;
let host: HTMLDivElement | undefined;

async function render(email: string | null) {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => {
    root!.render(createElement(SessionEmailContext.Provider, { value: email }, createElement(DocumentContextBar, { ctx, onCtxChange: vi.fn() })));
  });
  return host;
}

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
});

describe('Master / Working badge (dropdown removed)', () => {
  it('shows the Master badge for the owner (no select)', async () => {
    const h = await render(OWNER_EMAIL);
    expect(h.querySelector('select[aria-label="Manual label"]')).toBeNull();
    expect(h.querySelector('[data-manual-label]')?.getAttribute('data-manual-label') || h.querySelector('[data-manual-label]')?.textContent).toMatch(/Master/);
    expect(h.querySelector('[data-manual-badge="master"]')).not.toBeNull();
  });

  it.each(['writer@motorcontrols.com', null])('shows the Master badge for %s with no select', async (email) => {
    const h = await render(email);
    expect(h.querySelector('select[aria-label="Manual label"]')).toBeNull();
    expect(h.querySelector('[data-manual-label]')?.textContent).toMatch(/Master/);
  });
});
