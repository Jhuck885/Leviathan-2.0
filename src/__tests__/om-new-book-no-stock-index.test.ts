import { describe, it, expect } from 'vitest';
import { initialOmMedia } from '@/lib/om-defaults';
import { normalizeContext } from '@/lib/om-builder-model';

const noIds = (m: unknown) => JSON.stringify(m).replace(/"tbl_[^"]+"/g, '"id"');
const tocCount = (m: Record<string, { tables?: { variant?: string }[] }>) =>
  Object.values(m).reduce((n, s) => n + (s.tables || []).filter((t) => t.variant === 'toc').length, 0);

describe('new books start with no stock Attachment Index (VERT 2026-11-04)', () => {
  for (const [type, wet] of [['FB', null], ['TRT', null], ['HSG', null], ['CP', null]] as const) {
    it(`${type}: existing books keep stock Index; new-book marker gives none`, () => {
      const existing = initialOmMedia(type, {}, false, null, wet, 'OMM', '9999997');
      const fresh = initialOmMedia(type, {}, false, null, wet, 'OMM', '9999997', { stockAttachIndex: false });
      expect(tocCount(fresh)).toBe(0);
      expect(noIds(initialOmMedia(type, {}, false, null, wet, 'OMM', '9999997', { stockAttachIndex: true }))).toBe(noIds(existing));
    });
  }
  it('FB existing book still gets its stock Index', () => {
    expect(tocCount(initialOmMedia('FB', {}, false, null, null, 'OMM', '9999997'))).toBeGreaterThan(0);
  });
  it('marker survives normalizeContext; absent stays absent', () => {
    expect(normalizeContext({ documentNumber: '9999997', projectType: 'FB', noStockAttachIndex: true })?.noStockAttachIndex).toBe(true);
    expect('noStockAttachIndex' in (normalizeContext({ documentNumber: '9999997', projectType: 'FB' }) || {})).toBe(false);
  });
});
