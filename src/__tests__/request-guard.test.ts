import { afterEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { needsSignIn, refusedCrossOrigin } from '@/lib/request-guard';
import { isStateChangingMethod } from '@/lib/same-origin';
import middleware from '@/middleware';

const req = (url: string, method: string, origin?: string) =>
  new NextRequest(url, { method, headers: origin ? { origin } : {} });

afterEach(() => vi.unstubAllEnvs());

describe('state-changing API requests must come from the app', () => {
  it('only POST, PUT, PATCH and DELETE are checked', () => {
    for (const m of ['GET', 'HEAD', 'OPTIONS', 'get']) expect(isStateChangingMethod(m)).toBe(false);
    for (const m of ['POST', 'PUT', 'PATCH', 'DELETE', 'post']) expect(isStateChangingMethod(m)).toBe(true);
  });

  it('allows the origin the request was sent to', () => {
    expect(refusedCrossOrigin(req('https://app.example/api/drafts', 'POST', 'https://app.example'))).toBe(false);
    expect(refusedCrossOrigin(req('https://app.example/api/register/1', 'DELETE', 'https://app.example'))).toBe(false);
  });

  it('allows the configured app origins', () => {
    vi.stubEnv('APP_BASE_URL', 'https://www.mcidocs.xyz');
    expect(refusedCrossOrigin(req('https://internal.example/api/drafts', 'POST', 'https://www.mcidocs.xyz'))).toBe(false);
  });

  it('refuses another origin, a missing Origin, and an opaque one', () => {
    vi.stubEnv('APP_BASE_URL', 'https://www.mcidocs.xyz');
    const url = 'https://www.mcidocs.xyz/api/drafts';
    expect(refusedCrossOrigin(req(url, 'POST', 'https://other.example'))).toBe(true);
    expect(refusedCrossOrigin(req(url, 'POST'))).toBe(true);
    expect(refusedCrossOrigin(req(url, 'POST', 'null'))).toBe(true);
    expect(refusedCrossOrigin(req('https://www.mcidocs.xyz/api/auth/register', 'POST', 'https://other.example'))).toBe(true);
  });

  it('leaves reads and non-API paths alone', () => {
    expect(refusedCrossOrigin(req('https://app.example/api/drafts', 'GET', 'https://other.example'))).toBe(false);
    expect(refusedCrossOrigin(req('https://app.example/api/drafts', 'GET'))).toBe(false);
    expect(refusedCrossOrigin(req('https://app.example/login', 'POST', 'https://other.example'))).toBe(false);
  });

  it('middleware answers a refused request with 403 before sign-in', async () => {
    const res = await middleware(req('https://app.example/api/drafts', 'POST', 'https://other.example'), {} as never);
    expect(res?.status).toBe(403);
    expect(await res!.json()).toEqual({ error: 'Request refused.' });
  });

  it('middleware lets open pages through without sign-in', async () => {
    const res = await middleware(req('https://app.example/login', 'GET'), {} as never);
    expect(res?.headers.get('x-middleware-next')).toBe('1');
  });
});

describe('sign-in redirect covers the same paths as before', () => {
  it('open paths', () => {
    for (const p of ['/login', '/register', '/forgot-password', '/reset-password', '/verify-email', '/api/auth/register', '/api/health', '/api/pdf-blobs/sweep']) {
      expect(needsSignIn(p)).toBe(false);
    }
  });
  it('signed-in paths', () => {
    for (const p of ['/', '/dashboard', '/api/drafts', '/api/register', '/api/pdf-blobs/file', '/pdfjs/pdf.worker.min.mjs']) {
      expect(needsSignIn(p)).toBe(true);
    }
  });
});
