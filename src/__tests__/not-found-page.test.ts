// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

vi.mock('@/components/AppNav', () => ({ AppNav: () => createElement('header', { 'data-testid': 'app-nav' }) }));

describe('not-found page', () => {
  it('shows the app nav, a heading and a way back to the Dashboard', async () => {
    const { default: NotFound } = await import('@/app/not-found');
    const html = renderToStaticMarkup(createElement(NotFound));
    expect(html).toContain('data-testid="app-nav"');
    expect(html).toContain('<h1');
    expect(html).toContain('Page not found');
    expect(html).toMatch(/href="\/dashboard"[^>]*>Go to Dashboard/);
  });
});
