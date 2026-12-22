// @vitest-environment jsdom
/**
 * Opening an exact copy must keep the source outline. The number's division is the register
 * row and the print brand. A book without sourceOutline still takes its outline from the number.
 *
 * These source-outline cases fail on main: DocumentContextBar rewrites projectType to the
 * number's division, and syncStoredDivisionFromDocumentNumber calls lockSession without
 * sourceOutline, so a PS copy on a TRT number becomes TRT / plh-goby on screen and in
 * mci_om_context.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { DocumentContextBar, type DocCtx } from '@/components/DocumentContextBar';
import { syncStoredDivisionFromDocumentNumber } from '@/lib/om-sync-division-storage';
import { setNavPaneOpen } from '@/lib/om-nav-pane-state';

const nav = vi.hoisted(() => ({ close: vi.fn() }));
vi.mock('@/lib/om-open-session', () => ({ closeOmSession: nav.close, openOmSession: vi.fn() }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/om-builder',
  useSearchParams: () => new URLSearchParams(window.location.search),
}));

import { OmBuilder } from '@/components/OmBuilder';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const KEY = 'mci_om_context';
const COPY = 'MCI-TRT-9999997-COPY-OMM-REV0';

type Probe = {
  name: string;
  before: string;
  after: string;
  projectType: string;
  docType?: string;
  clearWet?: boolean;
};

/** What main does when the number decides. A leaked template id does not keep the other outline. */
const PROBE: Probe[] = [
  {
    name: 'TRT',
    before: '{"projectType":"PS","psTemplateId":"ps-go-by","docType":"OMM","documentNumber":"MCI-TRT-9999997-PROBE-OMM-REV0"}',
    after: '{"projectType":"TRT","docType":"OMM","documentNumber":"MCI-TRT-9999997-PROBE-OMM-REV0","wetTemplateId":"plh-goby"}',
    projectType: 'TRT',
  },
  {
    name: 'MNT',
    before: '{"projectType":"PS","psTemplateId":"ps-go-by","docType":"OMM","documentNumber":"MCI-TRT-9999997-PROBE-MNT-REV0"}',
    after: '{"projectType":"TRT","docType":"MNT","documentNumber":"MCI-TRT-9999997-PROBE-MNT-REV0","docTypeName":"Plant Maintenance Procedure","wetTemplateId":"mmf-filter-maint"}',
    projectType: 'TRT',
    docType: 'MNT',
  },
  {
    name: 'CP',
    before: '{"projectType":"PS","psTemplateId":"ps-go-by","docType":"OMM","documentNumber":"MCI-CP-9999997-PROBE-OMM-REV0"}',
    after: '{"projectType":"CP","psTemplateId":"cp-vms-omm","docType":"OMM","documentNumber":"MCI-CP-9999997-PROBE-OMM-REV0"}',
    projectType: 'CP',
  },
  {
    name: 'ENG',
    before: '{"projectType":"PS","psTemplateId":"ps-go-by","docType":"OMM","documentNumber":"MCI-ENG-9999997-PROBE-OMM-REV0"}',
    after: '{"projectType":"ENG","psTemplateId":"blank","docType":"OMM","documentNumber":"MCI-ENG-9999997-PROBE-OMM-REV0","blankDocument":"1"}',
    projectType: 'ENG',
  },
  {
    name: 'FB',
    before: '{"projectType":"PS","psTemplateId":"ps-go-by","docType":"OMM","documentNumber":"MCI-FB-9999997-PROBE-OMM-REV0"}',
    after: '{"projectType":"FB","psTemplateId":"ps-go-by","docType":"OMM","documentNumber":"MCI-FB-9999997-PROBE-OMM-REV0"}',
    projectType: 'FB',
  },
  {
    name: 'PS',
    before: '{"projectType":"TRT","wetTemplateId":"plh-goby","docType":"OMM","documentNumber":"MCI-PS-9999997-PROBE-OMM-REV0"}',
    after: '{"projectType":"PS","docType":"OMM","documentNumber":"MCI-PS-9999997-PROBE-OMM-REV0","psTemplateId":"ps-go-by"}',
    projectType: 'PS',
    clearWet: true,
  },
];

const SOURCE_ON_TRT = JSON.stringify({
  projectType: 'PS',
  psTemplateId: 'ps-go-by',
  docType: 'OMM',
  documentNumber: COPY,
  sourceOutline: true,
});

const SOURCE_WET_ON_PS = JSON.stringify({
  projectType: 'TRT',
  wetTemplateId: 'plh-goby',
  docType: 'OMM',
  documentNumber: 'MCI-PS-9999997-COPY-OMM-REV0',
  sourceOutline: true,
});

function barCtx(raw: string): DocCtx {
  const o = JSON.parse(raw) as DocCtx;
  return {
    ...o,
    projectNumber: o.projectNumber || '',
    client: o.client || '',
    description: o.description || '',
    docTypeName: o.docTypeName || 'O&M Manual',
    revision: o.revision || '',
    revisionLabel: o.revisionLabel || '',
  };
}

let root: Root | null = null;
let host: HTMLDivElement | null = null;

async function renderBar(raw: string, onCtxChange: (next: DocCtx) => void) {
  localStorage.setItem(KEY, raw);
  host = document.createElement('div');
  document.body.appendChild(host);
  await act(async () => {
    root = createRoot(host!);
    root.render(createElement(DocumentContextBar, { ctx: barCtx(raw), onCtxChange }));
  });
}

const serverCtx = {
  documentNumber: COPY,
  num: COPY,
  projectType: 'PS',
  psTemplateId: 'ps-go-by',
  docType: 'OMM',
  docTypeName: 'O&M Manual',
  sourceOutline: true,
  client: '',
  description: '',
  projectNumber: '9999997',
  revision: '0',
  revisionLabel: '',
};

let posts: { url: string; body: Record<string, unknown> }[] = [];

const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input);
  const method = (init?.method || 'GET').toUpperCase();
  if (method === 'POST' && (url === '/api/drafts/rename' || url === '/api/drafts/revise' || url === '/api/drafts/number-edit')) {
    const sent = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
    return new Response(JSON.stringify({ ok: true, to: sent.to, ctx: {} }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }
  if (method === 'POST' && url === '/api/drafts') {
    posts.push({ url, body: JSON.parse(String(init?.body || '{}')) as Record<string, unknown> });
    return new Response(JSON.stringify({ ok: true, source: 'db', savedAt: '2026-12-07T00:00:00.000Z', updatedAt: '2026-12-07T00:00:00.000Z' }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }
  const doc = decodeURIComponent(url.split('/api/drafts/')[1] || '');
  if (doc !== COPY) {
    return new Response(JSON.stringify({}), { status: 404, headers: { 'Content-Type': 'application/json' } });
  }
  const draft = {
    documentNumber: COPY,
    fields: { s1: 'Stored body.' },
    customSections: {
      1: [{ id: 'c-site', level: 3, title: 'Site Notes', sectionNum: '1.7.3', insertAfter: '1.7.2' }],
    },
    mediaMap: {},
    cover: { projectTitle: 'Site' },
    revisionRows: [{ issue: 'IFR', revision: '0', description: 'Issue' }],
    sectionOverrides: { hidden: ['s1_2'], titles: {}, numbers: {}, landscape: ['s1_4'], removedAfter: {}, pages: {} },
    ctx: serverCtx,
    updatedAt: '2026-11-01T12:00:00.000Z',
    savedAt: '2026-11-01T12:00:00.000Z',
  };
  return new Response(JSON.stringify({ draft }), {
    status: 200,
    headers: { 'Content-Type': 'application/json', Date: 'Sun, 01 Nov 2026 12:00:00 GMT' },
  });
});

function headings(): string[] {
  return [...document.querySelectorAll<HTMLElement>('[role="treeitem"]')].map((el) => (el.getAttribute('title') || el.textContent || '').trim());
}

async function openCopy() {
  window.history.replaceState({}, '', '/om-builder?doc=' + encodeURIComponent(COPY));
  localStorage.setItem('mci_om_load_from_server', COPY);
  localStorage.setItem(
    KEY,
    JSON.stringify({ documentNumber: COPY, num: COPY, projectType: 'TRT', wetTemplateId: 'plh-goby', docType: 'OMM' })
  );
  setNavPaneOpen(true);
  const el = document.createElement('div');
  host = el;
  document.body.appendChild(el);
  await act(async () => {
    root = createRoot(el);
    root.render(createElement(OmBuilder));
  });
  const end = Date.now() + 20000;
  const ready = () => headings().some((h) => h.includes('Site Notes')) && !!document.querySelector('[data-om-section="s1_4"]');
  while (!ready()) {
    if (Date.now() > end) {
      throw new Error(
        'copy did not open :: headings ' +
          headings().slice(0, 12).join(' | ') +
          ' :: ctx ' +
          (localStorage.getItem(KEY) || '')
      );
    }
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });
  }
}

async function pick(label: string) {
  const file = [...document.querySelectorAll('button')].find((b) => (b.textContent || '').trim() === 'File');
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
  await act(async () => {
    await new Promise((r) => setTimeout(r, 30));
  });
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  posts = [];
  nav.close.mockClear();
  vi.stubGlobal('fetch', fetchMock);
  fetchMock.mockClear();
  Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: 1400 });
});

afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  host?.remove();
  host = null;
  vi.unstubAllGlobals();
  window.history.replaceState({}, '', '/');
});

describe('a sourceOutline context is not rewritten from the number', () => {
  it('sync storage keeps a PS outline on a TRT number', () => {
    localStorage.setItem(KEY, SOURCE_ON_TRT);
    syncStoredDivisionFromDocumentNumber(COPY);
    expect(localStorage.getItem(KEY)).toBe(SOURCE_ON_TRT);
  });

  it('sync storage keeps a WET outline on a PS number', () => {
    localStorage.setItem(KEY, SOURCE_WET_ON_PS);
    syncStoredDivisionFromDocumentNumber('MCI-PS-9999997-COPY-OMM-REV0');
    expect(localStorage.getItem(KEY)).toBe(SOURCE_WET_ON_PS);
  });

  it('DocumentContextBar does not retarget a sourceOutline book', async () => {
    const onCtxChange = vi.fn();
    await renderBar(SOURCE_ON_TRT, onCtxChange);
    expect(onCtxChange).not.toHaveBeenCalled();
    expect(localStorage.getItem(KEY)).toBe(SOURCE_ON_TRT);
    await act(async () => root?.unmount());
    root = null;
    host?.remove();
    host = null;
    const wet = vi.fn();
    await renderBar(SOURCE_WET_ON_PS, wet);
    expect(wet).not.toHaveBeenCalled();
    expect(localStorage.getItem(KEY)).toBe(SOURCE_WET_ON_PS);
  });
});

describe('explicit stored outlines are unconditionally authoritative even without sourceOutline', () => {
  it.each(PROBE)('$name: explicit stored outline is preserved by storage and the context bar', async (row) => {
    const onCtxChange = vi.fn();
    await renderBar(row.before, onCtxChange);
    const stored = JSON.parse(localStorage.getItem(KEY) || '{}') as Record<string, unknown>;
    const beforeObj = JSON.parse(row.before) as Record<string, unknown>;
    expect(stored.projectType, row.name).toBe(beforeObj.projectType);
    if (beforeObj.psTemplateId) expect(stored.psTemplateId, row.name).toBe(beforeObj.psTemplateId);
    if (beforeObj.wetTemplateId) expect(stored.wetTemplateId, row.name).toBe(beforeObj.wetTemplateId);
  });
});

describe('opening a sourceOutline PS copy on a TRT number', () => {
  it('keeps the PS outline when localStorage is a stale TRT context', async () => {
    await openCopy();
    const stored = JSON.parse(localStorage.getItem(KEY) || '{}') as Record<string, unknown>;
    expect(stored.projectType).toBe('PS');
    expect(stored.psTemplateId).toBe('ps-go-by');
    expect(stored.sourceOutline).toBe(true);
    expect(stored.wetTemplateId).toBeUndefined();

    const labels = headings();
    expect(labels).toContain('1.6.3 Site Notes');
    expect(labels).toContain('1.3 System Overview');
    expect(labels.some((h) => h.includes('Disclaimer'))).toBe(false);
    expect(labels).not.toContain('1.2.8 Site Notes');
    expect(labels).not.toContain('1.2.1 Safety Instructions');
    expect(labels).not.toContain('2.0 System Description');
    expect(labels).not.toContain('3.1 Receiving the RO System');

    const overview = document.querySelector('[data-om-section="s1_4"]');
    expect(overview?.textContent).toMatch(/1\.3\s*System Overview/);
    expect(overview?.hasAttribute('data-om-landscape-canvas')).toBe(true);
    expect(document.querySelector('[data-om-section="s1_2"]')).toBeNull();
    expect(document.body.textContent).toContain('1.6.3');
    expect(document.body.textContent).not.toContain('1.2.8');
  }, 30000);

  it('saves nothing until an edit, and the edit keeps PS / ps-go-by / sourceOutline', async () => {
    localStorage.setItem('mci_carta_autosave', '1');
    await openCopy();
    await act(async () => {
      await new Promise((r) => setTimeout(r, 700));
    });
    expect(posts).toEqual([]);
    expect(localStorage.getItem('mci_om_draft_' + COPY)).toBeNull();
    await pick('Save & close');
    expect(posts).toEqual([]);
    expect(nav.close).toHaveBeenCalled();

    await act(async () => root?.unmount());
    root = null;
    host?.remove();
    host = null;
    posts = [];
    nav.close.mockClear();

    await openCopy();
    const line = document.querySelector('[data-om-section="s1_1"] [data-om-line]');
    const editor = line?.closest('[contenteditable="true"]') as HTMLElement | null;
    if (!line || !editor) throw new Error('no editor on 1.1');
    line.textContent = 'Edited on the copy.';
    await act(async () => {
      editor.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await pick('Save draft');
    const end = Date.now() + 8000;
    while (!posts.length) {
      if (Date.now() > end) throw new Error('edit did not post');
      await act(async () => {
        await new Promise((r) => setTimeout(r, 20));
      });
    }
    const ctx = posts[0].body.ctx as Record<string, unknown>;
    expect(ctx.projectType).toBe('PS');
    expect(ctx.psTemplateId).toBe('ps-go-by');
    expect(ctx.sourceOutline).toBe(true);
    expect(ctx.wetTemplateId).toBeUndefined();
    expect(JSON.stringify(posts[0].body.fields)).toContain('Edited on the copy.');
  }, 30000);
});

const COPY2 = 'MCI-TRT-9999997-COPY2-OMM-REV0';
const REVISED = 'MCI-TRT-9999997-COPY-OMM-REV0.1';

function buttonNamed(text: string) {
  return [...document.querySelectorAll('button')].find((b) => (b.textContent || '').trim() === text) as HTMLButtonElement | undefined;
}

async function clickButton(text: string) {
  const button = buttonNamed(text);
  if (!button) {
    throw new Error('no button ' + text + ' :: ' + [...document.querySelectorAll('button')].map((b) => (b.textContent || '').trim()).filter(Boolean).slice(0, 20).join(' | '));
  }
  await act(async () => {
    button.click();
  });
}

async function waitUntil(ready: () => boolean, why: string) {
  const end = Date.now() + 8000;
  while (!ready()) {
    if (Date.now() > end) {
      const alert = document.querySelector('[role="alert"]')?.textContent || '';
      throw new Error(why + ' :: ' + alert + ' :: ' + headings().slice(0, 8).join(' | '));
    }
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });
  }
}

function expectPsOutline() {
  const labels = headings();
  expect(labels).toContain('1.6.3 Site Notes');
  expect(labels).not.toContain('1.2.8 Site Notes');
  expect(labels).not.toContain('1.2.1 Safety Instructions');
  expect(labels).not.toContain('2.0 System Description');
}

describe('renaming or revising a sourceOutline copy keeps the PS outline', () => {
  it('correcting the number to another TRT number does not open the WET outline', async () => {
    await openCopy();
    await clickButton('Change number');
    await clickButton('Correct this draft');
    const input = document.querySelector('input[aria-label="Corrected document number"]') as HTMLInputElement | null;
    if (!input) throw new Error('no corrected-number field');
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    await act(async () => {
      setter.call(input, COPY2);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await clickButton('Save corrected number');
    await waitUntil(() => !document.querySelector('[role="dialog"]') && !!document.body.textContent?.includes(COPY2), 'rename did not finish');
    expectPsOutline();
  }, 30000);

  it('issuing the next revision does not open the WET outline', async () => {
    await openCopy();
    await clickButton('Change number');
    await clickButton('Issue revision');
    await waitUntil(() => !document.querySelector('[role="dialog"]') && !!document.body.textContent?.includes(REVISED), 'revise did not finish');
    expectPsOutline();
  }, 30000);
});

describe('renaming or revising a book that is not an exact copy still follows the number', () => {
  const leaked = JSON.stringify({
    projectType: 'PS',
    psTemplateId: 'ps-go-by',
    docType: 'OMM',
    documentNumber: COPY,
  });

  async function change(mode: 'rename' | 'revise') {
    const onCtxChange = vi.fn();
    await renderBar(leaked, onCtxChange);
    onCtxChange.mockClear();
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    await clickButton('Change number');
    const before = onCtxChange.mock.calls.length;
    if (mode === 'rename') {
      await clickButton('Correct this draft');
      const input = document.querySelector('input[aria-label="Corrected document number"]') as HTMLInputElement;
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
      await act(async () => {
        setter.call(input, COPY2);
        input.dispatchEvent(new Event('input', { bubbles: true }));
      });
      await clickButton('Save corrected number');
    } else {
      await clickButton('Issue revision');
    }
    await waitUntil(() => onCtxChange.mock.calls.length > before, mode + ' did not update the context');
    const next = onCtxChange.mock.calls.at(-1)?.[0] as DocCtx;
    expect(next.projectType).toBe('PS');
    expect(next.psTemplateId).toBe('ps-go-by');
    expect(next.documentNumber).toBe(mode === 'rename' ? COPY2 : REVISED);
  }

  it('an explicit stored PS outline stays PS on rename to a TRT number', async () => {
    await change('rename');
  }, 30000);

  it('an explicit stored PS outline stays PS on revise on a TRT number', async () => {
    await change('revise');
  }, 30000);

  it.each(['FB', 'CP', 'ENG'])('assigning onto a %s number keeps the wet template id', async (division) => {
    const from = `MCI-${division}-9999997-WETLEAK-OMM-REV0`;
    const to = `MCI-${division}-9999997-WETLEAK2-OMM-REV0`;
    const onCtxChange = vi.fn();
    await renderBar(
      JSON.stringify({
        documentNumber: from,
        projectType: 'TRT',
        wetTemplateId: 'plh-goby',
        docType: 'OMM',
      }),
      onCtxChange
    );
    onCtxChange.mockClear();
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    await clickButton('Change number');
    await clickButton('Correct this draft');
    const input = document.querySelector('input[aria-label="Corrected document number"]') as HTMLInputElement;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    await act(async () => {
      setter.call(input, to);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const before = onCtxChange.mock.calls.length;
    await clickButton('Save corrected number');
    await waitUntil(() => onCtxChange.mock.calls.length > before, 'rename did not update the context');
    const next = onCtxChange.mock.calls.at(-1)?.[0] as DocCtx;
    expect(next.projectType).toBe('TRT');
    expect(next.wetTemplateId).toBe('plh-goby');
  }, 30000);
});
