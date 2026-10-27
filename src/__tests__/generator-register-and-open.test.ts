// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock('next-auth/react', () => ({ useSession: () => ({ data: { user: { email: 'writer@motorcontrols.com' } } }) }));

import { DocumentNumberGenerator } from '@/components/DocumentNumberGenerator';

let root: Root;
let host: HTMLDivElement;
let answerPost: (res: Response) => void;
let posts: Record<string, unknown>[];
let draftLookups: string[];

const launched = (n: string) => !!localStorage.getItem('mci_om_server_known_' + n);
const json = (status: number, body: unknown) => ({ ok: status < 300, status, json: async () => body }) as Response;

function button(label: RegExp): HTMLButtonElement | undefined {
  return [...host.querySelectorAll('button')].find((b) => label.test((b.textContent || '').trim())) as HTMLButtonElement | undefined;
}

function type(placeholder: string, value: string) {
  const input = host.querySelector(`input[placeholder="${placeholder}"]`) as HTMLInputElement;
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

async function fillTrtOmm() {
  await act(async () => {
    button(/^TRT/)!.click();
  });
  await act(async () => {
    type('e.g. 0000502', '9999997');
    type('e.g. Childress Hall GC', 'GATE CLIENT');
    type('e.g. Irrigation Pump Station', 'GATE SITE');
  });
  await act(async () => {
    button(/^O&M$/)!.click();
  });
  await act(async () => {
    const select = [...host.querySelectorAll('select')].find((s) => [...s.options].some((o) => o.value === 'OMM'))!;
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!.call(select, 'OMM');
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await act(async () => {
    button(/^REV0\.1$/)!.click();
  });
}

beforeEach(async () => {
  localStorage.clear();
  posts = [];
  draftLookups = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) => {
      const u = String(url);
      // Register & Open stores the Current row and the book in one request.
      if (u === '/api/drafts/open-new' && init?.method === 'POST') {
        posts.push(JSON.parse(String(init.body)));
        return new Promise<Response>((r) => {
          answerPost = r;
        });
      }
      if (u === '/api/register') return Promise.resolve(json(200, { entries: [] }));
      if (u.startsWith('/api/drafts/')) {
        draftLookups.push(u);
        return Promise.resolve(json(404, {}));
      }
      return Promise.resolve(json(200, { ok: true }));
    })
  );
  vi.stubGlobal('alert', vi.fn());
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => {
    root.render(createElement(DocumentNumberGenerator));
  });
  await fillTrtOmm();
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Generator Register & Open', () => {
  it('is the one button for an O&M number (no separate Add to Register)', () => {
    expect(button(/^Register & Open$/)).toBeDefined();
    expect(button(/Add to Register/)).toBeUndefined();
  });

  it('stays disabled and busy until the row and book are stored, and does not open before it', async () => {
    await act(async () => {
      button(/^Register & Open$/)!.click();
    });
    await vi.waitFor(() => expect(posts).toHaveLength(1));
    const busy = button(/^Opening\u2026$/)!;
    expect(busy.disabled).toBe(true);
    expect(busy.getAttribute('aria-busy')).toBe('true');
    expect(launched(String(posts[0].documentNumber))).toBe(false);
  });

  it('opens once the row and book for this number are stored', async () => {
    await act(async () => {
      button(/^Register & Open$/)!.click();
    });
    await vi.waitFor(() => expect(posts).toHaveLength(1));
    const n = String(posts[0].documentNumber);
    expect(draftLookups).toEqual(['/api/drafts/' + encodeURIComponent(n)]);
    await act(async () => {
      answerPost(json(200, { ok: true, documentNumber: n, register: { id: 'r1', documentNumber: n, status: 'Current' } }));
    });
    await vi.waitFor(() => expect(launched(n)).toBe(true));
  });

  it('does not open when the register refuses (409), shows why, and re-enables the button', async () => {
    await act(async () => {
      button(/^Register & Open$/)!.click();
    });
    await vi.waitFor(() => expect(posts).toHaveLength(1));
    await act(async () => {
      answerPost(json(409, { error: 'X is already Current in the register. Open it from its register row, or use Revise to issue a new revision.' }));
    });
    await vi.waitFor(() => expect(button(/^Register & Open$/)?.disabled).toBe(false));
    expect(host.querySelector('[role="alert"]')?.textContent).toMatch(/use Revise/);
    expect(launched(String(posts[0].documentNumber))).toBe(false);
  });

  it('does not open when the response does not confirm the book was stored', async () => {
    await act(async () => {
      button(/^Register & Open$/)!.click();
    });
    await vi.waitFor(() => expect(posts).toHaveLength(1));
    await act(async () => {
      answerPost(json(200, {}));
    });
    await vi.waitFor(() => expect(button(/^Register & Open$/)?.disabled).toBe(false));
    expect(launched(String(posts[0].documentNumber))).toBe(false);
  });
});
