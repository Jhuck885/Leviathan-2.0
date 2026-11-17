// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { VERIFY_WRONG_PASSWORD_MESSAGE } from '@/lib/email-verification-shared';

vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }) }));
vi.mock('next-auth/react', () => ({ signIn: vi.fn() }));

import VerifyEmailPage from '@/app/verify-email/page';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const json = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }));
const settle = () => act(async () => { for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0)); });

describe('confirm-email page', () => {
  let host: HTMLDivElement;
  let root: Root;
  beforeEach(() => {
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    vi.unstubAllGlobals();
    window.history.replaceState(null, '', '/');
  });

  it('after a wrong password, shows the reset hint and puts focus back in the password field', async () => {
    window.history.replaceState(null, '', '/verify-email#token=t-9999997');
    vi.stubGlobal('fetch', vi.fn((url: string) =>
      url.endsWith('/check')
        ? json(200, { usable: true, email: 'sweep-9999997@motorcontrols.com' })
        : json(400, { error: VERIFY_WRONG_PASSWORD_MESSAGE, wrongPassword: true })
    ));
    await act(async () => root.render(createElement(VerifyEmailPage)));
    await settle();
    const input = host.querySelector<HTMLInputElement>('#verify-password')!;
    const button = host.querySelector<HTMLButtonElement>('button[type=submit]')!;
    await act(async () => {
      const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
      set.call(input, 'Wrong#9999997pw');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    button.focus();
    await act(async () => button.click());
    await settle();
    expect(host.textContent).toContain('Reset it below to finish setting up.');
    expect(document.activeElement).toBe(host.querySelector('#verify-password'));
  });

  it('the expired-link card underlines its inline Sign in link', async () => {
    window.history.replaceState(null, '', '/verify-email#token=t-expired');
    vi.stubGlobal('fetch', vi.fn(() => json(200, { usable: false })));
    await act(async () => root.render(createElement(VerifyEmailPage)));
    await settle();
    const link = [...host.querySelectorAll('a')].find((a) => a.textContent === 'Sign in')!;
    expect(link.getAttribute('href')).toBe('/login');
    expect(link.className.split(/\s+/)).toContain('underline');
  });
});
