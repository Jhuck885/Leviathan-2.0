// @vitest-environment jsdom
// Amber "Select … before opening" under Register & Open must hide once a template OR Master is chosen.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock('next-auth/react', () => ({
  useSession: () => ({ data: { user: { email: 'writer@motorcontrols.com' } } }),
}));

import { DocumentNumberGenerator } from '@/components/DocumentNumberGenerator';
import { MASTER_OPTION_PREFIX } from '@/components/OmTemplateSelects';

let root: Root;
let host: HTMLDivElement;

const MASTER_PS = {
  masterNumber: 'UNNUMBERED-namedpsaaaaaaaaaaaaa',
  name: 'PR4 PS Master Hint',
  division: 'PS',
  publishedOn: '2026-10-27',
};
const MASTER_TRT = {
  masterNumber: 'UNNUMBERED-namedtrtaaaaaaaaaaaa',
  name: 'PR4 TRT Master Hint',
  division: 'TRT',
  publishedOn: '2026-10-27',
};

const json = (status: number, body: unknown) =>
  ({ ok: status < 300, status, json: async () => body }) as Response;

const button = (label: RegExp) =>
  [...host.querySelectorAll('button')].find((b) => label.test((b.textContent || '').trim())) as
    | HTMLButtonElement
    | undefined;

function type(placeholder: string, value: string) {
  const input = host.querySelector(`input[placeholder="${placeholder}"]`) as HTMLInputElement;
  Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value');
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

/** Prefer the Flowtronex / WET template select (not the OMM type select). */
function templateSelect() {
  return (
    [...host.querySelectorAll('select')].find((s) =>
      [...s.options].some(
        (o) =>
          o.value === 'ps-go-by' ||
          o.value.startsWith('wet-') ||
          o.value === 'ro-template' ||
          o.value.startsWith(MASTER_OPTION_PREFIX),
      ),
    ) || null
  );
}

function pickTemplate(value: string) {
  const select = templateSelect();
  if (!select) throw new Error('template select missing');
  Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!.call(select, value);
  select.dispatchEvent(new Event('change', { bubbles: true }));
}

function hint() {
  return host.querySelector('[data-testid="template-needed-hint"]');
}

async function fillToStep4(division: RegExp) {
  await act(async () => {
    button(division)!.click();
  });
  await act(async () => {
    type('e.g. 0000502', '9999901');
    type('e.g. Childress Hall GC', 'HINT CLIENT');
    type('e.g. Irrigation Pump Station', 'HINT SITE');
  });
  await act(async () => {
    button(/^O&M$/)!.click();
  });
  await act(async () => {
    const select = [...host.querySelectorAll('select')].find((s) =>
      [...s.options].some((o) => o.value === 'OMM'),
    )!;
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!.call(select, 'OMM');
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await act(async () => {
    button(/^REV0\.1$/)!.click();
  });
  // Let /api/masters land options on the template select
  await act(async () => {
    await new Promise((r) => setTimeout(r, 40));
  });
}

beforeEach(async () => {
  localStorage.clear();
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) => {
      const u = String(url);
      if (u.startsWith('/api/masters')) {
        return Promise.resolve(json(200, { masters: [MASTER_PS, MASTER_TRT] }));
      }
      if (u === '/api/register') return Promise.resolve(json(200, { entries: [] }));
      if (u.startsWith('/api/drafts/')) return Promise.resolve(json(404, {}));
      return Promise.resolve(json(200, { ok: true }));
    }),
  );
  vi.stubGlobal('alert', vi.fn());
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => {
    root.render(createElement(DocumentNumberGenerator));
  });
  await act(async () => {
    await Promise.resolve();
  });
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('template-needed hint under Register & Open', () => {
  it('hides the PS Go-By line once a Master is chosen', async () => {
    await fillToStep4(/^PS/);
    await act(async () => {
      pickTemplate('');
    });
    expect(hint()?.textContent).toMatch(/Select PS Go-By/);

    await act(async () => {
      pickTemplate(MASTER_OPTION_PREFIX + MASTER_PS.masterNumber);
    });
    expect(hint()).toBeNull();
    expect(host.textContent).toMatch(/Master · published 2026-10-27/);
  });

  it('hides the PS Go-By line once a template is chosen again', async () => {
    await fillToStep4(/^PS/);
    await act(async () => {
      pickTemplate('');
    });
    expect(hint()).not.toBeNull();
    await act(async () => {
      pickTemplate('ps-go-by');
    });
    expect(hint()).toBeNull();
  });

  it('hides the WET template line once a Master is chosen (TRT)', async () => {
    await fillToStep4(/^TRT/);
    await act(async () => {
      pickTemplate('');
    });
    expect(hint()?.textContent).toMatch(/WET System O&M Template/);
    await act(async () => {
      pickTemplate(MASTER_OPTION_PREFIX + MASTER_TRT.masterNumber);
    });
    expect(hint()).toBeNull();
    expect(host.textContent).toMatch(/Master · published 2026-10-27/);
  });
});
