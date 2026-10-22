// @vitest-environment jsdom
// r7: the renamed button ("Download official snapshot" -> "Export working copy (.json)") on its two
// surfaces, the bottom bar of the open builder and "Manual not found", downloads the same file name
// and the same bytes as main 5079abf's downloadOfficialSnapshot (the golden in fixtures/). The buttons
// are found by the new label, so a surface that kept the old label or lost the button fails here.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import {
  downloadOfficialSnapshot,
  EXPORT_WORKING_COPY_LABEL,
  OM_SNAPSHOT_EVENT,
  type LiveCartaDraft,
} from '@/lib/om-official-snapshot';
import { captureDownloads, GOLDEN_DRAFT, GOLDEN_NAME, GOLDEN_SHA256, sha256 } from './fixtures/export-working-copy';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {} }) }));
vi.mock('next/link', async () => {
  const { createElement: h } = await import('react');
  return { default: ({ href, children, ...p }: { href: string; children?: unknown }) => h('a', { href, ...p }, children as never) };
});

import { OmBuilderToolsSlot } from '@/components/OmBuilderToolsSlot';
import { OmMissingManual } from '@/components/OmMissingManual';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-10-21T17:00:00.000Z'));
});
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = '';
  localStorage.clear();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

async function mount(el: ReactElement) {
  const host = document.createElement('div');
  document.body.appendChild(host);
  await act(async () => {
    root = createRoot(host);
    root.render(el);
  });
  return host;
}
const exportButton = (host: HTMLElement) =>
  Array.from(host.querySelectorAll('button')).filter((b) => b.textContent === EXPORT_WORKING_COPY_LABEL);
/** The builder's File menu item (in the menu, which renders after the File button is clicked). */
async function exportMenuItem(host: HTMLElement) {
  const file = host.querySelector<HTMLButtonElement>('button[aria-haspopup="menu"]')!;
  await act(async () => file.click());
  return Array.from(document.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')).filter((b) => b.textContent === EXPORT_WORKING_COPY_LABEL);
}

/** This browser's copy of the golden manual, stored the way the builder keeps it. */
function storeGoldenCopy() {
  const d = GOLDEN_DRAFT;
  localStorage.setItem('mci_om_context', JSON.stringify({ documentNumber: d.documentNumber, projectType: d.projectType, docType: d.docType }));
  localStorage.setItem(
    'mci_om_draft_' + d.documentNumber,
    JSON.stringify({ fields: d.fields, customSections: d.customSections, sectionOverrides: d.sectionOverrides, cover: d.cover, revisionRows: d.revisionRows, mediaMap: d.mediaMap })
  );
}

describe('Export working copy (.json) on both surfaces: same file name and bytes as main', () => {
  it('File menu of the open builder: one item with the new label, golden file', async () => {
    const files = captureDownloads();
    const answer = (e: Event) => {
      (e as CustomEvent<{ draft?: LiveCartaDraft | null }>).detail.draft = GOLDEN_DRAFT;
    };
    window.addEventListener(OM_SNAPSHOT_EVENT, answer);
    try {
      const host = await mount(
        createElement(OmBuilderToolsSlot, {
          fixed: [],
          fields: GOLDEN_DRAFT.fields,
          customSections: {},
          sectionOverrides: {} as never,
          sectionGroups: [],
          extraMajors: [],
          documentNumber: GOLDEN_DRAFT.documentNumber,
          setOpenMajors: () => {},
          setOpenSubs: () => {},
        })
      );
      expect(document.body.textContent).not.toContain('Download official snapshot');
      const btns = await exportMenuItem(host);
      expect(btns).toHaveLength(1);
      await act(async () => {
        btns[0].click();
      });
      expect(files.map((f) => f.name)).toEqual([GOLDEN_NAME]);
      expect(await sha256(files[0].blob)).toBe(GOLDEN_SHA256);
    } finally {
      window.removeEventListener(OM_SNAPSHOT_EVENT, answer);
    }
  });

  it('"Manual not found" at boot: exports this browser\'s copy with the golden name and bytes', async () => {
    storeGoldenCopy();
    const files = captureDownloads();
    const host = await mount(createElement(OmMissingManual, { documentNumber: GOLDEN_DRAFT.documentNumber, live: null }));
    expect(host.textContent).not.toContain('Download official snapshot');
    const btns = exportButton(host);
    expect(btns).toHaveLength(1);
    await act(async () => {
      btns[0].click();
    });
    expect(files.map((f) => f.name)).toEqual([GOLDEN_NAME]);
    expect(await sha256(files[0].blob)).toBe(GOLDEN_SHA256);
  });

  it("main's own path for that copy (downloadOfficialSnapshot reading this browser's copy) gives the same golden", async () => {
    storeGoldenCopy();
    const files = captureDownloads();
    await downloadOfficialSnapshot();
    expect(files.map((f) => f.name)).toEqual([GOLDEN_NAME]);
    expect(await sha256(files[0].blob)).toBe(GOLDEN_SHA256);
  });
});
