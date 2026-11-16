import { describe, expect, it } from 'vitest';
import { DEFAULT_AFTER_SIGN_IN, safeCallbackPath } from '@/lib/safe-callback';

describe('return path after sign-in', () => {
  it('keeps plain app paths, with query and hash', () => {
    expect(safeCallbackPath('/dashboard')).toBe('/dashboard');
    expect(safeCallbackPath('/om-builder')).toBe('/om-builder');
    expect(safeCallbackPath('/om-builder?doc=9999997-A&tab=1')).toBe('/om-builder?doc=9999997-A&tab=1');
    expect(safeCallbackPath('/register#row-3')).toBe('/register#row-3');
    expect(safeCallbackPath('/')).toBe('/');
    expect(safeCallbackPath('/om-builder?next=%2Fdashboard')).toBe('/om-builder?next=%2Fdashboard');
    expect(safeCallbackPath('/a/../dashboard')).toBe('/dashboard');
    expect(safeCallbackPath('/./om-builder')).toBe('/om-builder');
  });

  it('uses /dashboard when the value is missing or empty', () => {
    expect(DEFAULT_AFTER_SIGN_IN).toBe('/dashboard');
    expect(safeCallbackPath(null)).toBe('/dashboard');
    expect(safeCallbackPath(undefined)).toBe('/dashboard');
    expect(safeCallbackPath('')).toBe('/dashboard');
    expect(safeCallbackPath('   ')).toBe('/dashboard');
  });

  it.each([
    'https://example.com/x',
    'http://example.com',
    'HTTPS://example.com',
    'javascript:void(0)',
    'JavaScript:void(0)',
    'data:text/html,hi',
    'mailto:a@example.com',
    'example.com/dashboard',
    'dashboard',
    '//example.com',
    '//example.com/dashboard',
    '///example.com',
    '/\\example.com',
    '\\\\example.com',
    '\\/example.com',
    '/path\\with\\backslash',
    '/%2Fexample.com',
    '/%2fexample.com',
    '/%5Cexample.com',
    '/%5cexample.com',
    '%2F%2Fexample.com',
    '/%252F%252Fexample.com',
    '/\t/example.com',
    '/\n/example.com',
    '/\r/example.com',
    '/%09/example.com',
    '/%00',
    '/%E0%A4%A',
    '/a/..//example.com',
    '/.//example.com',
    '/%2e%2e//example.com',
    '/%2E%2E//example.com',
    '/%2e//example.com',
    '/a/b/../..//example.com',
    '/././/example.com',
    '/../..//example.com',
    '/a/%2e%2e//example.com',
    '/.%2e//example.com',
  ])('falls back to /dashboard for %j', (value) => {
    expect(safeCallbackPath(value)).toBe('/dashboard');
  });
});
