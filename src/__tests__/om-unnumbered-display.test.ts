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

import { OmBuilderToolsSlot } from '@/components/OmBuilderToolsSlot';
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
