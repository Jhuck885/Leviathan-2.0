import { describe, expect, it } from 'vitest';
import {
  linkValid,
  masterHasDirectEdits,
  masterLockLabel,
  preserveLinkCtx,
  resolveMasterLink,
  resolveWorkingLink,
  type BookRowLike,
} from '@/lib/om-master-link';
import { withoutManualStatus } from '@/lib/om-unnumbered';
import { bookRole } from '@/lib/om-book-role';

const W = 'UNNUMBERED-aaaaaaaaaaaaaaaaaaaa';
const M = 'UNNUMBERED-bbbbbbbbbbbbbbbbbbbb';
const W2 = 'UNNUMBERED-cccccccccccccccccccc';

function row(n: string, ctx: Record<string, unknown>, dates?: { createdAt?: string; updatedAt?: string }): BookRowLike {
  return {
    documentNumber: n,
    ctx,
    createdAt: dates?.createdAt || '2026-10-01T12:00:00.000Z',
    updatedAt: dates?.updatedAt || '2026-10-01T12:00:00.000Z',
  };
}

describe('om-master-link resolve', () => {
  it('linked when Working.workingOf matches Master and masterOf is absent or equals Working', () => {
    const working = row(W, { manualStatus: 'Working', workingOf: M });
    const master = row(M, { manualStatus: 'Master' });
    expect(linkValid(working, master)).toBe(true);
    expect(resolveWorkingLink(working, master)).toEqual({ kind: 'linked', masterKey: M, workingKey: W });
    const withBack = row(M, { manualStatus: 'Master', masterOf: W });
    expect(linkValid(working, withBack)).toBe(true);
  });

  it('unlinked when Master is missing or Working has no workingOf', () => {
    const working = row(W, { manualStatus: 'Working', workingOf: M });
    expect(resolveWorkingLink(working, null)).toEqual({ kind: 'unlinked', reason: 'master-missing' });
    expect(resolveWorkingLink(row(W, { manualStatus: 'Working' }), row(M, { manualStatus: 'Master' }))).toEqual({
      kind: 'unlinked',
      reason: 'no-link',
    });
  });

  it('duplicate when another Working claims the Master (masterOf wins)', () => {
    const a = row(W, { manualStatus: 'Working', workingOf: M }, { createdAt: '2026-10-01T10:00:00.000Z' });
    const b = row(W2, { manualStatus: 'Working', workingOf: M }, { createdAt: '2026-10-01T11:00:00.000Z' });
    const master = row(M, { manualStatus: 'Master', masterOf: W2 });
    expect(resolveWorkingLink(a, master, [a, b])).toEqual({
      kind: 'duplicate',
      masterKey: M,
      canonicalWorkingKey: W2,
    });
    expect(resolveWorkingLink(b, master, [a, b]).kind).toBe('linked');
  });

  it('duplicate falls back to oldest createdAt when masterOf is absent', () => {
    const older = row(W, { manualStatus: 'Working', workingOf: M }, { createdAt: '2026-10-01T09:00:00.000Z' });
    const newer = row(W2, { manualStatus: 'Working', workingOf: M }, { createdAt: '2026-10-01T12:00:00.000Z' });
    const master = row(M, { manualStatus: 'Master' });
    expect(resolveWorkingLink(newer, master, [older, newer])).toEqual({
      kind: 'duplicate',
      masterKey: M,
      canonicalWorkingKey: W,
    });
  });

  it('legacy Master and master-no-working', () => {
    const legacy = row(M, { manualStatus: 'Master' });
    expect(resolveMasterLink(legacy, null)).toEqual({ kind: 'legacy-master', masterKey: M });
    const published = row(M, { manualStatus: 'Master', publishedAt: '2026-10-27T12:00:00.000Z' });
    expect(resolveMasterLink(published, null)).toEqual({ kind: 'master-no-working', masterKey: M });
  });

  it('masterHasDirectEdits when updatedAt > publishedAt or publishedAt missing', () => {
    expect(
      masterHasDirectEdits(
        row(M, { manualStatus: 'Master', publishedAt: '2026-10-27T12:00:00.000Z' }, { updatedAt: '2026-10-27T13:00:00.000Z' })
      )
    ).toBe(true);
    expect(
      masterHasDirectEdits(
        row(M, { manualStatus: 'Master', publishedAt: '2026-10-27T12:00:00.000Z' }, { updatedAt: '2026-10-27T12:00:00.000Z' })
      )
    ).toBe(false);
    expect(masterHasDirectEdits(row(M, { manualStatus: 'Master' }))).toBe(true);
  });

  it('preserveLinkCtx keeps Working/Master link keys from stored', () => {
    const next = preserveLinkCtx(
      { manualStatus: 'Working', client: 'X' },
      { workingOf: M, masterOf: W, masterName: 'FloBoy', masterDivision: 'FB', publishedAt: '2026-10-27T12:00:00.000Z' }
    );
    expect(next.workingOf).toBe(M);
    expect(next.masterOf).toBe(W);
    expect(next.masterName).toBe('FloBoy');
    expect(next.masterDivision).toBe('FB');
    expect(next.publishedAt).toBe('2026-10-27T12:00:00.000Z');
  });

  it('withoutManualStatus strips link keys', () => {
    const out = withoutManualStatus({
      manualStatus: 'Master',
      workingOf: M,
      masterOf: W,
      masterName: 'FloBoy',
      masterDivision: 'FB',
      publishedAt: '2026-10-27T12:00:00.000Z',
      client: 'Keep',
    });
    expect(out).toEqual({ client: 'Keep' });
  });

  it('bookRole treats masterOf as Master even without the label', () => {
    expect(bookRole(M, { ctx: { masterOf: W } })).toBe('master');
    expect(bookRole(W, { ctx: { workingOf: M, manualStatus: 'Working' } })).toBe('working');
  });

  it('masterLockLabel is stable', () => {
    expect(masterLockLabel(M)).toBe(`lev2-master:${M}`);
  });
});
