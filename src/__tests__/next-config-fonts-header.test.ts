import { describe, expect, it } from 'vitest';
import { buildCustomRoute } from 'next/dist/lib/build-custom-route';
import nextConfig from '../../next.config';

describe('font cache header', () => {
  it('applies to files under /fonts/ only, not to bare /fonts', async () => {
    const rules = (await nextConfig.headers!()).filter((r) => r.headers.some((h) => h.key === 'Cache-Control'));
    expect(rules).toHaveLength(1);
    // The regex next build writes to routes-manifest.json for this header rule.
    const re = new RegExp(buildCustomRoute('header', rules[0]).regex, 'i');
    expect(re.test('/fonts/dejavu/DejaVuSans.ttf')).toBe(true);
    expect(re.test('/fonts/dejavu/LICENSE')).toBe(true);
    expect(re.test('/fonts')).toBe(false);
    expect(re.test('/fonts/')).toBe(false);
  });
});
