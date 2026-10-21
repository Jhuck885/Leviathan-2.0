// @vitest-environment jsdom
// "Download official snapshot" is renamed "Export working copy (.json)" (VERT 2026-10-21). The file's
// name and bytes must not change: this golden was produced by main 5079abf's downloadOfficialSnapshot
// and its bottom-bar button, and the same file passes on main and on this branch. It finds the
// button by role only, so it runs unchanged against either label.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { downloadOfficialSnapshot, OM_SNAPSHOT_EVENT, type LiveCartaDraft } from '@/lib/om-official-snapshot';
import { OmDownloadSnapshotButton } from '@/components/OmDownloadSnapshotButton';
import { captureDownloads, GOLDEN_DRAFT, GOLDEN_NAME, GOLDEN_SHA256, sha256 } from './fixtures/export-working-copy';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-10-21T17:00:00.000Z'));
});
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = '';
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('Export working copy (.json): same file name and bytes as main', () => {
  it('downloadOfficialSnapshot writes the golden file', async () => {
    const files = captureDownloads();
    await downloadOfficialSnapshot(GOLDEN_DRAFT);
    expect(files.map((f) => f.name)).toEqual([GOLDEN_NAME]);
    expect(await sha256(files[0].blob)).toBe(GOLDEN_SHA256);
    expect(files[0].blob.type).toBe('application/json');
  });

  it('the bottom-bar button downloads the same bytes from the open builder', async () => {
    const files = captureDownloads();
    const answer = (e: Event) => {
      (e as CustomEvent<{ draft?: LiveCartaDraft | null }>).detail.draft = GOLDEN_DRAFT;
    };
    window.addEventListener(OM_SNAPSHOT_EVENT, answer);
    try {
      const host = document.createElement('div');
      document.body.appendChild(host);
      await act(async () => {
        root = createRoot(host);
        root.render(createElement(OmDownloadSnapshotButton));
      });
      await act(async () => {
        host.querySelector('button')!.click();
      });
      expect(files.map((f) => f.name)).toEqual([GOLDEN_NAME]);
      expect(await sha256(files[0].blob)).toBe(GOLDEN_SHA256);
    } finally {
      window.removeEventListener(OM_SNAPSHOT_EVENT, answer);
    }
  });
});
