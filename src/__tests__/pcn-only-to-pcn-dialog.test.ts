// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { RenameDocumentDialog } from '@/components/RenameDocumentDialog';
import { PCN_SOURCE_MESSAGE } from '@/lib/om-number-target';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let host: HTMLDivElement;
const fetchSpy = vi.fn(async () => new Response('{}', { status: 200 }));
const saveRequests: Event[] = [];
const onSave = (e: Event) => {
  e.preventDefault(); // claims the request, as the open builder does
  saveRequests.push(e);
  (e as CustomEvent<{ done?: (ok: boolean) => void }>).detail?.done?.(true);
};

const button = (name: string) =>
  [...host.querySelectorAll('button')].find((b) => b.textContent?.trim() === name) as HTMLButtonElement;

async function tryNumber(from: string, to: string) {
  await act(async () => {
    root.render(createElement(RenameDocumentDialog, { open: true, from, initialCtx: { projectType: 'PS' }, onRenamed: vi.fn(), onClose: vi.fn() }));
  });
  await act(async () => button('Correct this draft').click());
  const input = host.querySelector('input[type=text]') as HTMLInputElement;
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
  await act(async () => {
    setter.call(input, to);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await act(async () => button('Save corrected number').click());
  return host.querySelector('p.text-red-700')?.textContent?.trim() || '';
}

beforeEach(() => {
  fetchSpy.mockClear();
  saveRequests.length = 0;
  vi.stubGlobal('fetch', fetchSpy);
  // The O&M Builder's save-now listener, as when the book is open in the builder.
  window.addEventListener('mci-om-save-draft-now', onSave);
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  window.removeEventListener('mci-om-save-draft-now', onSave);
  vi.unstubAllGlobals();
});

describe('Change # dialog: a PCN manual can only take another PCN number', () => {
  it('shows the message before submitting and sends nothing (no save request, no rename)', async () => {
    for (const to of ['MCI-PS-9999997-OMM-REV0', 'MCI\u2013PS-9999997\u2013E2E\u2013TEST\u2013OMM\u2013REV0.1']) {
      expect(await tryNumber('PCN-12', to)).toBe(PCN_SOURCE_MESSAGE);
    }
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(saveRequests).toHaveLength(0);
  });

  it('still lets a PCN manual move to another PCN number', async () => {
    expect(await tryNumber('PCN-12', 'PCN-77')).toBe('');
    expect(fetchSpy).toHaveBeenCalledWith('/api/drafts/rename', expect.objectContaining({ method: 'POST' }));
    expect(JSON.parse(String((fetchSpy.mock.calls[0] as unknown[])[1] && ((fetchSpy.mock.calls[0] as unknown[])[1] as RequestInit).body))).toMatchObject({ from: 'PCN-12', to: 'PCN-77' });
  });
});
