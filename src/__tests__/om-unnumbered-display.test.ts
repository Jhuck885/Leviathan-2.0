// @vitest-environment jsdom
// Unnumbered manuals show "UNNUMBERED" on screen instead of their placeholder key; the stored key,
// and the copy action's source number, stay the placeholder.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';

const copied: string[] = [];
vi.mock('@/components/OmCopyBookButton', () => ({
  useCopyBook: (n: string) => ({ busy: false, msg: '', failed: false, run: () => copied.push(n) }),
}));
vi.mock('@/components/OmDownloadSnapshotButton', () => ({ useExportWorkingCopy: () => ({ busy: false, msg: '', run: () => {} }) }));
vi.mock('@/components/OmSaveCloseButton', () => ({ useSaveClose: () => ({ busy: false, msg: null, run: () => {} }) }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }) }));

import { OmBuilderToolsSlot } from '@/components/OmBuilderToolsSlot';
import { DraftsList } from '@/components/DraftsList';
import { SessionEmailContext } from '@/lib/session-email-context';
import { OWNER_EMAIL } from '@/lib/owner';
import { displayDocNumber, uiDocNumber } from '@/lib/om-unnumbered';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const PLACEHOLDER = 'UNNUMBERED-abcdefghij0123456789';
const REAL = 'MCI-TRT-9999997-TEST-OMM-REV0';

describe('uiDocNumber', () => {
  it('shows a placeholder key as UNNUMBERED', () => {
    expect(uiDocNumber(PLACEHOLDER)).toBe('UNNUMBERED');
    expect(uiDocNumber(`  ${PLACEHOLDER} `)).toBe('UNNUMBERED');
  });
  it('leaves real numbers unchanged', () => {
    expect(uiDocNumber(REAL)).toBe(REAL);
    expect(uiDocNumber('MCI\u2013PS\u20139999997\u2013OMM\u2013REV0')).toBe('MCI\u2013PS\u20139999997\u2013OMM\u2013REV0');
    // Not the placeholder shape: shown as typed.
    expect(uiDocNumber('UNNUMBERED-short')).toBe('UNNUMBERED-short');
  });
  it('is safe for null, undefined and empty', () => {
    expect(uiDocNumber(null)).toBe('');
    expect(uiDocNumber(undefined)).toBe('');
    expect(uiDocNumber('')).toBe('');
  });
  it('does not change the print/PDF number (still empty for a placeholder)', () => {
    expect(displayDocNumber(PLACEHOLDER)).toBe('');
    expect(displayDocNumber(REAL)).toBe(REAL);
  });
});

describe('builder header strip', () => {
  let root: Root;
  let host: HTMLDivElement;
  beforeEach(() => {
    copied.length = 0;
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
  });
  afterEach(async () => {
    await act(async () => root.unmount());
    host.remove();
    document.body.innerHTML = '';
  });
  const render = async (documentNumber: string) =>
    act(async () => {
      root.render(
        createElement(OmBuilderToolsSlot, {
          fixed: [], fields: {}, customSections: {}, sectionOverrides: {} as never, sectionGroups: [], extraMajors: [],
          documentNumber, docName: 'Test client', setOpenMajors: () => {}, setOpenSubs: () => {},
        })
      );
    });
  const shown = () => host.querySelector('#om-doc-strip span.font-mono')?.textContent;

  it('shows UNNUMBERED for a placeholder and keeps the key for actions', async () => {
    await render(PLACEHOLDER);
    expect(shown()).toBe('UNNUMBERED');
    expect(host.textContent).not.toContain(PLACEHOLDER);
    await act(async () => (host.querySelector('button[aria-haspopup="menu"]') as HTMLButtonElement).click());
    const copy = [...document.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')].find((b) => b.textContent?.includes('Copy to new number'))!;
    await act(async () => copy.click());
    expect(copied).toEqual([PLACEHOLDER]);
  });
  it('shows a real number unchanged', async () => {
    await render(REAL);
    expect(shown()).toBe(REAL);
  });
});

describe('drafts list checkboxes', () => {
  const PLACEHOLDER_2 = 'UNNUMBERED-zyxwvutsrq9876543210';
  const row = (id: string, documentNumber: string, client: string, description: string) => ({
    id, documentNumber, client, description, projectType: 'TRT', revision: '0', status: 'draft',
    updatedAt: '2026-10-26T15:00:00.000Z', createdBy: null, updatedBy: null, sizeBytes: 10,
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    document.body.innerHTML = '';
  });

  it('gives each unnumbered row its own label without the placeholder key', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({
      drafts: [row('a', PLACEHOLDER, '9999997 Client A', 'Pump A'), row('b', PLACEHOLDER_2, '9999997 Client B', 'Pump B')],
    }), { status: 200 })));
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    // Selecting books is for deleting them, which only the owner does.
    await act(async () => root.render(createElement(SessionEmailContext.Provider, { value: OWNER_EMAIL }, createElement(DraftsList))));
    const labels = [...host.querySelectorAll('tbody input[type="checkbox"]')].map((el) => el.getAttribute('aria-label') || '');
    expect(labels).toHaveLength(2);
    expect(new Set(labels).size).toBe(2);
    for (const l of labels) {
      expect(l).toContain('UNNUMBERED');
      expect(l).not.toContain(PLACEHOLDER);
      expect(l).not.toContain(PLACEHOLDER_2);
    }
    await act(async () => root.unmount());
  });
  it('marks a numbered master and says "showing N of M" when the list is capped', async () => {
    const master = { ...row('m', REAL, 'E2E META', 'PLANT'), manualStatus: 'Master' };
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({
      drafts: [master, row('b', PLACEHOLDER_2, 'B', 'Pump B')], total: 7,
    }), { status: 200 })));
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    await act(async () => root.render(createElement(DraftsList)));
    expect(host.querySelector('[data-drafts-capped]')?.textContent).toBe('Showing the 2 most recent of 7 books.');
    const rows = [...host.querySelectorAll('tbody tr')].map((r) => r.textContent || '');
    expect(rows.find((t) => t.includes('E2E META'))).toContain('Rev 0 · draft · Master');
    await act(async () => root.unmount());
  });

  it('says nothing about a cap when every book is listed', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ drafts: [row('a', REAL, 'A', 'P')] }), { status: 200 })));
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    await act(async () => root.render(createElement(DraftsList)));
    expect(host.querySelector('[data-drafts-capped]')).toBeNull();
    expect(host.textContent).not.toContain('· Master');
    await act(async () => root.unmount());
  });
});
