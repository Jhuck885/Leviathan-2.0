// @vitest-environment jsdom
// Opening a book and leaving it, with no edits, writes nothing: no drafts POST, no local draft.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';

const nav = vi.hoisted(() => ({ close: vi.fn() }));
vi.mock('@/lib/om-open-session', () => ({ closeOmSession: nav.close, openOmSession: vi.fn() }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/om-builder',
  useSearchParams: () => new URLSearchParams(window.location.search),
}));

import { OmBuilder } from '@/components/OmBuilder';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Book = { name: string; doc: string; ctx: Record<string, unknown> };

const BOOKS: Book[] = [
  { name: 'PS', doc: 'MCI-PS-9999997-NOWC-OMM-REV0', ctx: { projectType: 'PS', psTemplateId: 'ps-go-by', docType: 'OMM' } },
  { name: 'TRT', doc: 'MCI-TRT-9999997-NOWC-OMM-REV0', ctx: { projectType: 'TRT', wetTemplateId: 'plh-goby', docType: 'OMM' } },
  { name: 'CP', doc: 'MCI-CP-9999997-NOWC-OMM-REV0', ctx: { projectType: 'CP', psTemplateId: 'cp-vms-omm', docType: 'OMM' } },
  { name: 'ENG', doc: 'MCI-ENG-9999997-NOWC-OMM-REV0', ctx: { projectType: 'ENG', docType: 'OMM', blankDocument: true, psTemplateId: 'blank' } },
  { name: 'FB', doc: 'MCI-FB-9999997-NOWC-OMM-REV0', ctx: { projectType: 'FB', docType: 'OMM' } },
  { name: 'MNT', doc: 'MCI-TRT-9999997-NOWC-MNT-REV0', ctx: { projectType: 'TRT', wetTemplateId: 'mmf-filter-maint', docType: 'MNT' } },
];

let posts: string[] = [];
let root: Root | null = null;
let host: HTMLDivElement | null = null;

const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input);
  const method = (init?.method || 'GET').toUpperCase();
  if (method !== 'GET') posts.push(method + ' ' + url);
  const doc = decodeURIComponent(url.split('/api/drafts/')[1] || '');
  const book = BOOKS.find((b) => b.doc === doc);
  const draft = book
    ? {
        documentNumber: book.doc,
        fields: { s1: 'Stored body.' },
        customSections: {},
        mediaMap: {},
        cover: { projectTitle: 'Site' },
        revisionRows: [{ issue: 'IFR', revision: '0', description: 'Issue' }],
        sectionOverrides: { hidden: [], titles: {}, numbers: { s1: '1' }, landscape: [], removedAfter: {}, pages: {} },
        ctx: { documentNumber: book.doc, ...book.ctx },
        updatedAt: '2026-11-01T12:00:00.000Z',
        savedAt: '2026-11-01T12:00:00.000Z',
      }
    : null;
  return new Response(JSON.stringify(draft ? { draft } : {}), {
    status: draft ? 200 : 404,
    headers: { 'Content-Type': 'application/json' },
  });
});

async function open(doc: string) {
  window.history.replaceState({}, '', '/om-builder?doc=' + encodeURIComponent(doc));
  localStorage.setItem('mci_om_load_from_server', doc);
  localStorage.setItem('mci_om_context', JSON.stringify({ documentNumber: doc, num: doc, projectType: BOOKS.find((b) => b.doc === doc)?.ctx.projectType || '' }));
  const el = document.createElement('div');
  host = el;
  document.body.appendChild(el);
  await act(async () => {
    root = createRoot(el);
    root.render(createElement(OmBuilder));
  });
  const end = Date.now() + 20000;
  const fileReady = () => [...host!.querySelectorAll('button')].some((b) => (b.textContent || '').trim() === 'File');
  while (!fileReady()) {
    if (Date.now() > end) {
      throw new Error('builder did not open ' + doc + ' :: ' + (host.textContent || '').replace(/\s+/g, ' ').slice(0, 240) + ' fetches ' + fetchMock.mock.calls.length);
    }
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });
  }
}

async function pick(label: string) {
  const file = [...host!.querySelectorAll('button')].find((b) => (b.textContent || '').trim() === 'File');
  if (!file) throw new Error('no File menu');
  await act(async () => {
    file.click();
  });
  const item = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find((el) => {
    const name = el.querySelector('.flex-1')?.textContent || el.textContent || '';
    return name.trim() === label;
  });
  if (!item) throw new Error('no menu item ' + label);
  await act(async () => {
    item.click();
  });
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  localStorage.setItem('mci_carta_autosave', '1');
  posts = [];
  nav.close.mockClear();
  vi.stubGlobal('fetch', fetchMock);
  fetchMock.mockClear();
});

afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  host?.remove();
  host = null;
  vi.unstubAllGlobals();
  window.history.replaceState({}, '', '/');
});

describe('open then leave with no edits writes nothing', () => {
  it.each(BOOKS)('$name: Close and Save & close send no draft write', async (book) => {
    await open(book.doc);
    expect(posts, book.name).toEqual([]);
    expect(localStorage.getItem('mci_om_draft_' + book.doc), book.name).toBeNull();
    await act(async () => {
      window.dispatchEvent(new Event('pagehide'));
    });
    expect(posts, book.name).toEqual([]);
    expect(localStorage.getItem('mci_om_draft_' + book.doc), book.name).toBeNull();
    await pick('Close');
    expect(nav.close, book.name).toHaveBeenCalledTimes(1);
    expect(posts, book.name).toEqual([]);
    await pick('Save & close');
    expect(nav.close, book.name).toHaveBeenCalledTimes(2);
    expect(posts, book.name).toEqual([]);
    expect(localStorage.getItem('mci_om_draft_' + book.doc), book.name).toBeNull();
  }, 30000);
});
