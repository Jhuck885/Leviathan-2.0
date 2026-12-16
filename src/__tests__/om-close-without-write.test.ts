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
vi.mock('@/components/AppNav', async () => {
  const { createElement: h } = await import('react');
  return { AppNav: () => h('header', null, h('a', { href: '/dashboard' }, 'Dashboard')) };
});

import { OmBuilder } from '@/components/OmBuilder';
import OmBuilderClient from '@/app/om-builder/OmBuilderClient';
import { OM_AUTOSAVE_EVENT } from '@/lib/om-builder-autosave';
import { BLANK_UNSAVED_PREFIX } from '@/lib/om-local-book-cache';
import { owedServerSaveKey } from '@/lib/om-save-command';
import { blankBookPayload } from '@/lib/om-start-blank';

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
let draftPatch: Record<string, unknown> = {};
let postStatus = 200;

const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input);
  const method = (init?.method || 'GET').toUpperCase();
  if (method === 'POST' && url === '/api/drafts') {
    posts.push('POST /api/drafts');
    const ok = postStatus === 200;
    return new Response(JSON.stringify(ok ? { ok: true, source: 'db', savedAt: '2026-12-07T00:00:00.000Z', updatedAt: '2026-12-07T00:00:00.000Z' } : { ok: false, error: 'busy' }), {
      status: postStatus,
      headers: { 'Content-Type': 'application/json' },
    });
  }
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
        ...draftPatch,
        updatedAt: '2026-11-01T12:00:00.000Z',
        savedAt: '2026-11-01T12:00:00.000Z',
      }
    : null;
  return new Response(JSON.stringify(draft ? { draft } : {}), {
    status: draft ? 200 : 404,
    headers: { 'Content-Type': 'application/json' },
  });
});

async function open(doc: string, client = false) {
  window.history.replaceState({}, '', '/om-builder?doc=' + encodeURIComponent(doc));
  localStorage.setItem('mci_om_load_from_server', doc);
  if (!localStorage.getItem('mci_om_context')) {
    localStorage.setItem('mci_om_context', JSON.stringify({ documentNumber: doc, num: doc, projectType: BOOKS.find((b) => b.doc === doc)?.ctx.projectType || '' }));
  }
  const el = document.createElement('div');
  host = el;
  document.body.appendChild(el);
  await act(async () => {
    root = createRoot(el);
    root.render(createElement(client ? OmBuilderClient : OmBuilder));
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

function buttonsNamed(text: string, mode: 'exact' | 'includes') {
  return [...document.querySelectorAll('button')].filter((b) => {
    const label = (b.textContent || '').trim();
    return mode === 'exact' ? label === text : label.includes(text);
  }) as HTMLButtonElement[];
}

async function clickNamed(text: string, mode: 'exact' | 'includes' = 'exact') {
  const button = buttonsNamed(text, mode)[0];
  if (!button) {
    throw new Error(
      'no button ' + text + ' :: ' + [...document.querySelectorAll('button')].map((b) => (b.textContent || '').trim()).filter((t) => /page|section|remove|add/i.test(t)).slice(0, 16).join(' | ')
    );
  }
  await act(async () => {
    button.click();
  });
  await act(async () => {
    await new Promise((r) => setTimeout(r, 30));
  });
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

let releaseClicks: (() => void) | null = null;

// A header link the guard does not cancel is followed by jsdom on a timer. That timer still
// runs after this file, and a leaked fake clock makes the open wait hang. Both show up only
// when this file runs beside the rest of the suite.
function holdClicks() {
  const onClick = (e: Event) => {
    const el = e.target instanceof Element ? e.target : null;
    if (el?.closest('a')) e.preventDefault();
  };
  document.addEventListener('click', onClick, true);
  return () => document.removeEventListener('click', onClick, true);
}

function resetPage() {
  vi.useRealTimers();
  document.body.replaceChildren();
  delete document.documentElement.dataset.omBookRole;
  localStorage.clear();
  sessionStorage.clear();
  window.history.replaceState({}, '', '/');
}

beforeEach(() => {
  resetPage();
  vi.unstubAllGlobals();
  releaseClicks?.();
  releaseClicks = holdClicks();
  localStorage.setItem('mci_carta_autosave', '1');
  posts = [];
  draftPatch = {};
  postStatus = 200;
  nav.close.mockClear();
  fetchMock.mockClear();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(async () => {
  await act(async () => {
    root?.unmount();
  });
  root = null;
  host = null;
  releaseClicks?.();
  releaseClicks = null;
  vi.unstubAllGlobals();
  resetPage();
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

const PS = BOOKS[0].doc;

async function waitForPost() {
  const end = Date.now() + 8000;
  while (!posts.includes('POST /api/drafts')) {
    if (Date.now() > end) throw new Error('no draft POST');
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
  }
}

describe('button edits are not dropped on close', () => {
  it('delete a page by button then Save & close posts', async () => {
    draftPatch = {
      customSections: {
        0: [{ id: 'pg-test', level: 1, title: 'Extra page', sectionNum: '0', page: true, insertAfter: 'front' }],
      },
    };
    await open(PS);
    expect(posts).toEqual([]);
    await clickNamed('Remove page');
    await pick('Save & close');
    await waitForPost();
    expect(nav.close).toHaveBeenCalled();
  }, 30000);

  it('add a page by button then Close asks before discarding', async () => {
    await open(PS, true);
    await clickNamed('+ Add Section', 'includes');
    await clickNamed('Page');
    await clickNamed('Add page');
    await pick('Close');
    expect(nav.close).not.toHaveBeenCalled();
    expect(document.querySelector('#leave-save-title')?.textContent).toBe('Save your progress?');
  }, 30000);

  it('remove an image by button then Save & close posts', async () => {
    draftPatch = {
      mediaMap: {
        s1: {
          images: [{ id: 'img1', dataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', caption: 'Pump' }],
          tables: [],
          alerts: [],
          pdfs: [],
          hmiPlates: [],
        },
      },
    };
    await open(PS);
    expect(posts).toEqual([]);
    const img = document.querySelector('img[alt="Pump"]');
    if (!img) throw new Error('stored image did not render');
    let node: HTMLElement | null = img.parentElement;
    let remove: HTMLButtonElement | undefined;
    while (node && !remove) {
      const found = [...node.querySelectorAll('button')].filter((b) => (b.textContent || '').trim() === 'Remove');
      if (found.length >= 1) remove = found[0] as HTMLButtonElement;
      node = node.parentElement;
    }
    if (!remove) throw new Error('no Remove on the stored image');
    await act(async () => {
      remove.click();
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });
    await pick('Save & close');
    await waitForPost();
  }, 30000);
});

async function clickHeader() {
  const link = document.querySelector('header a[href="/dashboard"]') as HTMLAnchorElement | null;
  if (!link) throw new Error('no header link');
  await act(async () => {
    link.click();
  });
}

describe('leaving the page uses the loaded fingerprint', () => {
  it('deleting a page by button then a header link asks, and beforeunload asks', async () => {
    draftPatch = {
      customSections: {
        0: [{ id: 'pg-test', level: 1, title: 'Extra page', sectionNum: '0', page: true, insertAfter: 'front' }],
      },
    };
    await open(PS, true);
    await clickNamed('Remove page');
    const leaving = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(leaving);
    expect(leaving.defaultPrevented).toBe(true);
    await clickHeader();
    expect(document.querySelector('#leave-save-title')?.textContent).toBe('Save your progress?');
    expect(posts).toEqual([]);
  }, 30000);

  it('an unedited book does not ask on a header link or beforeunload', async () => {
    await open(PS, true);
    const leaving = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(leaving);
    expect(leaving.defaultPrevented).toBe(false);
    await clickHeader();
    expect(document.querySelector('#leave-save-title')).toBeNull();
    expect(posts).toEqual([]);
  }, 30000);

  it('turning AutoSave on saves a button edit and does not save an unedited book', async () => {
    draftPatch = {
      customSections: {
        0: [{ id: 'pg-test', level: 1, title: 'Extra page', sectionNum: '0', page: true, insertAfter: 'front' }],
      },
    };
    await open(PS);
    await act(async () => {
      window.dispatchEvent(new Event(OM_AUTOSAVE_EVENT));
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(posts).toEqual([]);
    await clickNamed('Remove page');
    await act(async () => {
      window.dispatchEvent(new Event(OM_AUTOSAVE_EVENT));
    });
    await waitForPost();
  }, 30000);

  it('adding a text box by button makes Close ask', async () => {
    await open(PS, true);
    await clickNamed('+ Add Section', 'includes');
    await clickNamed('Text box');
    await clickNamed('Add text box');
    await pick('Close');
    expect(nav.close).not.toHaveBeenCalled();
    expect(document.querySelector('#leave-save-title')?.textContent).toBe('Save your progress?');
  }, 30000);

  it('renaming a section makes Close ask', async () => {
    await open(PS, true);
    const menu = document.querySelector('button[aria-label^="More actions for section"]') as HTMLButtonElement | null;
    if (!menu) throw new Error('no section menu');
    await act(async () => {
      menu.click();
    });
    await clickNamed('Rename');
    const title = document.querySelector('input[aria-label^="New title for section"]') as HTMLInputElement | null;
    if (!title) throw new Error('no rename field');
    await act(async () => {
      const set = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
      set?.call(title, 'Renamed section');
      title.dispatchEvent(new Event('input', { bubbles: true }));
      title.blur();
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });
    await pick('Close');
    expect(nav.close).not.toHaveBeenCalled();
    expect(document.querySelector('#leave-save-title')?.textContent).toBe('Save your progress?');
  }, 30000);

  it('reordering a section makes Close ask', async () => {
    draftPatch = {
      customSections: {
        1: [
          { id: 'c-alpha', level: 2, title: 'Alpha', sectionNum: '1.1', insertAfter: '1' },
          { id: 'c-beta', level: 2, title: 'Beta', sectionNum: '1.2', insertAfter: '1.1' },
        ],
      },
    };
    await open(PS, true);
    const down = [...document.querySelectorAll('[data-om-section="c-alpha"] button')].find(
      (b) => b.getAttribute('aria-label') === 'Move down' && !(b as HTMLButtonElement).disabled
    ) as HTMLButtonElement | undefined;
    if (!down) throw new Error('no Move down');
    await act(async () => {
      down.click();
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });
    await pick('Close');
    expect(nav.close).not.toHaveBeenCalled();
    expect(document.querySelector('#leave-save-title')?.textContent).toBe('Save your progress?');
  }, 30000);

  it('a blank book not saved yet asks on a header link, beforeunload, and Close', async () => {
    const ctx = { documentNumber: PS, num: PS, projectType: 'PS', docType: 'OMM', psTemplateId: 'blank', blankDocument: true };
    const draft = blankBookPayload(PS, ctx);
    draft.savedAt = '2026-12-01T00:00:00.000Z';
    localStorage.setItem('mci_om_draft_' + PS, JSON.stringify(draft));
    localStorage.setItem(BLANK_UNSAVED_PREFIX + PS, '1');
    localStorage.setItem('mci_om_context', JSON.stringify(ctx));
    await open(PS, true);
    expect(document.querySelector('[data-testid="om-unsaved-strip"]')).not.toBeNull();
    const leaving = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(leaving);
    expect(leaving.defaultPrevented).toBe(true);
    await clickHeader();
    expect(document.querySelector('#leave-save-title')?.textContent).toBe('Save your progress?');
    expect(nav.close).not.toHaveBeenCalled();
    expect(posts).toEqual([]);
    await pick('Close');
    expect(nav.close).not.toHaveBeenCalled();
    expect(document.querySelector('#leave-save-title')?.textContent).toBe('Save your progress?');
  }, 30000);

  it('a save still owed to the server asks on a header link and Close', async () => {
    postStatus = 500;
    localStorage.setItem(owedServerSaveKey(PS), '1');
    await open(PS, true);
    const end = Date.now() + 8000;
    while (!posts.includes('POST /api/drafts')) {
      if (Date.now() > end) throw new Error('owed save did not run');
      await act(async () => {
        await new Promise((r) => setTimeout(r, 30));
      });
    }
    expect(document.querySelector('[data-testid="om-unsaved-strip"]')).not.toBeNull();
    await clickHeader();
    expect(document.querySelector('#leave-save-title')?.textContent).toBe('Save your progress?');
    expect(nav.close).not.toHaveBeenCalled();
    await pick('Close');
    expect(nav.close).not.toHaveBeenCalled();
    expect(document.querySelector('#leave-save-title')?.textContent).toBe('Save your progress?');
  }, 30000);

  it('Ctrl+S after a button edit clears the leave prompt', async () => {
    draftPatch = {
      customSections: {
        0: [{ id: 'pg-test', level: 1, title: 'Extra page', sectionNum: '0', page: true, insertAfter: 'front' }],
      },
    };
    await open(PS, true);
    await clickNamed('Remove page');
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true }));
    });
    await waitForPost();
    const end = Date.now() + 8000;
    while (document.querySelector('[data-testid="om-unsaved-strip"]') || document.querySelector('#leave-save-title')) {
      if (Date.now() > end) break;
      await act(async () => {
        await new Promise((r) => setTimeout(r, 30));
      });
    }
    const leaving = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(leaving);
    expect(leaving.defaultPrevented).toBe(false);
    await clickHeader();
    expect(document.querySelector('#leave-save-title')).toBeNull();
    expect(nav.close).not.toHaveBeenCalled();
  }, 30000);
});
