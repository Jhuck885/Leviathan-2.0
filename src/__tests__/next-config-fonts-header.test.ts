import { describe, expect, it } from 'vitest';
import { buildCustomRoute } from 'next/dist/lib/build-custom-route';
import nextConfig from '../../next.config';

describe('font cache header', () => {
  it('applies to files under /fonts/ only, not to bare /fonts', async () => {
    const rules = (await nextConfig.headers!()).filter(
      (r) => r.source.startsWith('/fonts') && r.headers.some((h) => h.key === 'Cache-Control')
    );
    expect(rules).toHaveLength(1);
    // The regex next build writes to routes-manifest.json for this header rule.
    const re = new RegExp(buildCustomRoute('header', rules[0]).regex, 'i');
    expect(re.test('/fonts/dejavu/DejaVuSans.ttf')).toBe(true);
    expect(re.test('/fonts/dejavu/LICENSE')).toBe(true);
    expect(re.test('/fonts')).toBe(false);
    expect(re.test('/fonts/')).toBe(false);
  });
});

describe('reset-password headers', () => {
  it('the reset page and its API send no referrer and are never cached', async () => {
    const rules = await nextConfig.headers!();
    for (const path of ['/reset-password', '/api/auth/reset-password', '/api/auth/reset-password/check']) {
      const hit = rules.filter((r) => new RegExp(buildCustomRoute('header', r).regex, 'i').test(path));
      const headers = Object.fromEntries(hit.flatMap((r) => r.headers.map((h) => [h.key, h.value])));
      expect(headers['Referrer-Policy']).toBe('no-referrer');
      expect(headers['Cache-Control']).toBe('no-store');
    }
  });
});
