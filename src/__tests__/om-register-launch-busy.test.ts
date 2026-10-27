// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { DocumentRegisterEntry } from '@/domain/types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const ROW: DocumentRegisterEntry = {
  id: 'r9999997',
  documentNumber: 'MCI\u2013TRT-9999997\u2013E2E CLIENT\u2013SITE RO\u2013OMM\u2013REV0.1',
  baseKey: 'k',
  projectType: 'TRT',
  projectTypeName: 'Treatment',
  projectNumber: '9999997',
  client: 'E2E CLIENT',
  description: 'SITE RO',
  category: 'om',
  docType: 'OMM',
  docTypeName: 'Operation & Maintenance Manual',
  revision: '0.1',
  revisionType: 'review',
  revisionLabel: 'Review',
  status: 'Current',
  createdAt: '2026-10-26T00:00:00.000Z',
} as DocumentRegisterEntry;

vi.mock('@/lib/register-api', async (orig) => ({
  ...(await orig<typeof import('@/lib/register-api')>()),
  listRegister: async () => [ROW],
}));

import { DocumentNumberGenerator } from '@/components/DocumentNumberGenerator';

let root: Root;
let host: HTMLDivElement;
let release: (res: Response) => void;
let draftCalls: number;

function omButton(): HTMLButtonElement {
  const b = [...host.querySelectorAll('tbody button')].find((x) => /^(O&M|Opening\u2026)$/.test(x.textContent || ''));
  if (!b) throw new Error('no O&M button');
  return b as HTMLButtonElement;
}

beforeEach(async () => {
  localStorage.clear();
  draftCalls = 0;
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) => {
      // A 404 lookup is a new TRT number, which is stored on its row as an RO Template book first.
      if (String(url) === '/api/drafts/open-new?row=existing') return Promise.resolve({ ok: true, status: 200, json: async () => ({ ok: true }) } as Response);
      if (String(url).startsWith('/api/drafts/')) {
        draftCalls++;
        return new Promise<Response>((r) => {
          release = r;
        });
      }
      return Promise.resolve({ ok: true, status: 200, json: async () => ({}) } as Response);
    })
  );
  vi.stubGlobal('alert', vi.fn());
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => {
    root.render(createElement(DocumentNumberGenerator));
  });
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('register O&M button while the saved-book lookup is pending', () => {
  it('shows Opening\u2026 and is disabled and aria-busy', async () => {
    const btn = omButton();
    expect(btn.textContent).toBe('O&M');
    expect(btn.disabled).toBe(false);
    expect(btn.getAttribute('aria-busy')).toBe('false');
    await act(async () => {
      btn.click();
    });
    const busy = omButton();
    expect(busy.textContent).toBe('Opening\u2026');
    expect(busy.disabled).toBe(true);
    expect(busy.getAttribute('aria-busy')).toBe('true');
  });

  it('a second click while pending does not start a second launch', async () => {
    const btn = omButton();
    await act(async () => {
      btn.click();
      btn.click();
      btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(draftCalls).toBe(1);
  });

  it('re-enables the button when the storage-full message shows', async () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      const err = new Error('quota');
      err.name = 'QuotaExceededError';
      throw err;
    });
    const alertFn = globalThis.alert as unknown as ReturnType<typeof vi.fn>;
    let stateWhenAlerted: { text: string | null; disabled: boolean } | null = null;
    alertFn.mockImplementation(() => {
      stateWhenAlerted = { text: omButton().textContent, disabled: omButton().disabled };
    });
    await act(async () => {
      omButton().click();
    });
    await act(async () => {
      release({ ok: false, status: 404, json: async () => ({}) } as Response);
    });
    await vi.waitFor(() => expect(omButton().textContent).toBe('O&M'));
    expect(alertFn).toHaveBeenCalledTimes(1);
    expect(stateWhenAlerted).toEqual({ text: 'O&M', disabled: false });
    expect(omButton().disabled).toBe(false);
    expect(omButton().getAttribute('aria-busy')).toBe('false');
  });

  it('re-enables the button when this browser blocks storage entirely', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    await act(async () => {
      omButton().click();
    });
    await act(async () => {
      release({ ok: false, status: 404, json: async () => ({}) } as Response);
    });
    await vi.waitFor(() => expect(omButton().textContent).toBe('O&M'));
    expect(omButton().textContent).toBe('O&M');
    expect(omButton().disabled).toBe(false);
  });
});
